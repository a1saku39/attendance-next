'use server';

/**
 * 打刻のサーバーアクション
 *
 * 操作者は必ずセッションから解決する。クライアントから employeeId を受け取ると
 * 他人になりすまして打刻できてしまうため、フォーム値としては一切扱わない。
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  clockIn,
  clockOut,
  deleteRecord,
  recordLeave,
  updateRecord,
} from '../services/attendance';
import { getStatus, revokeSelfConfirm } from '../services/approval';
import { record as auditRecord } from '../services/audit';
import { getCurrentEmployee } from '../auth/session';
import type { ActionState } from './state';
import { parseJstDate, parseJstLocalDateTime } from '@/lib/time';

/** 位置情報。取得できない端末・拒否された場合は空で送られてくる */
const locationSchema = z
  .object({
    lat: z.coerce.number(),
    lng: z.coerce.number(),
    accuracy: z.coerce.number().optional(),
  })
  .nullable();

const formSchema = z.object({
  remarks: z
    .string()
    .trim()
    .max(500, '備考は500文字以内で入力してください。')
    .optional(),
  /** 手動指定の日時（datetime-local の値）。空なら現在時刻 */
  at: z.string().trim().optional(),
});

function parseLocation(formData: FormData) {
  const lat = formData.get('lat');
  const lng = formData.get('lng');
  if (typeof lat !== 'string' || typeof lng !== 'string' || !lat || !lng) {
    return null;
  }
  const parsed = locationSchema.safeParse({
    lat,
    lng,
    accuracy: formData.get('accuracy') || undefined,
  });
  return parsed.success ? parsed.data : null;
}

async function withEmployee<T>(
  fn: (employeeId: string) => Promise<T>
): Promise<ActionState> {
  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  try {
    await fn(employee.id);
    revalidatePath('/');
    return { error: null, message: null };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : '処理に失敗しました。',
      message: null,
    };
  }
}

