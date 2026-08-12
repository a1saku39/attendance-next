'use server';

/**
 * 打刻のサーバーアクション
 *
 * 操作者は必ずセッションから解決する。クライアントから employeeId を受け取ると
 * 他人になりすまして打刻できてしまうため、フォーム値としては一切扱わない。
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { clockIn, clockOut, recordLeave } from '../services/attendance';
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
