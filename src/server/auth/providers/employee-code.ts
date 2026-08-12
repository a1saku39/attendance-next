/**
 * 認証プロバイダ: 社員コード（Phase 1）
 *
 * 現行のGAS版を踏襲し、社員コードのみでログインする。
 * 将来 Google Workspace を導入したら providers/google-oidc.ts を追加し、
 * session.ts の呼び出し先を差し替えるだけで移行できる形にしてある。
 * ドメイン層・API層はこのファイルを直接参照しない。
 */
import type { Employee } from '@prisma/client';
import { prisma } from '../../db';

export type AuthResult =
  | { ok: true; employee: Employee }
  | { ok: false; reason: 'NOT_FOUND' | 'INACTIVE' | 'ACCESS_CODE_MISMATCH' };

/**
 * 社内共有アクセスコード。
 * 設計方針の申し送りどおり、環境変数が空なら無効（社員コードのみの運用）。
 * 運用判断で外部公開時に有効化できるよう仕組みだけ用意してある。
 */
function requiredAccessCode(): string | null {
  const code = process.env.ACCESS_CODE?.trim();
  return code ? code : null;
}

export function isAccessCodeRequired(): boolean {
  return requiredAccessCode() !== null;
}

export async function authenticate(params: {
  code: string;
  accessCode?: string;
}): Promise<AuthResult> {
  const required = requiredAccessCode();
  if (required && params.accessCode?.trim() !== required) {
    return { ok: false, reason: 'ACCESS_CODE_MISMATCH' };
  }

  const code = params.code.trim();
  if (!code) return { ok: false, reason: 'NOT_FOUND' };

  const employee = await prisma.employee.findUnique({ where: { code } });

  if (!employee) return { ok: false, reason: 'NOT_FOUND' };
  if (!employee.isActive) return { ok: false, reason: 'INACTIVE' };

  return { ok: true, employee };
}
