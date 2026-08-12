import { describe, it, expect } from 'vitest';
import {
  resolveHoliday,
  isHoliday,
  buildHolidayMap,
  type HolidayMap,
} from './holiday';

function jst(y: number, m: number, d: number, hh = 12, mm = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, hh - 9, mm));
}

const empty: HolidayMap = new Map();

describe('resolveHoliday', () => {
  it('平日は null', () => {
    // 2026-08-12 は水曜
    expect(resolveHoliday(jst(2026, 8, 12), empty)).toBeNull();
    expect(isHoliday(jst(2026, 8, 12), empty)).toBe(false);
  });

  it('日曜は法定休日', () => {
    // 2026-08-16 は日曜
    expect(resolveHoliday(jst(2026, 8, 16), empty)).toBe('LEGAL');
  });

  it('土曜は所定休日', () => {
    // 2026-08-15 は土曜
    expect(resolveHoliday(jst(2026, 8, 15), empty)).toBe('COMPANY');
  });

  it('設定された休日は曜日より優先される', () => {
    const map = buildHolidayMap([
      { date: new Date('2026-08-12T00:00:00Z'), type: 'PUBLIC' },
    ]);
    // 水曜だが祝日として登録済み
    expect(resolveHoliday(jst(2026, 8, 12), map)).toBe('PUBLIC');
    expect(isHoliday(jst(2026, 8, 12), map)).toBe(true);
  });

  it('土曜を出勤日にする例外運用も設定で表現できる', () => {
    // 土曜に COMPANY 以外を登録した場合、登録値がそのまま返る
    const map = buildHolidayMap([
      { date: new Date('2026-08-15T00:00:00Z'), type: 'PUBLIC' },
    ]);
    expect(resolveHoliday(jst(2026, 8, 15), map)).toBe('PUBLIC');
  });

  it('JST で日付が変わる時刻でも正しく判定する', () => {
    // 2026-08-14T22:00:00Z は JST では 8/15（土）
    const instant = new Date('2026-08-14T22:00:00Z');
    expect(resolveHoliday(instant, empty)).toBe('COMPANY');

    // 2026-08-15T22:00:00Z は JST では 8/16（日）
    expect(resolveHoliday(new Date('2026-08-15T22:00:00Z'), empty)).toBe('LEGAL');
  });

  it('JST 深夜の休日出勤も休日として判定される', () => {
    // JST 8/16（日）01:00
    expect(isHoliday(jst(2026, 8, 16, 1, 0), empty)).toBe(true);
  });
});

describe('buildHolidayMap', () => {
  it('複数件を日付キーのマップに変換する', () => {
    const map = buildHolidayMap([
      { date: new Date('2026-01-01T00:00:00Z'), type: 'PUBLIC' },
      { date: new Date('2026-12-31T00:00:00Z'), type: 'COMPANY' },
    ]);
    expect(map.get('2026-01-01')).toBe('PUBLIC');
    expect(map.get('2026-12-31')).toBe('COMPANY');
    expect(map.size).toBe(2);
  });

  it('空配列なら空マップ', () => {
    expect(buildHolidayMap([]).size).toBe(0);
  });
});
