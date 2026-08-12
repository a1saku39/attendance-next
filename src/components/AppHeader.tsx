import Link from 'next/link';
import { logout } from '@/server/auth/actions';
import type { CurrentEmployee } from '@/server/auth/session';

/**
 * 画面共通のヘッダー。
 * 承認メニューは部下がいる人にだけ、管理メニューは管理者にだけ出す。
 * リンクを出す以上そのページは必ず実装されていること（押して404にしない）。
 */
export function AppHeader({
  employee,
  hasSubordinates,
  current,
}: {
  employee: CurrentEmployee;
  hasSubordinates: boolean;
  current: 'clock' | 'monthly' | 'approvals' | 'admin';
}) {
  const tabs = [
    { key: 'clock' as const, href: '/', label: '打刻' },
    { key: 'monthly' as const, href: '/monthly', label: '月次確認' },
    ...(hasSubordinates
      ? [{ key: 'approvals' as const, href: '/approvals', label: '承認' }]
      : []),
    ...(employee.isAdmin
      ? [{ key: 'admin' as const, href: '/admin', label: '管理' }]
      : []),
  ];

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">
            {employee.name}
          </p>
          <p className="truncate text-xs text-slate-500">
            {[employee.office?.name, employee.department?.name]
              .filter(Boolean)
              .join(' / ') || '所属未設定'}
          </p>
        </div>
        <form action={logout}>
          <button
            type="submit"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 transition-colors hover:bg-slate-100"
          >
            ログアウト
          </button>
        </form>
      </div>

      <nav className="mx-auto flex max-w-3xl gap-1 px-2">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={current === tab.key ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${
              current === tab.key
                ? 'border-slate-900 font-medium text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
