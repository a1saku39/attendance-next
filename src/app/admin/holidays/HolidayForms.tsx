'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { deleteHolidayAction, upsertHolidayAction } from '@/server/actions/admin';
import { initialActionState } from '@/server/actions/state';

function Notice({ error, message }: { error: string | null; message: string | null }) {
  if (error) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {error}
      </p>
    );
  }
  if (message) {
    return (
      <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
        {message}
      </p>
    );
  }
  return null;
}

function AddSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50 sm:w-auto"
    >
      {pending ? '登録中…' : '登録する'}
    </button>
  );
}

export function AddHolidayForm({ defaultDate }: { defaultDate: string }) {
  const [state, formAction] = useActionState(upsertHolidayAction, initialActionState);

  return (
    <form action={formAction} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-bold text-slate-900">休日を登録</h2>
      <p className="text-sm text-slate-500">
        同じ日付を登録し直すと上書きされます。登録がない日は土日が休日として扱われます。
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="date" className="block text-sm font-medium text-slate-700">
            日付
          </label>
          <input
            id="date"
            name="date"
            type="date"
            defaultValue={defaultDate}
            required
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
          />
        </div>

        <div>
          <label htmlFor="type" className="block text-sm font-medium text-slate-700">
            種別
          </label>
          <select
            id="type"
            name="type"
            defaultValue="COMPANY"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
          >
            <option value="LEGAL">法定休日</option>
            <option value="COMPANY">所定休日</option>
            <option value="PUBLIC">祝日</option>
          </select>
        </div>

        <div>
          <label htmlFor="name" className="block text-sm font-medium text-slate-700">
            名称（任意）
          </label>
          <input
            id="name"
            name="name"
            type="text"
            maxLength={100}
            placeholder="例: 創立記念日"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
          />
        </div>
      </div>

      <Notice error={state.error} message={state.message} />
      <AddSubmit />
    </form>
  );
}

function DeleteSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50"
    >
      {pending ? '削除中…' : '削除'}
    </button>
  );
}

export function DeleteHolidayForm({ date }: { date: string }) {
  const [state, formAction] = useActionState(deleteHolidayAction, initialActionState);

  return (
    <form action={formAction}>
      <input type="hidden" name="date" value={date} />
      <DeleteSubmit />
      {state.error ? (
        <span role="alert" className="ml-2 text-xs text-red-700">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
