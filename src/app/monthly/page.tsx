import { prisma } from '@/server/db';
import { requireEmployee } from '@/server/auth/session';
import { getMonthlyRecords, summarize } from '@/server/services/attendance';
import { getHolidayMapForMonth } from '@/server/services/holiday';
import { getStatus } from '@/server/services/approval';
import { resolveHoliday } from '@/lib/holiday';
import {
  formatJstTime,
  formatMinutes,
  toYearMonth,
  yearMonthRange,
} from '@/lib/time';
import { AppHeader } from '@/components/AppHeader';
import { MonthPicker } from '@/components/MonthPicker';
import { SummaryCards } from '@/components/AttendanceTable';
import { SelfConfirmForm } from './SelfConfirmForm';
import { MonthlyRecordList, type DisplayRow } from './MonthlyRecordList';

const YEAR_MONTH = /^\d{4}-\d{2}$/;
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const DAY_MS = 24 * 60 * 60 * 1000;

const STATE_LABEL = {
  UNCONFIRMED: { text: '未確認', className: 'bg-slate-100 text-slate-700' },
  SELF_CONFIRMED: { text: '本人確認済み', className: 'bg-sky-100 text-sky-800' },
  APPROVED: { text: '承認済み', className: 'bg-emerald-100 text-emerald-800' },
} as const;

export default async function MonthlyPage({ searchParams }: PageProps<'/monthly'>) {
  const employee = await requireEmployee('/monthly');
  const params = await searchParams;

  const raw = typeof params.ym === 'string' ? params.ym : '';
  const yearMonth = YEAR_MONTH.test(raw) ? raw : toYearMonth(new Date());

  const [records, holidays, status, subordinateCount] = await Promise.all([
    getMonthlyRecords(employee.id, yearMonth),
    getHolidayMapForMonth(yearMonth),
    getStatus(employee.id, yearMonth),
    prisma.employee.count({ where: { approverId: employee.id, isActive: true } }),
  ]);

  const summary = summarize(records);
  const badge = STATE_LABEL[status.state];

  // 承認済みの月は本人が書き換えられないようにする（承認の前提が崩れるため）
  const locked = status.state === 'APPROVED';

  const { start, end } = yearMonthRange(yearMonth);
  const monthRange = {
    min: start.toISOString().slice(0, 10),
    max: new Date(end.getTime() - DAY_MS).toISOString().slice(0, 10),
  };

  const rows: DisplayRow[] = records.map((r) => ({
    date: r.workDate.toISOString().slice(0, 10),
    label: `${r.workDate.getUTCDate()}日`,
    weekday: WEEKDAYS[r.workDate.getUTCDay()],
    isHoliday: resolveHoliday(r.workDate, holidays) !== null,
    dayType: r.dayType,
    workMinutes: formatMinutes(r.workMinutes),
    remarks: r.remarks ?? '',
    incomplete: r.sessions.some((s) => s.clockInAt && !s.clockOutAt),
    sessions: r.sessions.map((s) => ({
      id: s.id,
      kind: s.kind,
      clockIn: s.clockInAt ? formatJstTime(s.clockInAt) : '',
      clockOut: s.clockOutAt ? formatJstTime(s.clockOutAt) : '',
      workMinutes: formatMinutes(s.workMinutes),
    })),
  }));

  return (
    <>
      <AppHeader
        employee={employee}
        hasSubordinates={subordinateCount > 0}
        current="monthly"
      />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6">
        <MonthPicker basePath="/monthly" yearMonth={yearMonth} />

        <SummaryCards summary={summary} />

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">承認状況</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
            >
              {badge.text}
            </span>
          </div>

          <dl className="mt-3 space-y-1 text-sm text-slate-600">
            {status.selfConfirmedByName ? (
              <div className="flex gap-2">
                <dt>担当者印:</dt>
                <dd>
                  {status.selfConfirmedByName}
                  {status.selfConfirmedAt
                    ? `（${status.selfConfirmedAt.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })}）`
                    : ''}
                </dd>
              </div>
            ) : null}
            {status.approvedByName ? (
              <div className="flex gap-2">
                <dt>承認者印:</dt>
                <dd>
                  {status.approvedByName}
                  {status.approvedAt
                    ? `（${status.approvedAt.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })}）`
                    : ''}
                </dd>
              </div>
            ) : null}
          </dl>

          {status.state === 'UNCONFIRMED' ? (
            <div className="mt-4">
              <SelfConfirmForm
                yearMonth={yearMonth}
                incompleteDays={summary.incompleteDays}
              />
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">
              {status.state === 'APPROVED'
                ? 'この月は上長の承認が完了しています。'
                : '担当者印を押しました。上長の承認をお待ちください。'}
            </p>
          )}
        </section>

        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-base font-bold text-slate-900">打刻一覧</h2>
            {!locked ? (
              <p className="text-xs text-slate-500">打ち忘れや誤りはご自身で直せます</p>
            ) : null}
          </div>

          {locked ? (
            <p className="mb-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
              上長の承認が済んでいるため、この月は編集できません。
              修正が必要な場合は承認者に取り消しを依頼してください。
            </p>
          ) : null}

          <MonthlyRecordList rows={rows} monthRange={monthRange} locked={locked} />
        </section>
      </main>
    </>
  );
}
