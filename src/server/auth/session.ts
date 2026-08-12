/**
 * セッション — 「現在の操作者は誰か」を返す唯一の窓口
 *
 * 設計方針どおり、Cookie が保持するのは employeeId のみ。
 * 認証手段（社員コード → 将来のSSO）が変わっても、
 * ドメイン層・API層・画面はこのモジュールだけを見ればよい。
 */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Employee } from '@prisma/client';
import { prisma } from '../db';
import { createToken, verifyToken } from './token';

const COOKIE_NAME = 'attendance_session';

/**
 * セッションの有効期間。
 * スマホからの打刻が主な用途で、打刻のたびに再ログインさせると
 * 現行のGAS版より不便になるため長めに取っている。
 */
const SESSION_DAYS = 30;

export type CurrentEmployee = Employee & {
  office: { id: string; name: string } | null;
  department: { id: string; name: string } | null;
};

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value) {
    throw new Error(
      'SESSION_SECRET が設定されていません。.env.example をコピーして .env を作成してください。'
    );
  }
  return value;
}

/** ログイン成立時に呼ぶ。Cookie を発行する */
export async function createSession(employeeId: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const token = createToken(
    { sub: employeeId, iat: now, exp: now + SESSION_DAYS * 24 * 60 * 60 },
    secret()
  );

  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

/**
 * 現在の操作者を返す。未ログイン・退職済み・トークン不正はすべて null。
 *
 * 在籍状態は毎回DBで確認する。退職者の Cookie が
 * 有効期限まで通り続けるのを防ぐため。
 */
export async function getCurrentEmployee(): Promise<CurrentEmployee | null> {
  const store = await cookies();
  const payload = verifyToken(store.get(COOKIE_NAME)?.value, secret());
  if (!payload) return null;

  const employee = await prisma.employee.findUnique({
    where: { id: payload.sub },
    include: {
      office: { select: { id: true, name: true } },
      department: { select: { id: true, name: true } },
    },
  });

  if (!employee || !employee.isActive) return null;

  return employee;
}

/** 画面用。未ログインならログイン画面へ送る */
export async function requireEmployee(returnTo?: string): Promise<CurrentEmployee> {
  const employee = await getCurrentEmployee();
  if (!employee) {
    redirect(returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : '/login');
  }
  return employee;
}

/** 管理者専用画面用 */
export async function requireAdmin(returnTo?: string): Promise<CurrentEmployee> {
  const employee = await requireEmployee(returnTo);
  if (!employee.isAdmin) {
    redirect('/?error=forbidden');
  }
  return employee;
}
