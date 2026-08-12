'use server';

/**
 * 管理者向けのサーバーアクション
 *
 * 権限確認は必ずここで行う。画面側の出し分けだけに頼ると、
 * URLを直接叩かれた場合に素通りしてしまうため。
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentEmployee } from '../auth/session';
import { updateEmployee } from '../services/employee';
import { deleteHoliday, upsertHoliday } from '../services/holiday';
import { parseJstDate } from '@/lib/time';
import type { ActionState } from './state';

async function requireAdminActor(): Promise<
  { ok: true; id: string } | { ok: false; state: ActionState }
> {
  const employee = await getCurrentEmployee();
  if (!employee) {
    return {
      ok: false,
      state: { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null },
    };
  }
  if (!employee.isAdmin) {
    return { ok: false, state: { error: 'この操作には管理者権限が必要です。', message: null } };
  }
  return { ok: true, id: employee.id };
}

// ---------------------------------------------------------------------------
// 休日設定
// ---------------------------------------------------------------------------

const holidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日付を指定してください。'),
  type: z.enum(['LEGAL', 'COMPANY', 'PUBLIC']),
  name: z.string().trim().max(100).optional(),
});

export async function upsertHolidayAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor.state;

  const parsed = holidaySchema.safeParse({
    date: formData.get('date'),
    type: formData.get('type'),
    name: formData.get('name') ?? undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const date = parseJstDate(parsed.data.date);
  if (!date) return { error: '日付を正しく指定してください。', message: null };

  try {
    await upsertHoliday({ date, type: parsed.data.type, name: parsed.data.name || null });
    revalidatePath('/admin/holidays');
    return { error: null, message: '休日を登録しました。' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '登録に失敗しました。', message: null };
  }
}

export async function deleteHolidayAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor.state;

  const raw = formData.get('date');
  const date = parseJstDate(typeof raw === 'string' ? raw : undefined);
  if (!date) return { error: '日付を正しく指定してください。', message: null };

  try {
    await deleteHoliday(date);
    revalidatePath('/admin/holidays');
    return { error: null, message: '休日設定を削除しました。' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '削除に失敗しました。', message: null };
  }
}

// ---------------------------------------------------------------------------
// 社員マスタ
// ---------------------------------------------------------------------------

/** 空文字は「未設定にする」の意味として null に倒す */
const nullableId = z
  .string()
  .transform((v) => (v.trim() === '' ? null : v.trim()))
  .nullable();

const employeeSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, '氏名を入力してください。'),
  stampName: z.string().trim().max(50).optional(),
  officeId: nullableId,
  departmentId: nullableId,
  approverId: nullableId,
  isAdmin: z.boolean(),
  isActive: z.boolean(),
});

export async function updateEmployeeAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor.state;

  const parsed = employeeSchema.safeParse({
    id: formData.get('id'),
    name: formData.get('name'),
    stampName: formData.get('stampName') ?? undefined,
    officeId: formData.get('officeId') ?? '',
    departmentId: formData.get('departmentId') ?? '',
    approverId: formData.get('approverId') ?? '',
    isAdmin: formData.get('isAdmin') === 'on',
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  // 最後の管理者から権限を外すと誰も管理できなくなる
  if (!parsed.data.isAdmin && parsed.data.id === actor.id) {
    return { error: '自分自身の管理者権限は外せません。', message: null };
  }

  try {
    await updateEmployee({
      id: parsed.data.id,
      name: parsed.data.name,
      stampName: parsed.data.stampName || null,
      officeId: parsed.data.officeId,
      departmentId: parsed.data.departmentId,
      approverId: parsed.data.approverId,
      isAdmin: parsed.data.isAdmin,
      isActive: parsed.data.isActive,
    });
    revalidatePath('/admin/employees');
    return { error: null, message: '社員情報を更新しました。' };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '更新に失敗しました。', message: null };
  }
}
