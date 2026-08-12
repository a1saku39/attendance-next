/**
 * 監査ログ
 *
 * 本人が自分の打刻を修正できる運用にしたため、
 * 「誰がいつ何をどう変えたか」を残しておく必要がある。
 * 旧GAS版には無かった仕組みだが、勤務時間は給与に直結するため
 * あとから経緯を追えないと困る。
 *
 * 記録に失敗しても業務は止めない（ログのために打刻ができないのは本末転倒）。
 * 代わりにサーバーログへ出して気づけるようにする。
 */
import type { Prisma } from '@prisma/client';
import { prisma } from '../db';

export type AuditAction =
  | 'attendance.update'
  | 'attendance.delete'
  | 'approval.self_confirm'
  | 'approval.self_revoke'
  | 'approval.approve'
  | 'approval.revoke'
  | 'employee.create'
  | 'employee.update'
  | 'organization.create'
  | 'organization.update';

export async function record(params: {
  actorEmployeeId: string | null;
  action: AuditAction;
  targetType?: string;
  targetId?: string;
  payload?: Prisma.InputJsonValue;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorEmployeeId: params.actorEmployeeId,
        action: params.action,
        targetType: params.targetType ?? null,
        targetId: params.targetId ?? null,
        payload: params.payload,
      },
    });
  } catch (e) {
    console.error('監査ログの記録に失敗しました:', e);
  }
}
