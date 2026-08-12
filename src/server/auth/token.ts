/**
 * セッショントークンの署名と検証（純粋関数）
 *
 * Cookie に入れるのは employeeId だけ。改ざんを防ぐため HMAC-SHA256 で署名する。
 * 外部ライブラリに依存しないのは、将来 Auth.js へ移行する際に
 * この層ごと差し替えられるようにしておくため。
 *
 * 形式:  base64url(payload).base64url(署名)
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export type SessionPayload = {
  /** 対象の社員ID */
  sub: string;
  /** 発行時刻（UNIX秒） */
  iat: number;
  /** 失効時刻（UNIX秒） */
  exp: number;
};

function base64url(input: Buffer): string {
  return input.toString('base64url');
}

function sign(data: string, secret: string): string {
  return base64url(createHmac('sha256', secret).update(data).digest());
}

export function createToken(payload: SessionPayload, secret: string): string {
  const body = base64url(Buffer.from(JSON.stringify(payload), 'utf8'));
  return `${body}.${sign(body, secret)}`;
}

/**
 * トークンを検証してペイロードを返す。
 * 署名不一致・形式不正・期限切れはすべて null（理由は区別しない。
 * 攻撃者に情報を与えないため、かつ呼び出し側の扱いは同じであるため）。
 */
export function verifyToken(
  token: string | undefined | null,
  secret: string,
  now: Date = new Date()
): SessionPayload | null {
  if (!token) return null;

  const dot = token.indexOf('.');
  if (dot <= 0) return null;

  const body = token.slice(0, dot);
  const signature = token.slice(dot + 1);

  const expected = sign(body, secret);
  // 長さが違うと timingSafeEqual が例外を投げるため先に弾く
  if (signature.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;

  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (typeof payload?.sub !== 'string' || !payload.sub) return null;
  if (typeof payload?.exp !== 'number') return null;
  if (payload.exp * 1000 <= now.getTime()) return null;

  return payload;
}
