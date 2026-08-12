'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { approveAction, revokeApprovalAction } from '@/server/actions/approval';
import { initialActionState } from '@/server/actions/state';

function Submit({ label, tone }: { label: string; tone: 'primary' | 'quiet' }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
        tone === 'primary'
          ? 'bg-slate-900 text-white hover:bg-slate-700'
          : 'border border-slate-300 text-slate-700 hover:bg-slate-100'
      }`}
    >
      {pending ? '処理中…' : label}
    </button>
  );
}

function Result({ error, message }: { error: string | null; message: string | null }) {
  if (error) {
    return (
      <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {error}
      </p>
    );
  }
  if (message) {
    return (
      <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
        {message}
      </p>
    );
  }
  return null;
}

export function ApproveButton({
  targetEmployeeId,
  yearMonth,
}: {
  targetEmployeeId: string;
  yearMonth: string;
}) {
  const [state, formAction] = useActionState(approveAction, initialActionState);

  return (
    <div>
      <form action={formAction}>
        <input type="hidden" name="targetEmployeeId" value={targetEmployeeId} />
        <input type="hidden" name="yearMonth" value={yearMonth} />
        <Submit label="承認する" tone="primary" />
      </form>
      <Result error={state.error} message={state.message} />
    </div>
  );
}

export function RevokeButton({
  targetEmployeeId,
  yearMonth,
}: {
  targetEmployeeId: string;
  yearMonth: string;
}) {
  const [state, formAction] = useActionState(revokeApprovalAction, initialActionState);

  return (
    <div>
      <form action={formAction}>
        <input type="hidden" name="targetEmployeeId" value={targetEmployeeId} />
        <input type="hidden" name="yearMonth" value={yearMonth} />
        <Submit label="承認を取り消す" tone="quiet" />
      </form>
      <Result error={state.error} message={state.message} />
    </div>
  );
}
