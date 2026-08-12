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

export async function listOffices() {
  return prisma.office.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
}

export async function listDepartments() {
  return prisma.department.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
}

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
