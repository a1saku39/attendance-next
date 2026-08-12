import Link from 'next/link';
import { requireAdmin } from '@/server/auth/session';
import { listHolidays } from '@/server/services/holiday';
import { formatJstDate } from '@/lib/time';
import { AppHeader } from '@/components/AppHeader';
import { AddHolidayForm, DeleteHolidayForm } from './HolidayForms';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const TYPE_LABEL: Record<string, string> = {
  LEGAL: '法定休日',
  COMPANY: '所定休日',
  PUBLIC: '祝日',
};

export default async function HolidaysPage({ searchParams }: PageProps<'/admin/holidays'>) {
  const employee = await requireAdmin('/admin/holidays');
  const params = await searchParams;

  const now = new Date();
  const raw = typeof params.year === 'string' ? Number(params.year) : NaN;
  const year = Number.isInteger(raw) && raw >= 2000 && raw <= 2100
    ? raw
    : Number(formatJstDate(now).slice(0, 4));

  const holidays = await listHolidays(year);

  return (
    <>
      <AppHeader employee={employee} hasSubordinates current="admin" />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-6">
        <Link href="/admin" className="text-sm text-slate-500 underline underline-offset-2">
          ← 管理に戻る
        </Link>

        <h1 className="text-lg font-bold text-slate-900">休日設定</h1>

        <AddHolidayForm defaultDate={formatJstDate(now)} />

        <div className="flex items-center justify-between">
          <Link
            href={`/admin/holidays?year=${year - 1}`}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
          >
            ← {year - 1}年
          </Link>
          <p className="text-base font-bold text-slate-900">{year}年（{holidays.length}件）</p>
          <Link
            href={`/admin/holidays?year=${year + 1}`}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
          >
            {year + 1}年 →
          </Link>
        </div>

        {holidays.length === 0 ? (
          <p className="rounded-lg bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-200">
            {year}年の休日はまだ登録されていません。
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg bg-white ring-1 ring-slate-200">
            {holidays.map((h) => {
              const iso = h.date.toISOString().slice(0, 10);
              const weekday = WEEKDAYS[h.date.getUTCDay()];
              return (
                <li key={h.id} className="flex items-center justify-between px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-sm tabular-nums text-slate-900">
                      {iso.replace(/-/g, '/')}（{weekday}）
                    </span>
                    <span className="block text-xs text-slate-500">
                      {TYPE_LABEL[h.type]}
                      {h.name ? ` / ${h.name}` : ''}
                    </span>
                  </span>
                  <DeleteHolidayForm date={iso} />
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
