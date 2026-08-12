'use client';

import { useState } from 'react';
import { RecordEditForm, type EditableRow } from './RecordEditForm';

export type DisplayRow = EditableRow & {
  label: string;
  weekday: string;
  isHoliday: boolean;
  workMinutes: string;
  incomplete: boolean;
};

const DAY_TYPE_LABEL: Record<EditableRow['dayType'], string> = {
  WORK: '',
  PAID_LEAVE: '有給',
  COMPENSATORY_LEAVE: '代休',
};

/**
 * 自分の月次打刻一覧。行を開くとその場で修正できる。
 *
 * 打ち忘れ・誤打刻を各自で直せるようにするための画面で、
 * 管理者に依頼しなくても完結する。承認済みの月は locked で編集不可。
 */
export function MonthlyRecordList({
  rows,
  monthRange,
  locked,
}: {
  rows: DisplayRow[];
  monthRange: { min: string; max: string };
  locked: boolean;
}) {
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const blankRow: EditableRow = {
    date: monthRange.min,
    dayType: 'WORK',
    remarks: '',
    sessions: [],
  };

  return (
    <div className="space-y-3">
      {!locked ? (
        <div>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="text-sm text-slate-600 underline underline-offset-2"
          >
            {adding ? '追加をやめる' : '打ち忘れた日を追加する'}
          </button>

          {adding ? (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white p-4">
              <RecordEditForm
                row={blankRow}
                allowDateChange
                monthRange={monthRange}
                showDelete={false}
                onDone={() => setAdding(false)}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="rounded-lg bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-200">
          この月の打刻記録はまだありません。
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg ring-1 ring-slate-200">
          {rows.map((r) => {
            const open = openDate === r.date;
            return (
              <li key={r.date} className={r.incomplete ? 'bg-amber-50' : 'bg-white'}>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm tabular-nums text-slate-900">
                      {r.label}
                      <span className={r.isHoliday ? 'ml-1 text-rose-600' : 'ml-1 text-slate-400'}>
                        ({r.weekday})
                      </span>
                      {DAY_TYPE_LABEL[r.dayType] ? (
                        <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-800">
                          {DAY_TYPE_LABEL[r.dayType]}
                        </span>
                      ) : null}
                    </p>
                    {/* 同じ日に複数回勤務することがあるので1回ずつ並べる */}
                    <div className="mt-0.5 text-xs text-slate-500">
                      {r.dayType !== 'WORK' ? (
                        <p>時刻なし</p>
                      ) : r.sessions.length === 0 ? (
                        <p>打刻なし</p>
                      ) : (
                        <ul className="space-y-0.5 tabular-nums">
                          {r.sessions.map((s) => (
                            <li key={s.id}>
                              {s.clockIn || '—'} →{' '}
                              {s.clockOut || (s.clockIn ? '未退勤' : '—')}
                              {s.workMinutes ? ` / ${s.workMinutes}` : ''}
                              {s.kind === 'EMERGENCY' ? (
                                <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-rose-700">
                                  緊急
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                      {r.remarks ? <p className="mt-0.5">{r.remarks}</p> : null}
                    </div>
                  </div>

                  {!locked ? (
                    <button
                      type="button"
                      onClick={() => setOpenDate(open ? null : r.date)}
                      aria-expanded={open}
                      className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      {open ? '閉じる' : '修正'}
                    </button>
                  ) : null}
                </div>

                {open && !locked ? (
                  <div className="border-t border-slate-100 px-4 py-4">
                    <RecordEditForm row={r} onDone={() => setOpenDate(null)} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
