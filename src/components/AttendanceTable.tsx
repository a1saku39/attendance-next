import type { AttendanceRecord } from '@prisma/client';
import type { HolidayMap } from '@/lib/holiday';
import { resolveHoliday } from '@/lib/holiday';
import { formatJstTime, formatMinutes } from '@/lib/time';
import type { MonthlySummary } from '@/server/services/attendance';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const DAY_TYPE_LABEL: Record<string, string> = {
  WORK: '',
  PAID_LEAVE: '有給',
  COMPENSATORY_LEAVE: '代休',
};

export function SummaryCards({ summary }: { summary: MonthlySummary }) {
  const items = [
    { label: '出勤日数', value: `${summary.workDays}日` },
    { label: '勤務時間', value: formatMinutes(summary.totalWorkMinutes) || '0:00' },
    { label: '有給', value: `${summary.paidLeaveDays}日` },
    { label: '代休', value: `${summary.compensatoryLeaveDays}日` },
  ];

  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg bg-white p-3 text-center ring-1 ring-slate-200">
          <dt className="text-xs text-slate-500">{item.label}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 月次の打刻一覧。
 * 未退勤の日は行を強調する。承認前に潰すべき箇所が一目で分かるようにするため。
 */
export function AttendanceTable({
  records,
  holidays,
}: {
  records: ReadonlyArray<AttendanceRecord>;
  holidays: HolidayMap;
}) {
  if (records.length === 0) {
    return (
      <p className="rounded-lg bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-200">
        この月の打刻記録はまだありません。
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-slate-200">
      <table className="w-full min-w-[34rem] border-collapse bg-white text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th scope="col" className="px-3 py-2 font-medium">日付</th>
            <th scope="col" className="px-3 py-2 font-medium">区分</th>
            <th scope="col" className="px-3 py-2 font-medium">出勤</th>
            <th scope="col" className="px-3 py-2 font-medium">退勤</th>
            <th scope="col" className="px-3 py-2 font-medium">勤務時間</th>
            <th scope="col" className="px-3 py-2 font-medium">備考</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => {
            const day = r.workDate.getUTCDate();
            const weekday = WEEKDAYS[r.workDate.getUTCDay()];
            const holiday = resolveHoliday(r.workDate, holidays);
            const incomplete = Boolean(r.clockInAt && !r.clockOutAt);

            return (
              <tr
                key={r.id}
                className={`border-b border-slate-100 last:border-0 ${
                  incomplete ? 'bg-amber-50' : ''
                }`}
              >
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {day}日
                  <span className={holiday ? 'ml-1 text-rose-600' : 'ml-1 text-slate-400'}>
                    ({weekday})
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                  {DAY_TYPE_LABEL[r.dayType]}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {r.clockInAt ? formatJstTime(r.clockInAt) : '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {r.clockOutAt ? formatJstTime(r.clockOutAt) : incomplete ? '未退勤' : '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  {formatMinutes(r.workMinutes) || '—'}
                </td>
                <td className="px-3 py-2 text-slate-600">{r.remarks ?? ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
