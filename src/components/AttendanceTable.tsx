import type { HolidayMap } from '@/lib/holiday';
import { resolveHoliday } from '@/lib/holiday';
import { formatJstTime, formatMinutes } from '@/lib/time';
import type { MonthlySummary, RecordWithSessions } from '@/server/services/attendance';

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
    <div className="space-y-2">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((item) => (
          <div
            key={item.label}
            className="rounded-lg bg-white p-3 text-center ring-1 ring-slate-200"
          >
            <dt className="text-xs text-slate-500">{item.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* 緊急出動は勤務時間に含めたうえで、内訳として別に示す */}
      {summary.emergencyCount > 0 ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          うち緊急出動 {summary.emergencyCount} 回 /{' '}
          {formatMinutes(summary.emergencyMinutes) || '0:00'}
        </p>
      ) : null}
    </div>
  );
}

/**
 * 月次の打刻一覧（承認者が見る読み取り専用の表）。
 * 同じ日に複数回勤務した場合は行の中に並べて出す。
 * 未退勤の日は行を強調する。承認前に潰すべき箇所が一目で分かるようにするため。
 */
export function AttendanceTable({
  records,
  holidays,
}: {
  records: ReadonlyArray<RecordWithSessions>;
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
            <th scope="col" className="px-3 py-2 font-medium">出勤 → 退勤</th>
            <th scope="col" className="px-3 py-2 font-medium">勤務時間</th>
            <th scope="col" className="px-3 py-2 font-medium">備考</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => {
            const day = r.workDate.getUTCDate();
            const weekday = WEEKDAYS[r.workDate.getUTCDay()];
            const holiday = resolveHoliday(r.workDate, holidays);
            const incomplete = r.sessions.some((s) => s.clockInAt && !s.clockOutAt);

            return (
              <tr
                key={r.id}
                className={`border-b border-slate-100 last:border-0 ${
                  incomplete ? 'bg-amber-50' : ''
                }`}
              >
                <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">
                  {day}日
                  <span className={holiday ? 'ml-1 text-rose-600' : 'ml-1 text-slate-400'}>
                    ({weekday})
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 align-top text-slate-600">
                  {DAY_TYPE_LABEL[r.dayType]}
                </td>
                <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">
                  {r.sessions.length === 0 ? (
                    '—'
                  ) : (
                    <ul className="space-y-0.5">
                      {r.sessions.map((s) => (
                        <li key={s.id}>
                          {s.clockInAt ? formatJstTime(s.clockInAt) : '—'} →{' '}
                          {s.clockOutAt
                            ? formatJstTime(s.clockOutAt)
                            : s.clockInAt
                              ? '未退勤'
                              : '—'}
                          {s.kind === 'EMERGENCY' ? (
                            <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">
                              緊急
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 align-top tabular-nums">
                  {formatMinutes(r.workMinutes) || '—'}
                </td>
                <td className="px-3 py-2 align-top text-slate-600">{r.remarks ?? ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
