/**
 * 拠点・部署マスタ
 *
 * 旧GAS版では「社員マスタ」C列に部署名を直接書いていたため、
 * 表記ゆれや改名のたびに全行を書き換える必要があった。
 * ここではマスタとして独立させ、社員は ID で参照する。
 *
 * 削除は用意していない。社員が参照している拠点・部署を消すと
 * 過去の所属が失われるため、使わなくなったものは isActive を false にする。
 * 無効にしても既存社員の所属はそのまま残り、新規選択肢から外れるだけ。
 */
import type { Department, Office } from '@prisma/client';
import { prisma } from '../db';

export type OrgFilter = { includeInactive?: boolean };

export async function listOffices(filter: OrgFilter = {}): Promise<Office[]> {
  return prisma.office.findMany({
    where: filter.includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export async function listDepartments(filter: OrgFilter = {}): Promise<Department[]> {
  return prisma.department.findMany({
    where: filter.includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export class OrganizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrganizationError';
  }
}

/** 名前の重複は一意制約で弾かれるが、利用者に分かる文言に置き換える */
function toDuplicateError(e: unknown, label: string): never {
  if (
    typeof e === 'object' &&
    e !== null &&
    (e as { code?: string }).code === 'P2002'
  ) {
    throw new OrganizationError(`同じ名前の${label}が既に登録されています。`);
  }
  throw e;
}

export async function createOffice(params: {
  name: string;
  sortOrder: number;
}): Promise<Office> {
  try {
    return await prisma.office.create({
      data: { name: params.name, sortOrder: params.sortOrder },
    });
  } catch (e) {
    toDuplicateError(e, '拠点');
  }
}

export async function updateOffice(params: {
  id: string;
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
}): Promise<Office> {
  try {
    return await prisma.office.update({
      where: { id: params.id },
      data: {
        ...(params.name !== undefined ? { name: params.name } : {}),
        ...(params.sortOrder !== undefined ? { sortOrder: params.sortOrder } : {}),
        ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      },
    });
  } catch (e) {
    toDuplicateError(e, '拠点');
  }
}

export async function createDepartment(params: {
  name: string;
  sortOrder: number;
}): Promise<Department> {
  try {
    return await prisma.department.create({
      data: { name: params.name, sortOrder: params.sortOrder },
    });
  } catch (e) {
    toDuplicateError(e, '部署');
  }
}

export async function updateDepartment(params: {
  id: string;
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
}): Promise<Department> {
  try {
    return await prisma.department.update({
      where: { id: params.id },
      data: {
        ...(params.name !== undefined ? { name: params.name } : {}),
        ...(params.sortOrder !== undefined ? { sortOrder: params.sortOrder } : {}),
        ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      },
    });
  } catch (e) {
    toDuplicateError(e, '部署');
  }
}

/** 所属している社員数。無効化してよいか判断するために使う */
export async function countEmployeesByOrg(): Promise<{
  offices: Map<string, number>;
  departments: Map<string, number>;
}> {
  const [byOffice, byDepartment] = await Promise.all([
    prisma.employee.groupBy({
      by: ['officeId'],
      where: { isActive: true },
      _count: { _all: true },
    }),
    prisma.employee.groupBy({
      by: ['departmentId'],
      where: { isActive: true },
      _count: { _all: true },
    }),
  ]);

  return {
    offices: new Map(
      byOffice.filter((r) => r.officeId).map((r) => [r.officeId!, r._count._all])
    ),
    departments: new Map(
      byDepartment
        .filter((r) => r.departmentId)
        .map((r) => [r.departmentId!, r._count._all])
    ),
  };
}
