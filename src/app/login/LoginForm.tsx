'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { login, type LoginState } from '@/server/auth/actions';

const initialState: LoginState = { error: null };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-slate-900 px-4 py-3 text-base font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
    >
      {pending ? 'ログイン中…' : 'ログイン'}
    </button>
  );
}

export function LoginForm({
  next,
  accessCodeRequired,
}: {
  next?: string;
  accessCodeRequired: boolean;
}) {
  const [state, formAction] = useActionState(login, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}

      <div>
        <label htmlFor="code" className="block text-sm font-medium text-slate-700">
          社員コード
        </label>
        <input
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="username"
          autoFocus
          required
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 outline-none focus:border-slate-900"
        />
      </div>

      {accessCodeRequired ? (
        <div>
          <label
            htmlFor="accessCode"
            className="block text-sm font-medium text-slate-700"
          >
            アクセスコード
          </label>
          <input
            id="accessCode"
            name="accessCode"
            type="password"
            autoComplete="current-password"
            required
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 outline-none focus:border-slate-900"
          />
        </div>
      ) : null}

      {state.error ? (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {state.error}
        </p>
      ) : null}

      <SubmitButton />
    </form>
  );
}
