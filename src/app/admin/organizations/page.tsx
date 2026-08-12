import Link from 'next/link';
import { requireAdmin } from '@/server/auth/session';
import {
  countEmployeesByOrg,
  listDepartments,
  listOffices,
} from '@/server/services/organization';
import { AppHeader } from '@/components/AppHeader';
import { OrganizationSection, type OrgItem } from './OrganizationForms';

export default async function OrganizationsPage() {
  const viewer = await requireAdmin('/admin/organizations');

  const [offices, departments, counts] = await Promise.all([
    listOffices({ includeInactive: true }),
    listDepartments({ includeInactive: true }),
    countEmployeesByOrg(),
  ]);

  const officeItems: OrgItem[] = offices.map((o) => ({
    id: o.id,
    name: o.name,
    sortOrder: o.sortOrder,
    isActive: o.isActive,
    employeeCount: counts.offices.get(o.id) ?? 0,
  }));

  const departmentItems: OrgItem[] = departments.map((d) => ({
    id: d.id,
    name: d.name,
    sortOrder: d.sortOrder,
    isActive: d.isActive,
    employeeCount: counts.departments.get(d.id) ?? 0,
  }));

  return (
    <>
      <AppHeader employee={viewer} hasSubordinates current="admin" />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6">
        <Link href="/admin" className="text-sm text-slate-500 underline underline-offset-2">
          ← 管理に戻る
        </Link>

        <div>
          <h1 className="text-lg font-bold text-slate-900">拠点・部署マスタ</h1>
          <p className="mt-1 text-sm text-slate-500">
            組織変更にあわせて追加・改名できます。使わなくなったものは削除ではなく
            「使用する」のチェックを外してください。過去の所属が失われないようにするためです。
          </p>
        </div>

        <OrganizationSection kind="office" label="拠点" items={officeItems} />
        <OrganizationSection kind="department" label="部署" items={departmentItems} />
      </main>
    </>
  );
}
