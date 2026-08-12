/**
 * 月次承認サービス
 *
 * 旧GAS版 Code.gs:1581 recordApproval に相当。
 * フロー: 未確認 → 本人確認（本人のみ可） → 上長承認（登録された承認者のみ可）
 *
 * 【旧版からの意図的な変更】
 * 1. 権限判定を氏名の文字列一致（Code.gs:1659）から承認者IDの参照に変更した。
 *    旧版は同姓同名や改名で誤承認・承認不能が起きる状態だった。
 * 2. 本人確認が済んでいない月は上長承認できないようにした。
 *    「本人が内容を確認したものを上長が承認する」という流れを担保するため。
 */
import type { MonthlyApproval } from '@prisma/client';
import { prisma } from '../db';

export class ApprovalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApprovalError';
  }
}

export type ApprovalState = 'UNCONFIRMED' | 'SELF_CONFIRMED' | 'APPROVED';

export type ApprovalStatus = {
  state: ApprovalState;
  selfConfirmedAt: Date | null;
  selfConfirmedByName: string | null;
  approvedAt: Date | null;
  approvedByName: string | null;
};

export function toState(
  approval: Pick<MonthlyApproval, 'selfConfirmedAt' | 'approvedAt'> | null
): ApprovalState {
  if (!approval) return 'UNCONFIRMED';
  if (approval.approvedAt) return 'APPROVED';
  if (approval.selfConfirmedAt) return 'SELF_CONFIRMED';
  return 'UNCONFIRMED';
}

export async function getStatus(
  employeeId: string,
  yearMonth: string
): Promise<ApprovalStatus> {
  const approval = await prisma.monthlyApproval.findUnique({
    where: { employeeId_yearMonth: { employeeId, yearMonth } },
    include: {
      selfConfirmedBy: { select: { name: true, stampName: true } },
      approvedBy: { select: { name: true, stampName: true } },
    },
  });

  return {
    state: toState(approval),
    selfConfirmedAt: approval?.selfConfirmedAt ?? null,
    selfConfirmedByName:
      approval?.selfConfirmedBy?.stampName?.trim() ||
      approval?.selfConfirmedBy?.name ||
      null,
    approvedAt: approval?.approvedAt ?? null,
    approvedByName:
      approval?.approvedBy?.stampName?.trim() || approval?.approvedBy?.name || null,
  };
}

/**
 * 本人確認（担当者印）。本人以外は実行できない。
 */
export async function selfConfirm(params: {
  employeeId: string;
  yearMonth: string;
  actorId: string;
}): Promise<MonthlyApproval> {
  if (params.actorId !== params.employeeId) {
    throw new ApprovalError('本人以外は担当者印を押せません。');
  }

  const now = new Date();

  return prisma.monthlyApproval.upsert({
    where: {
      employeeId_yearMonth: {
        employeeId: params.employeeId,
        yearMonth: params.yearMonth,
      },
    },
    create: {
      employeeId: params.employeeId,
      yearMonth: params.yearMonth,
      selfConfirmedById: params.actorId,
      selfConfirmedAt: now,
    },
    update: {
      selfConfirmedById: params.actorId,
      selfConfirmedAt: now,
    },
  });
}

/**
 * 上長承認。対象社員の approver として登録された本人だけが実行できる。
 * 本人確認が済んでいない月は承認できない。
 */
export async function approve(params: {
  targetEmployeeId: string;
  yearMonth: string;
  approverId: string;
}): Promise<MonthlyApproval> {
  const target = await prisma.employee.findUnique({
    where: { id: params.targetEmployeeId },
    select: { id: true, name: true, approverId: true },
  });

  if (!target) {
    throw new ApprovalError('対象の社員が見つかりません。');
  }

  if (!target.approverId) {
    throw new ApprovalError(
      `${target.name} さんの承認者が設定されていません。管理者に設定を依頼してください。`
    );
  }

  if (target.approverId !== params.approverId) {
    throw new ApprovalError(`${target.name} さんの承認権限がありません。`);
  }

  const existing = await prisma.monthlyApproval.findUnique({
    where: {
      employeeId_yearMonth: {
        employeeId: params.targetEmployeeId,
        yearMonth: params.yearMonth,
      },
    },
  });

  if (!existing?.selfConfirmedAt) {
    throw new ApprovalError(
      '本人確認が完了していないため承認できません。本人に担当者印を依頼してください。'
    );
  }

  return prisma.monthlyApproval.update({
    where: { id: existing.id },
    data: {
      approvedById: params.approverId,
      approvedAt: new Date(),
    },
  });
}

/**
 * 承認の取り消し。
 * 旧版はスプレッドシートの行を手で消す運用だったが、画面から戻せるようにする。
 * 承認した本人か管理者のみ実行できる（呼び出し側で isAdmin を渡す）。
 */
export async function revokeApproval(params: {
  targetEmployeeId: string;
  yearMonth: string;
  actorId: string;
  actorIsAdmin: boolean;
}): Promise<MonthlyApproval> {
  const existing = await prisma.monthlyApproval.findUnique({
    where: {
      employeeId_yearMonth: {
        employeeId: params.targetEmployeeId,
        yearMonth: params.yearMonth,
      },
    },
  });

  if (!existing?.approvedAt) {
    throw new ApprovalError('この月はまだ承認されていません。');
  }

  if (!params.actorIsAdmin && existing.approvedById !== params.actorId) {
    throw new ApprovalError('承認を取り消せるのは承認者本人か管理者だけです。');
  }

  return prisma.monthlyApproval.update({
    where: { id: existing.id },
    data: { approvedById: null, approvedAt: null },
  });
}

/** 承認者ダッシュボード用: 部下ごとの承認状況をまとめて取得 */
export async function getStatusesForEmployees(
  employeeIds: ReadonlyArray<string>,
  yearMonth: string
): Promise<Map<string, ApprovalState>> {
  if (employeeIds.length === 0) return new Map();

  const approvals = await prisma.monthlyApproval.findMany({
    where: { employeeId: { in: [...employeeIds] }, yearMonth },
    select: { employeeId: true, selfConfirmedAt: true, approvedAt: true },
  });

  const map = new Map<string, ApprovalState>();
  for (const id of employeeIds) map.set(id, 'UNCONFIRMED');
  for (const a of approvals) map.set(a.employeeId, toState(a));

  return map;
}

/**
 * 本人による担当者印の取り消し。
 *
 * 本人が自分の打刻を修正できる運用にしたため、
 * 「印を押したあとで打刻の誤りに気づく」ことが起きる。
 * その場合に自分で印を外して直せるようにする。
 *
 * 上長承認が済んでいる月は外せない。承認の前提が崩れるため、
 * 先に上長へ承認の取り消しを依頼してもらう。
 */
export async function revokeSelfConfirm(params: {
  employeeId: string;
  yearMonth: string;
  actorId: string;
}): Promise<MonthlyApproval | null> {
  if (params.actorId !== params.employeeId) {
    throw new ApprovalError('本人以外は担当者印を外せません。');
  }

  const existing = await prisma.monthlyApproval.findUnique({
    where: {
      employeeId_yearMonth: {
        employeeId: params.employeeId,
        yearMonth: params.yearMonth,
      },
    },
  });

  if (!existing?.selfConfirmedAt) return null;

  if (existing.approvedAt) {
    throw new ApprovalError(
      '上長の承認が済んでいるため変更できません。承認者に取り消しを依頼してください。'
    );
  }

  return prisma.monthlyApproval.update({
    where: { id: existing.id },
    data: { selfConfirmedById: null, selfConfirmedAt: null },
  });
}
