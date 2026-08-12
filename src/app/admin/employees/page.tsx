import Link from 'next/link';
import { requireAdmin } from '@/server/auth/session';
import { listEmployees } from '@/server/services/employee';
import { listDepartments, listOffices } from '@/server/services/organization';
import { AppHeader } from '@/components/AppHeader';
import { EmployeeRow } from './EmployeeRow';
import { NewEmployeeForm } from './NewEmployeeForm';

export default async function AdminEmployeesPage() {
  const viewer = await requireAdmin('/admin/employees');

  const [employees, offices, departments] = await Promise.all([
    // 退職者も編集できるよう含めて取得する
    listEmployees({ includeInactive: true }),
    listOffices(),
    listDepartments(),
  ]);

  const approvers = employees
    .filter((e) => e.isActive)
    .map((e) => ({ id: e.id, name: `${e.name}（${e.code}）` }));

  const withoutApprover = employees.filter((e) => e.isActive && !e.approverId).length;

  return (
    <>
      <AppHeader employee={viewer} hasSubordinates current="admin" />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6">
        <Link href="/admin" className="text-sm text-slate-500 underline underline-offset-2">
          ← 管理に戻る
        </Link>

        <div>
          <h1 className="text-lg font-bold text-slate-900">社員マスタ</h1>
          <p className="mt-1 text-sm text-slate-500">
            在籍 {employees.filter((e) => e.isActive).length} 名 / 全 {employees.length} 名
          </p>
        </div>

        <NewEmployeeForm
          offices={offices.map((o) => ({ id: o.id, name: o.name }))}
          departments={departments.map((d) => ({ id: d.id, name: d.name }))}
          approvers={approvers}
        />

        {withoutApprover > 0 ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            承認者が未設定の社員が {withoutApprover} 名います。この社員の月次承認はできません。
          </p>
        ) : null}

        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg ring-1 ring-slate-200">
          {employees.map((e) => (
            <EmployeeRow
              key={e.id}
              employee={{
                id: e.id,
                code: e.code,
                name: e.name,
                stampName: e.stampName,
                officeId: e.officeId,
                departmentId: e.departmentId,
                approverId: e.approverId,
                isAdmin: e.isAdmin,
                isActive: e.isActive,
                officeName: e.office?.name ?? null,
                departmentName: e.department?.name ?? null,
                approverName:
                  employees.find((x) => x.id === e.approverId)?.name ?? null,
              }}
              offices={offices.map((o) => ({ id: o.id, name: o.name }))}
              departments={departments.map((d) => ({ id: d.id, name: d.name }))}
              approvers={approvers}
            />
          ))}
        </ul>
      </main>
    </>
  );
}
