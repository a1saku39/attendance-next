'use server';

/**
 * 月次承認のサーバーアクション
 *
 * 権限判定はサービス層（services/approval.ts）が持つ。
 * ここは操作者をセッションから解決して渡すだけで、権限の判断はしない。
 * 「誰が押したか」をクライアントから受け取らないのが要点。
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { approve, revokeApproval, selfConfirm, ApprovalError } from '../services/approval';
import { getCurrentEmployee } from '../auth/session';
import type { ActionState } from './state';

const yearMonth = z
  .string()
  .regex(/^\d{4}-\d{2}$/, '対象年月の指定が不正です。');

const selfConfirmSchema = z.object({ yearMonth });

const approvalSchema = z.object({
  yearMonth,
  targetEmployeeId: z.string().min(1, '対象の社員を指定してください。'),
});

function toError(e: unknown): ActionState {
  if (e instanceof ApprovalError) return { error: e.message, message: null };
  return {
    error: e instanceof Error ? e.message : '処理に失敗しました。',
    message: null,
  };
}

/** 本人確認印。対象は常に操作者自身 */
export async function selfConfirmAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = selfConfirmSchema.safeParse({ yearMonth: formData.get('yearMonth') });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  try {
    await selfConfirm({
      employeeId: employee.id,
      yearMonth: parsed.data.yearMonth,
      actorId: employee.id,
    });
    revalidatePath('/monthly');
    return { error: null, message: '担当者印を押しました。' };
  } catch (e) {
    return toError(e);
  }
}

/** 上長承認 */
export async function approveAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = approvalSchema.safeParse({
    yearMonth: formData.get('yearMonth'),
    targetEmployeeId: formData.get('targetEmployeeId'),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  try {
    await approve({
      targetEmployeeId: parsed.data.targetEmployeeId,
      yearMonth: parsed.data.yearMonth,
      approverId: employee.id,
    });
    revalidatePath('/approvals');
    return { error: null, message: '承認しました。' };
  } catch (e) {
    return toError(e);
  }
}

/** 承認の取り消し */
export async function revokeApprovalAction(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = approvalSchema.safeParse({
    yearMonth: formData.get('yearMonth'),
    targetEmployeeId: formData.get('targetEmployeeId'),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力を確認してください。', message: null };
  }

  const employee = await getCurrentEmployee();
  if (!employee) {
    return { error: 'ログインの有効期限が切れました。再度ログインしてください。', message: null };
  }

  try {
    await revokeApproval({
      targetEmployeeId: parsed.data.targetEmployeeId,
      yearMonth: parsed.data.yearMonth,
      actorId: employee.id,
      actorIsAdmin: employee.isAdmin,
    });
    revalidatePath('/approvals');
    return { error: null, message: '承認を取り消しました。' };
  } catch (e) {
    return toError(e);
  }
}
