import { prisma } from '@/server/db';
import { requireEmployee } from '@/server/auth/session';
import {
  findForgottenSession,
  getRecordForDate,
  openSessionOf,
} from '@/server/services/attendance';
import { getHolidayMapForMonth } from '@/server/services/holiday';
import { resolveHoliday } from '@/lib/holiday';
import { formatJstDate, formatJstTime, formatMinutes, toYearMonth } from '@/lib/time';
import { AppHeader } from '@/components/AppHeader';
import { ClockPanel } from './ClockPanel';
import { ForgottenClockOut } from './ForgottenClockOut';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const HOLIDAY_LABEL: Record<string, string> = {
  LEGAL: '法定休日',
  COMPANY: '所定休日',
  PUBLIC: '祝日',
};

const DAY_TYPE_LABEL: Record<string, string> = {
  WORK: '通常勤務',
  PAID_LEAVE: '有給休暇',
  COMPENSATORY_LEAVE: '代休',
};

export default async function ClockPage({ searchParams }: PageProps<'/'>) {
  const employee = await requireEmployee('/');
  const now = new Date();

  // 管理者専用ページへ入ろうとして弾かれた場合、理由を伝える
  const params = await searchParams;
  const forbidden = params.error === 'forbidden';

  const [record, holidays, subordinateCount, forgotten] = await Promise.all([
    getRecordForDate(employee.id, now),
    getHolidayMapForMonth(toYearMonth(now)),
    prisma.employee.count({ where: { approverId: employee.id, isActive: true } }),
    findForgottenSession(employee.id, now),
  ]);

  const today = formatJstDate(now);
  const holiday = resolveHoliday(now, holidays);
  const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()];

  const sessions = record?.sessions ?? [];
  const working = openSessionOf(record) !== null;
  // 一度退勤したあとの出勤は緊急出動の可能性が高いので、その選択肢を出す
  const finishedOnce = sessions.some((s) => s.clockOutAt);

  // 退勤の押し忘れ。初期値は現在時刻ではなく勤務が始まった日の終わり寄りにせず、
  // 本人に実際の時刻を入れてもらう前提で「今」を置く
  const forgottenLabel = forgotten?.clockInAt
    ? `${formatJstDate(forgotten.clockInAt).replace(/-/g, '/')}（${
        WEEKDAYS[forgotten.attendanceRecord.workDate.getUTCDay()]
      }）${formatJstTime(forgotten.clockInAt)}`
    : '';

  return (
    <>
      <AppHeader
        employee={employee}
        hasSubordinates={subordinateCount > 0}
        current="clock"
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        {forbidden ? (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            そのページを開く権限がありません。管理者にお問い合わせください。
          </p>
        ) : null}

        {forgotten ? (
          <ForgottenClockOut
            sessionId={forgotten.id}
            startedLabel={forgottenLabel}
            defaultAt={`${today}T${formatJstTime(now)}`}
          />
        ) : null}

        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-baseline justify-between">
            <h1 className="text-lg font-bold text-slate-900">
              {today.replace(/-/g, '/')}（{weekday}）
            </h1>
            {holiday ? (
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                {HOLIDAY_LABEL[holiday]}
              </span>
            ) : null}
          </div>

          {/* 同じ日に緊急出動で複数回勤務することがあるため、1回ずつ並べて出す */}
          {sessions.length === 0 ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">
              まだ打刻がありません。
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {sessions.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2.5"
                >
                  <span className="tabular-nums text-slate-900">
                    {s.clockInAt ? formatJstTime(s.clockInAt) : '—'}
                    <span className="mx-1.5 text-slate-400">→</span>
                    {s.clockOutAt
                      ? formatJstTime(s.clockOutAt)
                      : s.clockInAt
                        ? '勤務中'
                        : '—'}
                    {s.kind === 'EMERGENCY' ? (
                      <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">
                        緊急
                      </span>
                    ) : null}
                  </span>
                  <span className="tabular-nums text-sm text-slate-500">
                    {formatMinutes(s.workMinutes) || ''}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-3">
            <span className="text-sm text-slate-500">本日の合計</span>
            <span className="text-lg font-semibold tabular-nums text-slate-900">
              {formatMinutes(record?.workMinutes) || '—'}
            </span>
          </p>

          {record && record.dayType !== 'WORK' ? (
            <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
              この日は「{DAY_TYPE_LABEL[record.dayType]}」として登録されています。
            </p>
          ) : null}

          {record?.remarks ? (
            <p className="mt-3 text-sm text-slate-600">備考: {record.remarks}</p>
          ) : null}
        </section>

        <ClockPanel today={today} working={working} showEmergency={finishedOnce} />
      </main>
    </>
  );
}
