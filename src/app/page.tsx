import { prisma } from '@/server/db';
import { requireEmployee } from '@/server/auth/session';
import { getRecordForDate } from '@/server/services/attendance';
import { getHolidayMapForMonth } from '@/server/services/holiday';
import { resolveHoliday } from '@/lib/holiday';
import { formatJstDate, formatJstTime, formatMinutes, toYearMonth } from '@/lib/time';
import { AppHeader } from '@/components/AppHeader';
import { ClockPanel } from './ClockPanel';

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

  const [record, holidays, subordinateCount] = await Promise.all([
    getRecordForDate(employee.id, now),
    getHolidayMapForMonth(toYearMonth(now)),
    prisma.employee.count({ where: { approverId: employee.id, isActive: true } }),
  ]);

  const today = formatJstDate(now);
  const holiday = resolveHoliday(now, holidays);
  const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()];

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

          <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-slate-50 py-3">
              <dt className="text-xs text-slate-500">出勤</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                {record?.clockInAt ? formatJstTime(record.clockInAt) : '—'}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 py-3">
              <dt className="text-xs text-slate-500">退勤</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                {record?.clockOutAt ? formatJstTime(record.clockOutAt) : '—'}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 py-3">
              <dt className="text-xs text-slate-500">勤務時間</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                {formatMinutes(record?.workMinutes) || '—'}
              </dd>
            </div>
          </dl>

          {record && record.dayType !== 'WORK' ? (
            <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
              この日は「{DAY_TYPE_LABEL[record.dayType]}」として登録されています。
            </p>
          ) : null}

          {record?.remarks ? (
            <p className="mt-3 text-sm text-slate-600">備考: {record.remarks}</p>
          ) : null}
        </section>

        <ClockPanel today={today} />
      </main>
    </>
  );
}
