/**
 * 社員・組織サービス
 *
 * 旧GAS版は「社員マスタ」シートを毎回全行スキャンして氏名で突き合わせていたが、
 * ここは DB のインデックスと外部キーで解決する。
 */
import type { Employee } from '@prisma/client';
import { prisma } from '../db';

export type EmployeeWithOrg = Employee & {
  office: { id: string; name: string } | null;
  department: { id: string; name: string } | null;
  approver: { id: string; code: string; name: string } | null;
};

const orgInclude = {
  office: { select: { id: true, name: true } },
  department: { select: { id: true, name: true } },
  approver: { select: { id: true, code: true, name: true } },
} as const;

/** 社員コードで引く（ログイン時に使う） */
export async function findByCode(code: string): Promise<EmployeeWithOrg | null> {
  return prisma.employee.findUnique({
    where: { code: code.trim() },
    include: orgInclude,
  });
}

export async function findById(id: string): Promise<EmployeeWithOrg | null> {
  return prisma.employee.findUnique({
    where: { id },
    include: orgInclude,
  });
}

export type EmployeeFilter = {
  officeId?: string;
  departmentId?: string;
  includeInactive?: boolean;
};

/** 一覧取得。既定では退職者（isActive=false）を除く */
export async function listEmployees(
  filter: EmployeeFilter = {}
): Promise<EmployeeWithOrg[]> {
  return prisma.employee.findMany({
    where: {
      ...(filter.officeId ? { officeId: filter.officeId } : {}),
      ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
      ...(filter.includeInactive ? {} : { isActive: true }),
    },
    include: orgInclude,
    orderBy: [{ office: { sortOrder: 'asc' } }, { code: 'asc' }],
  });
}

/** 指定社員が承認者として担当する部下の一覧 */
export async function listSubordinates(
  approverId: string
): Promise<EmployeeWithOrg[]> {
  return prisma.employee.findMany({
    where: { approverId, isActive: true },
    include: orgInclude,
    orderBy: { code: 'asc' },
  });
}

// 拠点・部署の取得と更新は services/organization.ts に置いてある

/** 承認印に使う表示名。未設定なら氏名を使う（旧版の社員マスタI列と同じ扱い） */
export function stampLabel(employee: Pick<Employee, 'name' | 'stampName'>): string {
  return employee.stampName?.trim() || employee.name;
}

/** 社員マスタの更新（管理者向け）。旧「社員マスタ」シートの手編集に相当する */
export async function updateEmployee(params: {
  id: string;
  name?: string;
  stampName?: string | null;
  officeId?: string | null;
  departmentId?: string | null;
  approverId?: string | null;
  isAdmin?: boolean;
  isActive?: boolean;
}): Promise<EmployeeWithOrg> {
  // 自分自身を承認者にすると承認が永久に回らなくなる
  if (params.approverId && params.approverId === params.id) {
    throw new Error('自分自身を承認者に設定することはできません。');
  }

  return prisma.employee.update({
    where: { id: params.id },
    data: {
      ...(params.name !== undefined ? { name: params.name } : {}),
      ...(params.stampName !== undefined ? { stampName: params.stampName } : {}),
      ...(params.officeId !== undefined ? { officeId: params.officeId } : {}),
      ...(params.departmentId !== undefined ? { departmentId: params.departmentId } : {}),
      ...(params.approverId !== undefined ? { approverId: params.approverId } : {}),
      ...(params.isAdmin !== undefined ? { isAdmin: params.isAdmin } : {}),
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
    },
    include: orgInclude,
  });
}

export class EmployeeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmployeeError';
  }
}

/**
 * 社員の新規登録（管理者向け）。
 *
 * 社員コードはログインIDを兼ねるため一意でなければならない。
 * 旧版はスプレッドシートに手で追記していたので重複が起きえたが、
 * ここは DB の一意制約で担保し、重複時は分かる文言に置き換える。
 */
export async function createEmployee(params: {
  code: string;
  name: string;
  email?: string | null;
  stampName?: string | null;
  officeId?: string | null;
  departmentId?: string | null;
  approverId?: string | null;
  isAdmin?: boolean;
}): Promise<EmployeeWithOrg> {
  try {
    return await prisma.employee.create({
      data: {
        code: params.code,
        name: params.name,
        email: params.email ?? null,
        stampName: params.stampName ?? null,
        officeId: params.officeId ?? null,
        departmentId: params.departmentId ?? null,
        approverId: params.approverId ?? null,
        isAdmin: params.isAdmin ?? false,
      },
      include: orgInclude,
    });
  } catch (e) {
    if (typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002') {
      const target = (e as { meta?: { target?: string[] } }).meta?.target ?? [];
      if (target.includes('email')) {
        throw new EmployeeError('このメールアドレスは既に登録されています。');
      }
      throw new EmployeeError(`社員コード ${params.code} は既に使われています。`);
    }
    throw e;
  }
}
