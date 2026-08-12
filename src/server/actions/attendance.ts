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
  closeSession,
  deleteRecord,
  recordLeave,
  updateRecord,
} from '../services/attendance';
import { getStatus, revokeSelfConfirm } from '../services/approval';
import { record as auditRecord } from '../services/audit';
import { getCurrentEmployee } from '../auth/session';
import type { ActionState } from './state';
import type { SessionInput } from '../services/attendance';
import { parseJstDate, parseJstLocalDateTime } from '@/lib/time';

const formSchema = z.object({
  remarks: z
    .string()
    .trim()
    .max(500, '備考は500文字以内で入力してください。')
    .optional(),
  /** 手動指定の日時（datetime-local の値）。空なら現在時刻 */
  at: z.string().trim().optional(),
});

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

  // 押されたボタンで通常の出勤か緊急出動かが決まる
  const emergency = formData.get('intent') === 'emergency';

  const result = await withEmployee((employeeId) =>
    clockIn({
      employeeId,
      at: parseJstLocalDateTime(parsed.data.at),
      remarks: parsed.data.remarks || null,
      kind: emergency ? 'EMERGENCY' : 'REGULAR',
    })
  );
  return result.error
    ? result
    : { error: null, message: emergency ? '緊急出動の開始を記録しました。' : '出勤を記録しました。' };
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

  const result = await withEmployee((employeeId) =>
    clockOut({
      employeeId,
      at: parseJstLocalDateTime(parsed.data.at),
      remarks: parsed.data.remarks || null,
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
  if (intent === 'in' || intent === 'emergency') return clockInAction(prev, formData);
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
  remarks: z.string().trim().max(500, '備考は500文字以内で入力してください。').optional(),
});

const TIME = /^(\d{2}:\d{2})?$/;

/**
 * 画面から送られた勤務の一覧を組み立てる。
 * 同じ日に複数回の勤務（緊急出動）を持てるため、各項目は同じ数だけ並んで送られてくる。
 * 出勤も退勤も空の行は「消したい行」とみなして落とす。
 */
function parseSessions(
  formData: FormData,
  date: string
): { sessions: SessionInput[]; error: string | null } {
  const ids = formData.getAll('sessionId').map(String);
  const kinds = formData.getAll('sessionKind').map(String);
  const ins = formData.getAll('sessionIn').map(String);
  const outs = formData.getAll('sessionOut').map(String);

  const sessions: SessionInput[] = [];

  for (let i = 0; i < ins.length; i++) {
    const inTime = (ins[i] ?? '').trim();
    const outTime = (outs[i] ?? '').trim();

    if (!inTime && !outTime) continue;

    if (!TIME.test(inTime) || !TIME.test(outTime)) {
      return { sessions: [], error: '時刻の形式が正しくありません。' };
    }
    if (!inTime && outTime) {
      return { sessions: [], error: '退勤だけの行があります。出勤時刻も入れてください。' };
    }

    sessions.push({
      id: ids[i] || undefined,
      kind: kinds[i] === 'EMERGENCY' ? 'EMERGENCY' : 'REGULAR',
      clockInAt: inTime ? (parseJstLocalDateTime(`${date}T${inTime}`) ?? null) : null,
      clockOutAt: outTime ? (parseJstLocalDateTime(`${date}T${outTime}`) ?? null) : null,
    });
  }

  return { sessions, error: null };
}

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
    remarks: formData.get('remarks') ?? undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  const { date, dayType, remarks } = parsed.data;
  const yearMonth = date.slice(0, 7);

  const editable = await checkEditable(employee.id, yearMonth);
  if (!editable.ok) return { error: editable.error, message: null };

  const workDate = parseJstDate(date);
  if (!workDate) return { error: '日付を正しく指定してください。', message: null };

  const { sessions, error: sessionError } = parseSessions(formData, date);
  if (sessionError) return { error: sessionError, message: null };

  try {
    const saved = await updateRecord({
      employeeId: employee.id,
      date: workDate,
      dayType,
      remarks: remarks || null,
      sessions,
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
      payload: { date, dayType, sessions: sessions.length },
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

/**
 * 退勤の押し忘れを、その場で直す。
 *
 * 通常の退勤打刻は当日・前日しか遡らないため、それより古い勤務は
 * 押し忘れたまま永久に残ってしまう。打刻画面から直接閉じられるようにする。
 */
export async function closeForgottenSessionAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const sessionId = String(formData.get('sessionId') ?? '');
  const at = String(formData.get('at') ?? '');

  if (!sessionId) {
    return { error: '対象の勤務を特定できませんでした。', message: null };
  }

  const clockOutAt = parseJstLocalDateTime(at);
  if (!clockOutAt) {
    return { error: '退勤の日時を入力してください。', message: null };
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  const yearMonth = at.slice(0, 7);
  const editable = await checkEditable(employee.id, yearMonth);
  if (!editable.ok) return { error: editable.error, message: null };

  try {
    const saved = await closeSession({
      sessionId,
      employeeId: employee.id,
      clockOutAt,
    });

    if (!saved) {
      return { error: '対象の勤務が見つかりませんでした。', message: null };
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
      action: 'attendance.update',
      targetType: 'AttendanceSession',
      targetId: sessionId,
      payload: { closedAt: at, reason: 'forgotten' },
    });

    revalidatePath('/');
    revalidatePath('/monthly');

    return { error: null, message: '退勤を記録しました。' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '処理に失敗しました。', message: null };
  }
}
