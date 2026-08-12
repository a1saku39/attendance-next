'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { createEmployeeAction } from '@/server/actions/admin';
import { initialActionState } from '@/server/actions/state';
import type { Option } from './EmployeeRow';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
    >
      {pending ? '登録中…' : '登録する'}
    </button>
  );
}

export function NewEmployeeForm({
  offices,
  departments,
  approvers,
}: {
  offices: Option[];
  departments: Option[];
  approvers: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(createEmployeeAction, initialActionState);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">社員を登録</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            社員コードがログインIDになります。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
        >
          {open ? '閉じる' : '新規登録'}
        </button>
      </div>

      {open ? (
        <form action={formAction} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-code" className="block text-sm font-medium text-slate-700">
                社員コード <span className="text-red-600">*</span>
              </label>
              <input
                id="new-code"
                name="code"
                type="text"
                required
                maxLength={32}
                inputMode="numeric"
                placeholder="例: 1011"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="new-name" className="block text-sm font-medium text-slate-700">
                氏名 <span className="text-red-600">*</span>
              </label>
              <input
                id="new-name"
                name="name"
                type="text"
                required
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="new-stampName" className="block text-sm font-medium text-slate-700">
                承認印の表示名（空欄なら氏名）
              </label>
              <input
                id="new-stampName"
                name="stampName"
                type="text"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label htmlFor="new-email" className="block text-sm font-medium text-slate-700">
                メールアドレス（任意）
              </label>
              <input
                id="new-email"
                name="email"
                type="email"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              />
              <p className="mt-1 text-xs text-slate-500">
                将来 Google Workspace と連携する際の紐付けに使います。今は未使用です。
              </p>
            </div>

            <div>
              <label htmlFor="new-officeId" className="block text-sm font-medium text-slate-700">
                拠点
              </label>
              <select
                id="new-officeId"
                name="officeId"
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
                htmlFor="new-departmentId"
                className="block text-sm font-medium text-slate-700"
              >
                部署
              </label>
              <select
                id="new-departmentId"
                name="departmentId"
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
                htmlFor="new-approverId"
                className="block text-sm font-medium text-slate-700"
              >
                承認者（上長）
              </label>
              <select
                id="new-approverId"
                name="approverId"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
              >
                <option value="">未設定</option>
                {approvers.map((a) => (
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

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="isAdmin" className="size-4" />
            管理者にする
          </label>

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

          <Submit />
        </form>
      ) : null}
    </div>
  );
}
