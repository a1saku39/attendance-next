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
import { createEmployee, updateEmployee } from '../services/employee';
import {
  createDepartment,
  createOffice,
  updateDepartment,
  updateOffice,
} from '../services/organization';
import { deleteHoliday, upsertHoliday } from '../services/holiday';
import { record as auditRecord } from '../services/audit';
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

// ---------------------------------------------------------------------------
// 社員の新規登録
// ---------------------------------------------------------------------------

const createEmployeeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, '社員コードを入力してください。')
    .max(32, '社員コードが長すぎます。')
    .regex(/^[0-9A-Za-z_-]+$/, '社員コードは英数字・ハイフン・アンダースコアで入力してください。'),
  name: z.string().trim().min(1, '氏名を入力してください。'),
  email: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .refine((v) => v === null || /^[^@\s]+@[^@\s]+$/.test(v), {
      message: 'メールアドレスの形式が正しくありません。',
    }),
  stampName: z.string().trim().max(50).optional(),
  officeId: nullableId,
  departmentId: nullableId,
  approverId: nullableId,
  isAdmin: z.boolean(),
});

export async function createEmployeeAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor.state;

  const parsed = createEmployeeSchema.safeParse({
    code: formData.get('code'),
    name: formData.get('name'),
    email: formData.get('email') ?? '',
    stampName: formData.get('stampName') ?? undefined,
    officeId: formData.get('officeId') ?? '',
    departmentId: formData.get('departmentId') ?? '',
    approverId: formData.get('approverId') ?? '',
    isAdmin: formData.get('isAdmin') === 'on',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  try {
    const created = await createEmployee({
      code: parsed.data.code,
      name: parsed.data.name,
      email: parsed.data.email,
      stampName: parsed.data.stampName || null,
      officeId: parsed.data.officeId,
      departmentId: parsed.data.departmentId,
      approverId: parsed.data.approverId,
      isAdmin: parsed.data.isAdmin,
    });

    await auditRecord({
      actorEmployeeId: actor.id,
      action: 'employee.create',
      targetType: 'Employee',
      targetId: created.id,
      payload: { code: created.code, name: created.name },
    });

    revalidatePath('/admin/employees');
    return {
      error: null,
      message: `${created.name} さん（${created.code}）を登録しました。`,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '登録に失敗しました。', message: null };
  }
}

// ---------------------------------------------------------------------------
// 拠点・部署マスタ
// ---------------------------------------------------------------------------

const orgCreateSchema = z.object({
  kind: z.enum(['office', 'department']),
  name: z.string().trim().min(1, '名前を入力してください。').max(50, '名前が長すぎます。'),
  sortOrder: z.coerce.number().int().min(0).max(9999),
});

export async function createOrganizationAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor.state;

  const parsed = orgCreateSchema.safeParse({
    kind: formData.get('kind'),
    name: formData.get('name'),
    sortOrder: formData.get('sortOrder') || 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const label = parsed.data.kind === 'office' ? '拠点' : '部署';

  try {
    const created =
      parsed.data.kind === 'office'
        ? await createOffice({ name: parsed.data.name, sortOrder: parsed.data.sortOrder })
        : await createDepartment({ name: parsed.data.name, sortOrder: parsed.data.sortOrder });

    await auditRecord({
      actorEmployeeId: actor.id,
      action: 'organization.create',
      targetType: parsed.data.kind === 'office' ? 'Office' : 'Department',
      targetId: created.id,
      payload: { name: created.name },
    });

    revalidatePath('/admin/organizations');
    return { error: null, message: `${label}「${created.name}」を追加しました。` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '追加に失敗しました。', message: null };
  }
}

const orgUpdateSchema = z.object({
  kind: z.enum(['office', 'department']),
  id: z.string().min(1),
  name: z.string().trim().min(1, '名前を入力してください。').max(50, '名前が長すぎます。'),
  sortOrder: z.coerce.number().int().min(0).max(9999),
  isActive: z.boolean(),
});

export async function updateOrganizationAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const actor = await requireAdminActor();
  if (!actor.ok) return actor.state;

  const parsed = orgUpdateSchema.safeParse({
    kind: formData.get('kind'),
    id: formData.get('id'),
    name: formData.get('name'),
    sortOrder: formData.get('sortOrder') || 0,
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const label = parsed.data.kind === 'office' ? '拠点' : '部署';

  try {
    const updated =
      parsed.data.kind === 'office'
        ? await updateOffice(parsed.data)
        : await updateDepartment(parsed.data);

    await auditRecord({
      actorEmployeeId: actor.id,
      action: 'organization.update',
      targetType: parsed.data.kind === 'office' ? 'Office' : 'Department',
      targetId: updated.id,
      payload: { name: updated.name, isActive: updated.isActive },
    });

    revalidatePath('/admin/organizations');
    return { error: null, message: `${label}「${updated.name}」を更新しました。` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : '更新に失敗しました。', message: null };
  }
}
