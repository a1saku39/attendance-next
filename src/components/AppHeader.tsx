'use client';

import Link from 'next/link';
import { useState } from 'react';
import { logout } from '@/server/auth/actions';
import type { CurrentEmployee } from '@/server/auth/session';

/**
 * 画面共通のヘッダー。
 *
 * 打刻はスマホから片手で行うため、常時出すのは名前とメニューボタンだけにして
 * 画面の上部を打刻ボタンのために空けている。移動先はメニューの中にまとめる。
 *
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
  const [open, setOpen] = useState(false);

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

  const org =
    [employee.office?.name, employee.department?.name].filter(Boolean).join(' / ') ||
    '所属未設定';

  return (
    <header className="relative border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">{employee.name}</p>
          <p className="truncate text-xs text-slate-500">{org}</p>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'メニューを閉じる' : 'メニューを開く'}
          className="shrink-0 rounded-lg border border-slate-300 p-2.5 text-slate-700 transition-colors hover:bg-slate-100"
        >
          <span className="sr-only">メニュー</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            {open ? (
              <>
                <path d="M6 6l12 12" />
                <path d="M18 6L6 18" />
              </>
            ) : (
              <>
                <path d="M4 7h16" />
                <path d="M4 12h16" />
                <path d="M4 17h16" />
              </>
            )}
          </svg>
        </button>
      </div>

      {open ? (
        <>
          {/* 画面のどこを触っても閉じられるようにする */}
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-10 cursor-default bg-slate-900/20"
          />

          <nav className="absolute inset-x-0 z-20 border-b border-slate-200 bg-white shadow-lg">
            <ul className="mx-auto max-w-3xl px-2 py-2">
              {tabs.map((tab) => (
                <li key={tab.key}>
                  <Link
                    href={tab.href}
                    onClick={() => setOpen(false)}
                    aria-current={current === tab.key ? 'page' : undefined}
                    className={`block rounded-lg px-4 py-3 transition-colors hover:bg-slate-100 ${
                      current === tab.key
                        ? 'font-medium text-slate-900'
                        : 'text-slate-600'
                    }`}
                  >
                    {tab.label}
                  </Link>
                </li>
              ))}

              <li className="mt-1 border-t border-slate-100 pt-1">
                <form action={logout}>
                  <button
                    type="submit"
                    className="w-full rounded-lg px-4 py-3 text-left text-slate-600 transition-colors hover:bg-slate-100"
                  >
                    ログアウト
                  </button>
                </form>
              </li>
            </ul>
          </nav>
        </>
      ) : null}
    </header>
  );
}
