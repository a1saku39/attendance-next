'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  deleteOwnRecordAction,
  updateOwnRecordAction,
} from '@/server/actions/attendance';
import { initialActionState } from '@/server/actions/state';

export type EditableRow = {
  date: string;
  dayType: 'WORK' | 'PAID_LEAVE' | 'COMPENSATORY_LEAVE';
  clockIn: string;
  clockOut: string;
  remarks: string;
};

function Saving({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
    >
      {pending ? '保存中…' : label}
    </button>
  );
}

function Deleting() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50"
    >
      {pending ? '削除中…' : 'この日の記録を削除'}
    </button>
  );
}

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

/**
 * 打刻の修正フォーム。
 *
 * 既存の日を直す場合は date を固定し、打ち忘れた日を足す場合は
 * 日付も選べるようにする（allowDateChange）。
 */
export function RecordEditForm({
  row,
  allowDateChange = false,
  monthRange,
  onDone,
  showDelete = true,
}: {
  row: EditableRow;
  allowDateChange?: boolean;
  monthRange?: { min: string; max: string };
  onDone?: () => void;
  showDelete?: boolean;
}) {
  const [saveState, saveAction] = useActionState(updateOwnRecordAction, initialActionState);
  const [deleteState, deleteAction] = useActionState(
    deleteOwnRecordAction,
    initialActionState
  );

  return (
    <div className="space-y-3">
      <form action={saveAction} className="space-y-3">
        {allowDateChange ? (
          <div>
            <label
              htmlFor={`date-${row.date}`}
              className="block text-sm font-medium text-slate-700"
            >
              日付
            </label>
            <input
              id={`date-${row.date}`}
              name="date"
              type="date"
              defaultValue={row.date}
              min={monthRange?.min}
              max={monthRange?.max}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
            />
          </div>
        ) : (
          <input type="hidden" name="date" value={row.date} />
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor={`dayType-${row.date}`}
              className="block text-sm font-medium text-slate-700"
            >
              区分
            </label>
            <select
              id={`dayType-${row.date}`}
              name="dayType"
              defaultValue={row.dayType}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
            >
              <option value="WORK">通常勤務</option>
              <option value="PAID_LEAVE">有給休暇</option>
              <option value="COMPENSATORY_LEAVE">代休</option>
            </select>
          </div>

          <div>
            <label
              htmlFor={`clockIn-${row.date}`}
              className="block text-sm font-medium text-slate-700"
            >
              出勤
            </label>
            <input
              id={`clockIn-${row.date}`}
              name="clockIn"
              type="time"
              defaultValue={row.clockIn}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor={`clockOut-${row.date}`}
              className="block text-sm font-medium text-slate-700"
            >
              退勤
            </label>
            <input
              id={`clockOut-${row.date}`}
              name="clockOut"
              type="time"
              defaultValue={row.clockOut}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
            />
          </div>
        </div>

        <p className="text-xs text-slate-500">
          夜勤で日付をまたぐ場合も、出勤した日の行に「22:00 → 06:00」のように入れてください。
          有給・代休を選ぶと時刻は記録されません。
        </p>

        <div>
          <label
            htmlFor={`remarks-${row.date}`}
            className="block text-sm font-medium text-slate-700"
          >
            備考
          </label>
          <input
            id={`remarks-${row.date}`}
            name="remarks"
            type="text"
            defaultValue={row.remarks}
            maxLength={500}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900"
          />
        </div>

        <Notice error={saveState.error} message={saveState.message} />

        <div className="flex items-center gap-2">
          <Saving label={allowDateChange ? '登録する' : '保存する'} />
          {onDone ? (
            <button
              type="button"
              onClick={onDone}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-100"
            >
              閉じる
            </button>
          ) : null}
        </div>
      </form>

      {showDelete ? (
        <form action={deleteAction} className="border-t border-slate-100 pt-3">
          <input type="hidden" name="date" value={row.date} />
          <Deleting />
          <Notice error={deleteState.error} message={deleteState.message} />
        </form>
      ) : null}
    </div>
  );
}
