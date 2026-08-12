import { describe, expect, it } from 'vitest';
import { createToken, verifyToken, type SessionPayload } from './token';

const SECRET = 'test-secret-0123456789abcdef';
const NOW = new Date('2026-08-12T10:00:00Z');

function payload(overrides: Partial<SessionPayload> = {}): SessionPayload {
  const iat = Math.floor(NOW.getTime() / 1000);
  return { sub: 'emp_123', iat, exp: iat + 3600, ...overrides };
}

describe('createToken / verifyToken', () => {
  it('署名したトークンを復元できる', () => {
    const token = createToken(payload(), SECRET);
    const result = verifyToken(token, SECRET, NOW);

    expect(result).not.toBeNull();
    expect(result?.sub).toBe('emp_123');
  });

  it('別の鍵では検証に失敗する', () => {
    const token = createToken(payload(), SECRET);
    expect(verifyToken(token, 'another-secret', NOW)).toBeNull();
  });

  it('ペイロードを差し替えたトークンを拒否する', () => {
    const token = createToken(payload(), SECRET);
    const signature = token.slice(token.indexOf('.') + 1);

    // 別人の社員IDに書き換えて、署名はそのまま流用する
    const forgedBody = Buffer.from(
      JSON.stringify(payload({ sub: 'emp_999' })),
      'utf8'
    ).toString('base64url');

    expect(verifyToken(`${forgedBody}.${signature}`, SECRET, NOW)).toBeNull();
  });

  it('期限切れのトークンを拒否する', () => {
    const iat = Math.floor(NOW.getTime() / 1000);
    const token = createToken(payload({ iat, exp: iat + 60 }), SECRET);

    const later = new Date(NOW.getTime() + 61 * 1000);
    expect(verifyToken(token, SECRET, later)).toBeNull();
  });

  it('期限内なら通す（境界の手前）', () => {
    const iat = Math.floor(NOW.getTime() / 1000);
    const token = createToken(payload({ iat, exp: iat + 60 }), SECRET);

    const justBefore = new Date(NOW.getTime() + 59 * 1000);
    expect(verifyToken(token, SECRET, justBefore)?.sub).toBe('emp_123');
  });

  it('形式が不正なトークンを拒否する', () => {
    expect(verifyToken(undefined, SECRET, NOW)).toBeNull();
    expect(verifyToken('', SECRET, NOW)).toBeNull();
    expect(verifyToken('署名なし', SECRET, NOW)).toBeNull();
    expect(verifyToken('.署名だけ', SECRET, NOW)).toBeNull();
    expect(verifyToken('本文.', SECRET, NOW)).toBeNull();
  });

  it('署名長が異なるトークンでも例外にせず拒否する', () => {
    const token = createToken(payload(), SECRET);
    const body = token.slice(0, token.indexOf('.'));

    expect(() => verifyToken(`${body}.short`, SECRET, NOW)).not.toThrow();
    expect(verifyToken(`${body}.short`, SECRET, NOW)).toBeNull();
  });

  it('社員IDが空のペイロードを拒否する', () => {
    const token = createToken(payload({ sub: '' }), SECRET);
    expect(verifyToken(token, SECRET, NOW)).toBeNull();
  });
});