export async function clockInAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = formSchema.safeParse({
    remarks: formData.get('remarks') ?? undefined,
    at: formData.get('at') ?? undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const location = parseLocation(formData);

  const result = await withEmployee((employeeId) =>
    clockIn({
      employeeId,
      at: parseJstLocalDateTime(parsed.data.at),
      remarks: parsed.data.remarks || null,
      location,
    })
  );
  return result.error ? result : { error: null, message: '出勤を記録しました。' };
}

export async function clockOutAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = formSchema.safeParse({
    remarks: formData.get('remarks') ?? undefined,
    at: formData.get('at') ?? undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const location = parseLocation(formData);

  const result = await withEmployee((employeeId) =>
    clockOut({
      employeeId,
      at: parseJstLocalDateTime(parsed.data.at),
      remarks: parsed.data.remarks || null,
      location,
    })
  );
  return result.error ? result : { error: null, message: '退勤を記録しました。' };
}

/**
 * 出勤・退勤の入口。
 * 備考や手動時刻の入力欄を共有したいので、画面側は1つのフォームにまとめ、
 * 押されたボタンの値（intent）でどちらの打刻かを判別する。
 */
export async function stampAction(
  prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const intent = formData.get('intent');
  if (intent === 'in') return clockInAction(prev, formData);
  if (intent === 'out') return clockOutAction(prev, formData);
  return { error: '操作を判別できませんでした。', message: null };
}

const leaveSchema = z.object({
  dayType: z.enum(['PAID_LEAVE', 'COMPENSATORY_LEAVE']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日付を選択してください。'),
  remarks: z.string().trim().max(500).optional(),
});

export async function recordLeaveAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = leaveSchema.safeParse({
    dayType: formData.get('dayType'),
    date: formData.get('date'),
    remarks: formData.get('remarks') ?? undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const date = parseJstDate(parsed.data.date);
  if (!date) {
    return { error: '日付を正しく指定してください。', message: null };
  }
  const label = parsed.data.dayType === 'PAID_LEAVE' ? '有給休暇' : '代休';

  const result = await withEmployee((employeeId) =>
    recordLeave({
      employeeId,
      date,
      dayType: parsed.data.dayType,
      remarks: parsed.data.remarks || null,
    })
  );
  return result.error ? result : { error: null, message: `${label}を登録しました。` };
}

// ---------------------------------------------------------------------------
// 本人による打刻の修正・追加・削除
//
// 打ち忘れや誤打刻を各自で直せるようにする。
// 承認との整合を保つため、状態によって可否が変わる:
//   未確認       … 自由に編集できる
//   本人確認済み … 編集できるが、担当者印は自動で外す（内容が変わったため）
//   承認済み     … 編集できない（上長に承認の取り消しを依頼する）
// ---------------------------------------------------------------------------

const editSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日付を指定してください。'),
  dayType: z.enum(['WORK', 'PAID_LEAVE', 'COMPENSATORY_LEAVE']),
  /** "HH:mm"。空欄は「打刻なし」の意味 */
  clockIn: z.string().regex(/^(\d{2}:\d{2})?$/, '出勤時刻の形式が不正です。').optional(),
  clockOut: z.string().regex(/^(\d{2}:\d{2})?$/, '退勤時刻の形式が不正です。').optional(),
  remarks: z.string().trim().max(500, '備考は500文字以内で入力してください。').optional(),
});

/**
 * 編集してよい状態か確かめる。
 * 承認済みなら理由を返し、本人確認済みなら「印を外す必要がある」ことを伝える。
 */
async function checkEditable(employeeId: string, yearMonth: string) {
  const status = await getStatus(employeeId, yearMonth);
  if (status.state === 'APPROVED') {
    return {
      ok: false as const,
      error:
        'この月は上長の承認が済んでいるため変更できません。承認者に取り消しを依頼してください。',
    };
  }
  return { ok: true as const, wasSelfConfirmed: status.state === 'SELF_CONFIRMED' };
}

export async function updateOwnRecordAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = editSchema.safeParse({
    date: formData.get('date'),
    dayType: formData.get('dayType'),
    clockIn: formData.get('clockIn') ?? '',
    clockOut: formData.get('clockOut') ?? '',
    remarks: formData.get('remarks') ?? undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  const { date, dayType, clockIn, clockOut, remarks } = parsed.data;
  const yearMonth = date.slice(0, 7);

  const editable = await checkEditable(employee.id, yearMonth);
  if (!editable.ok) return { error: editable.error, message: null };

  const workDate = parseJstDate(date);
  if (!workDate) return { error: '日付を正しく指定してください。', message: null };

  // 休暇の日に勤務時刻が残っていると集計がおかしくなるので落とす
  const isLeave = dayType !== 'WORK';
  const clockInAt = isLeave ? null : (parseJstLocalDateTime(clockIn ? `${date}T${clockIn}` : '') ?? null);
  const clockOutAt = isLeave ? null : (parseJstLocalDateTime(clockOut ? `${date}T${clockOut}` : '') ?? null);

  if (!isLeave && !clockInAt && clockOutAt) {
    return { error: '退勤だけを記録する場合も出勤時刻を入れてください。', message: null };
  }

  try {
    const saved = await updateRecord({
      employeeId: employee.id,
      date: workDate,
      dayType,
      clockInAt,
      clockOutAt,
      remarks: remarks || null,
    });

    // 内容が変わった以上、押してあった担当者印は外す
    if (editable.wasSelfConfirmed) {
      await revokeSelfConfirm({
        employeeId: employee.id,
        yearMonth,
        actorId: employee.id,
      });
    }

    await auditRecord({
      actorEmployeeId: employee.id,
      action: 'attendance.update',
      targetType: 'AttendanceRecord',
      targetId: saved.id,
      payload: { date, dayType, clockIn: clockIn || null, clockOut: clockOut || null },
    });

    revalidatePath('/monthly');
    revalidatePath('/');

    return {
      error: null,
      message: editable.wasSelfConfirmed
        ? '打刻を修正しました。内容が変わったため担当者印を外しました。押し直してください。'
        : '打刻を修正しました。',
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '修正に失敗しました。', message: null };
  }
}

export async function deleteOwnRecordAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const raw = formData.get('date');
  const date = typeof raw === 'string' ? raw : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { error: '日付を正しく指定してください。', message: null };
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  const yearMonth = date.slice(0, 7);
  const editable = await checkEditable(employee.id, yearMonth);
  if (!editable.ok) return { error: editable.error, message: null };

  const workDate = parseJstDate(date);
  if (!workDate) return { error: '日付を正しく指定してください。', message: null };

  try {
    const deleted = await deleteRecord({ employeeId: employee.id, date: workDate });
    if (!deleted) {
      return { error: 'この日の記録は見つかりませんでした。', message: null };
    }

    if (editable.wasSelfConfirmed) {
      await revokeSelfConfirm({
        employeeId: employee.id,
        yearMonth,
        actorId: employee.id,
      });
    }

    await auditRecord({
      actorEmployeeId: employee.id,
      action: 'attendance.delete',
      targetType: 'AttendanceRecord',
      targetId: deleted.id,
      payload: { date },
    });

    revalidatePath('/monthly');
    revalidatePath('/');

    return {
      error: null,
      message: editable.wasSelfConfirmed
        ? '記録を削除しました。内容が変わったため担当者印を外しました。押し直してください。'
        : '記録を削除しました。',
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '削除に失敗しました。', message: null };
  }
}
