'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { selfConfirmAction } from '@/server/actions/approval';
import { initialActionState } from '@/server/actions/state';

function Submit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="w-full rounded-lg bg-slate-900 px-4 py-3 text-base font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50 sm:w-auto"
    >
      {pending ? '処理中…' : '担当者印を押す'}
    </button>
  );
}

export function SelfConfirmForm({
  yearMonth,
  incompleteDays,
}: {
  yearMonth: string;
  incompleteDays: number;
}) {
  const [state, formAction] = useActionState(selfConfirmAction, initialActionState);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="yearMonth" value={yearMonth} />

      {incompleteDays > 0 ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          未退勤の日が {incompleteDays} 日あります。打刻を直してから押すことをおすすめします。
        </p>
      ) : null}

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

      <Submit disabled={false} />
    </form>
  );
}
