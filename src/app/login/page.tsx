import { redirect } from 'next/navigation';
import { getCurrentEmployee } from '@/server/auth/session';
import { isAccessCodeRequired } from '@/server/auth/providers/employee-code';
import { LoginForm } from './LoginForm';

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  // ログイン済みならログイン画面を見せる意味がない
  if (await getCurrentEmployee()) {
    redirect('/');
  }

  const params = await searchParams;
  const next = typeof params.next === 'string' ? params.next : undefined;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-slate-900">勤怠管理</h1>
          <p className="mt-1 text-sm text-slate-500">社員コードでログインしてください</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <LoginForm next={next} accessCodeRequired={isAccessCodeRequired()} />
        </div>
      </div>
    </main>
  );
}
