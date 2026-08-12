'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { updateEmployeeAction } from '@/server/actions/admin';
import { initialActionState } from '@/server/actions/state';

export type Option = { id: string; name: string };

export type EmployeeRowData = {
  id: string;
  code: string;
  name: string;
  stampName: string | null;
  officeId: string | null;
  departmentId: string | null;
  approverId: string | null;
  isAdmin: boolean;
  isActive: boolean;
  officeName: string | null;
  departmentName: string | null;
  approverName: string | null;
};

function Save() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
    >
      {pending ? '保存中…' : '保存する'}
    </button>
  );
}

export function EmployeeRow({
  employee,
  offices,
  departments,
  approvers,
}: {
  employee: EmployeeRowData;
  offices: Option[];
  departments: Option[];
  approvers: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(updateEmployeeAction, initialActionState);

  return (
    <li className="bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-slate-50"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-slate-900">
            {employee.name}
            {employee.isAdmin ? (
              <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">
                管理者
              </span>
            ) : null}
            {!employee.isActive ? (
              <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">
                退職
              </span>
            ) : null}
          </span>
          <span className="block truncate text-xs text-slate-500">
            {employee.code}
            {employee.officeName ? ` / ${employee.officeName}` : ''}
            {employee.departmentName ? ` / ${employee.departmentName}` : ''}
            {` / 承認者: ${employee.approverName ?? '未設定'}`}
          </span>
        </span>
        <span className="ml-3 shrink-0 text-sm text-slate-400">{open ? '閉じる' : '編集'}</span>
      </button>

      {open ? (
        <form action={formAction} className="space-y-3 border-t border-slate-100 px-4 py-4">
          <input type="hidden" name="id" value={employee.id} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`name-${employee.id}`}
                className="block text-sm font-medium text-slate-700"
              >
                氏名
              </label>
              <input
                id={`name-${employee.id}`}
                name="name"
                type="text"
                defaultValue={employee.name}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor={`stampName-${employee.id}`}
                className="block text-sm font-medium text-slate-700"
              >
                承認印の表示名（空欄なら氏名）
              </label>
              <input
                id={`stampName-${employee.id}`}
                name="stampName"
                type="text"
                defaultValue={employee.stampName ?? ''}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor={`officeId-${employee.id}`}
                className="block text-sm font-medium text-slate-700"
              >
                拠点
              </label>
              <select
                id={`officeId-${employee.id}`}
                name="officeId"
                defaultValue={employee.officeId ?? ''}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              >
                <option value="">未設定</option>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`departmentId-${employee.id}`}
                className="block text-sm font-medium text-slate-700"
              >
                部署
              </label>
              <select
                id={`departmentId-${employee.id}`}
                name="departmentId"
                defaultValue={employee.departmentId ?? ''}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              >
                <option value="">未設定</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor={`approverId-${employee.id}`}
                className="block text-sm font-medium text-slate-700"
              >
                承認者（上長）
              </label>
              <select
                id={`approverId-${employee.id}`}
                name="approverId"
                defaultValue={employee.approverId ?? ''}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              >
                <option value="">未設定</option>
                {approvers
                  .filter((a) => a.id !== employee.id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                未設定のままだと、この社員の月次承認ができません。
              </p>
            </div>
          </div>

          <div className="flex gap-5">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="isAdmin"
                defaultChecked={employee.isAdmin}
                className="size-4"
              />
              管理者
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={employee.isActive}
                className="size-4"
              />
              在籍中
            </label>
          </div>

          {state.error ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {state.error}
            </p>
          ) : null}
          {state.message ? (
            <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {state.message}
            </p>
          ) : null}

          <Save />
        </form>
      ) : null}
    </li>
  );
}
