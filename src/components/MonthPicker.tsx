import Link from 'next/link';
import { shiftYearMonth } from '@/lib/time';

/** 月送り。リンクなので JS が無くても動く */
export function MonthPicker({
  basePath,
  yearMonth,
  extraQuery,
}: {
  basePath: string;
  yearMonth: string;
  extraQuery?: Record<string, string>;
}) {
  const build = (ym: string) => {
    const params = new URLSearchParams({ ...extraQuery, ym });
    return `${basePath}?${params.toString()}`;
  };

  const [year, month] = yearMonth.split('-');

  return (
    <div className="flex items-center justify-between">
      <Link
        href={build(shiftYearMonth(yearMonth, -1))}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
      >
        ← 前月
      </Link>
      <p className="text-base font-bold text-slate-900">
        {year}年{Number(month)}月
      </p>
      <Link
        href={build(shiftYearMonth(yearMonth, 1))}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
      >
        翌月 →
      </Link>
    </div>
  );
}
