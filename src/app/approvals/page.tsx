import Link from 'next/link';
import { requireEmployee } from '@/server/auth/session';
import { listSubordinates } from '@/server/services/employee';
import { getStatusesForEmployees, type ApprovalState } from '@/server/services/approval';
import { toYearMonth } from '@/lib/time';
import { AppHeader } from '@/components/AppHeader';
import { MonthPicker } from '@/components/MonthPicker';

const YEAR_MONTH = /^\d{4}-\d{2}$/;

const STATE_LABEL: Record<ApprovalState, { text: string; className: string }> = {
  UNCONFIRMED: { text: '未確認', className: 'bg-slate-100 text-slate-700' },
  SELF_CONFIRMED: { text: '本人確認済み', className: 'bg-sky-100 text-sky-800' },
  APPROVED: { text: '承認済み', className: 'bg-emerald-100 text-emerald-800' },
};

export default async function ApprovalsPage({ searchParams }: PageProps<'/approvals'>) {
  const employee = await requireEmployee('/approvals');
  const params = await searchParams;

  const raw = typeof params.ym === 'string' ? params.ym : '';
  const yearMonth = YEAR_MONTH.test(raw) ? raw : toYearMonth(new Date());

  const subordinates = await listSubordinates(employee.id);
  const states = await getStatusesForEmployees(
    subordinates.map((s) => s.id),
    yearMonth
  );

  const waiting = subordinates.filter(
    (s) => states.get(s.id) === 'SELF_CONFIRMED'
  ).length;

  return (
    <>
      <AppHeader
        employee={employee}
        hasSubordinates={subordinates.length > 0}
        current="approvals"
      />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6">
        <MonthPicker basePath="/approvals" yearMonth={yearMonth} />

        <p className="text-sm text-slate-600">
          担当 {subordinates.length} 名のうち、
          <span className="font-medium text-slate-900">承認待ち {waiting} 名</span>
        </p>

        {subordinates.length === 0 ? (
          <p className="rounded-lg bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-200">
            承認を担当する社員がいません。
          </p>
        ) : (
          <ul className="space-y-2">
            {subordinates.map((s) => {
              const state = states.get(s.id) ?? 'UNCONFIRMED';
              const badge = STATE_LABEL[state];
              return (
                <li key={s.id}>
                  <Link
                    href={`/approvals/${s.id}?ym=${yearMonth}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3 transition-colors hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-900">
                        {s.name}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {s.code}
                        {s.department ? ` / ${s.department.name}` : ''}
                      </span>
                    </span>
                    <span
                      className={`ml-3 shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                    >
                      {badge.text}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
