import Link from 'next/link';
import { requireAdmin } from '@/server/auth/session';
import { AppHeader } from '@/components/AppHeader';

const MENU = [
  {
    href: '/admin/employees',
    title: '社員マスタ',
    description: '氏名・所属・承認者・管理者権限・在籍状態を変更します。',
  },
  {
    href: '/admin/organizations',
    title: '拠点・部署マスタ',
    description: '組織変更にあわせて拠点・部署を追加・改名します。',
  },
  {
    href: '/admin/holidays',
    title: '休日設定',
    description: '法定休日・所定休日・祝日を登録します。未登録の日は土日が休日になります。',
  },
];

export default async function AdminPage() {
  const employee = await requireAdmin('/admin');

  return (
    <>
      <AppHeader employee={employee} hasSubordinates current="admin" />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        <h1 className="mb-4 text-lg font-bold text-slate-900">管理</h1>

        <ul className="space-y-2">
          {MENU.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="block rounded-lg border border-slate-200 bg-white px-4 py-3 transition-colors hover:bg-slate-50"
              >
                <span className="block font-medium text-slate-900">{item.title}</span>
                <span className="mt-0.5 block text-sm text-slate-500">
                  {item.description}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
