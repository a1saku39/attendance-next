'use server';

/**
 * ログイン・ログアウトのサーバーアクション
 *
 * 認証の実処理は providers/ に、セッションの発行は session.ts に置いてある。
 * ここは画面から呼ばれる入口で、フォーム値の検証と結果の受け渡しだけを行う。
 */
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authenticate } from './providers/employee-code';
import { createSession, destroySession } from './session';

export type LoginState = { error: string | null };

const schema = z.object({
  code: z.string().trim().min(1, '社員コードを入力してください。'),
  accessCode: z.string().optional(),
  next: z.string().optional(),
});

/** 遷移先はアプリ内のパスに限定する（外部サイトへ飛ばされるのを防ぐ） */
function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
}

export async function login(
  _prev: LoginState,
  formData: FormData
): Promise<LoginState> {
  const parsed = schema.safeParse({
    code: formData.get('code'),
    accessCode: formData.get('accessCode') ?? undefined,
    next: formData.get('next') ?? undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? '入力内容を確認してください。' };
  }

  const result = await authenticate({
    code: parsed.data.code,
    accessCode: parsed.data.accessCode,
  });

  if (!result.ok) {
    switch (result.reason) {
      case 'ACCESS_CODE_MISMATCH':
        return { error: 'アクセスコードが違います。' };
      case 'INACTIVE':
        return { error: 'このアカウントは無効です。管理者にご確認ください。' };
      default:
        return { error: '社員コードが見つかりません。' };
    }
  }

  await createSession(result.employee.id);
  redirect(safeNext(parsed.data.next));
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect('/login');
}
