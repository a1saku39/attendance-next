'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { closeForgottenSessionAction } from '@/server/actions/attendance';
import { initialActionState } from '@/server/actions/state';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-amber-700 px-4 py-3 text-base font-bold text-white transition-colors hover:bg-amber-800 disabled:opacity-50"
    >
      {pending ? '記録中…' : '退勤を記録する'}
    </button>
  );
}

/**
 * 退勤の押し忘れをその場で直すための案内。
 *
 * 深夜の緊急対応のあと、帰宅してそのまま退勤を押し忘れることが起きうる。
 * 気づかないまま月末を迎えると本人確認も承認も止まるため、
 * 打刻画面を開いた時点で最初に目に入る場所に出す。
 */
export function ForgottenClockOut({
  sessionId,
  startedLabel,
  defaultAt,
}: {
  sessionId: string;
  /** 「8/10（月）22:00」のような、いつ始まった勤務かを示す文字列 */
  startedLabel: string;
  /** 退勤日時の初期値（datetime-local の形式） */
  defaultAt: string;
}) {
  const [state, formAction] = useActionState(
    closeForgottenSessionAction,
    initialActionState
  );

  return (
    <section className="mb-6 rounded-xl border-2 border-amber-400 bg-amber-50 p-5">
      <h2 className="text-base font-bold text-amber-900">退勤が記録されていません</h2>
      <p className="mt-1 text-sm text-amber-900">
        {startedLabel} からの勤務が、退勤を押さないまま残っています。
        実際に退勤した日時を入れてください。
      </p>

      <form action={formAction} className="mt-4 space-y-3">
        <input type="hidden" name="sessionId" value={sessionId} />

        <div>
          <label htmlFor="forgotten-at" className="block text-sm font-medium text-amber-900">
            退勤した日時
          </label>
          <input
            id="forgotten-at"
            name="at"
            type="datetime-local"
            defaultValue={defaultAt}
            required
            className="mt-1 w-full rounded-lg border border-amber-400 bg-white px-3 py-2 outline-none focus:border-amber-700"
          />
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

        <Submit />
      </form>
    </section>
  );
}
