import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireEmployee } from '@/server/auth/session';
import { findById } from '@/server/services/employee';
import { getMonthlyRecords, summarize } from '@/server/services/attendance';
import { getHolidayMapForMonth } from '@/server/services/holiday';
import { getStatus } from '@/server/services/approval';
import { toYearMonth } from '@/lib/time';
import { AppHeader } from '@/components/AppHeader';
import { MonthPicker } from '@/components/MonthPicker';
import { AttendanceTable, SummaryCards } from '@/components/AttendanceTable';
import { ApproveButton, RevokeButton } from '../ApprovalButtons';

const YEAR_MONTH = /^\d{4}-\d{2}$/;

export default async function ApprovalDetailPage({
  params,
  searchParams,
}: PageProps<'/approvals/[employeeId]'>) {
  const viewer = await requireEmployee('/approvals');
  const { employeeId } = await params;
  const query = await searchParams;

  const raw = typeof query.ym === 'string' ? query.ym : '';
  const yearMonth = YEAR_MONTH.test(raw) ? raw : toYearMonth(new Date());

  const target = await findById(employeeId);
  if (!target) notFound();

  // 承認者本人か管理者以外には他人の勤怠を見せない
  const canView = target.approverId === viewer.id || viewer.isAdmin;
  if (!canView) notFound();

  const [records, holidays, status] = await Promise.all([
    getMonthlyRecords(target.id, yearMonth),
    getHolidayMapForMonth(yearMonth),
    getStatus(target.id, yearMonth),
  ]);

  const summary = summarize(records);

  return (
    <>
      <AppHeader employee={viewer} hasSubordinates current="approvals" />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6">
        <Link href={`/approvals?ym=${yearMonth}`} className="text-sm text-slate-500 underline underline-offset-2">
          ← 一覧に戻る
        </Link>

        <div>
          <h1 className="text-lg font-bold text-slate-900">{target.name}</h1>
          <p className="text-xs text-slate-500">
            {target.code}
            {target.department ? ` / ${target.department.name}` : ''}
            {target.office ? ` / ${target.office.name}` : ''}
          </p>
        </div>

        <MonthPicker
          basePath={`/approvals/${target.id}`}
          yearMonth={yearMonth}
        />

        <SummaryCards summary={summary} />

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">承認</h2>

          <dl className="mt-2 space-y-1 text-sm text-slate-600">
            <div className="flex gap-2">
              <dt>担当者印:</dt>
              <dd>{status.selfConfirmedByName ?? '未確認'}</dd>
            </div>
            <div className="flex gap-2">
              <dt>承認者印:</dt>
              <dd>{status.approvedByName ?? '未承認'}</dd>
            </div>
          </dl>

          {summary.incompleteDays > 0 ? (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              未退勤の日が {summary.incompleteDays} 日あります。内容をご確認ください。
            </p>
          ) : null}

          <div className="mt-4">
            {status.state === 'UNCONFIRMED' ? (
              <p className="text-sm text-slate-500">
                本人確認がまだです。承認は本人が担当者印を押したあとに行えます。
              </p>
            ) : status.state === 'SELF_CONFIRMED' ? (
              <ApproveButton targetEmployeeId={target.id} yearMonth={yearMonth} />
            ) : (
              <RevokeButton targetEmployeeId={target.id} yearMonth={yearMonth} />
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-base font-bold text-slate-900">打刻一覧</h2>
          <AttendanceTable records={records} holidays={holidays} />
        </section>
      </main>
    </>
  );
}
