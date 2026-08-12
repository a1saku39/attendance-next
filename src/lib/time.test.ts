import { describe, it, expect } from 'vitest';
import {
  toJstDateOnly,
  formatJstDate,
  formatJstTime,
  toYearMonth,
  jstDayOfWeek,
  yearMonthRange,
  calcWorkMinutes,
  formatMinutes,
  parseJstLocalDateTime,
  parseJstDate,
  shiftYearMonth,
} from './time';

/** JST の壁時計を指定して UTC の Date を作るテスト用ヘルパ */
function jst(
  y: number,
  m: number,
  d: number,
  hh = 0,
  mm = 0
): Date {
  return new Date(Date.UTC(y, m - 1, d, hh - 9, mm));
}

describe('JST の日付切り出し', () => {
  it('日中の時刻はそのまま同じ日になる', () => {
    expect(formatJstDate(jst(2026, 8, 12, 9, 0))).toBe('2026-08-12');
  });

  it('UTC では前日でも JST では翌日になる時刻を正しく扱う', () => {
    // 2026-08-12T22:00:00Z は JST では 8/13 07:00
    const instant = new Date('2026-08-12T22:00:00Z');
    expect(formatJstDate(instant)).toBe('2026-08-13');
    expect(formatJstTime(instant)).toBe('07:00');
  });

  it('JST 深夜0時ちょうどはその日になる', () => {
    expect(formatJstDate(jst(2026, 8, 13, 0, 0))).toBe('2026-08-13');
    expect(formatJstTime(jst(2026, 8, 13, 0, 0))).toBe('00:00');
  });

  it('JST 23:59 は同じ日のまま', () => {
    expect(formatJstDate(jst(2026, 8, 13, 23, 59))).toBe('2026-08-13');
  });

  it('toJstDateOnly は UTC 00:00 に正規化された日付を返す', () => {
    const d = toJstDateOnly(jst(2026, 8, 13, 23, 59));
    expect(d.toISOString()).toBe('2026-08-13T00:00:00.000Z');
  });

  it('年末年始をまたいでも正しい', () => {
    // 2025-12-31T16:00:00Z は JST では 2026-01-01 01:00
    expect(formatJstDate(new Date('2025-12-31T16:00:00Z'))).toBe('2026-01-01');
    expect(toYearMonth(new Date('2025-12-31T16:00:00Z'))).toBe('2026-01');
  });

  it('曜日を JST 基準で返す', () => {
    // 2026-08-12 は水曜
    expect(jstDayOfWeek(jst(2026, 8, 12, 12, 0))).toBe(3);
    // UTC では火曜だが JST では水曜
    expect(jstDayOfWeek(new Date('2026-08-11T22:00:00Z'))).toBe(3);
  });
});

describe('yearMonthRange', () => {
  it('月初と翌月初を返す', () => {
    const { start, end } = yearMonthRange('2026-08');
    expect(start.toISOString()).toBe('2026-08-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-09-01T00:00:00.000Z');
  });

  it('12月は翌年1月を返す', () => {
    const { end } = yearMonthRange('2026-12');
    expect(end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('不正な形式は例外', () => {
    expect(() => yearMonthRange('2026/08')).toThrow();
    expect(() => yearMonthRange('2026-13')).toThrow();
  });
});

describe('calcWorkMinutes', () => {
  it('通常の勤務時間を分で返す', () => {
    // 09:00 → 18:00 = 9時間
    expect(calcWorkMinutes(jst(2026, 8, 12, 9, 0), jst(2026, 8, 12, 18, 0))).toBe(540);
  });

  it('分単位も正しく扱う', () => {
    expect(calcWorkMinutes(jst(2026, 8, 12, 9, 15), jst(2026, 8, 12, 17, 45))).toBe(510);
  });

  it('日跨ぎ勤務: 22:00 出勤 → 翌 06:00 退勤 = 8時間', () => {
    expect(calcWorkMinutes(jst(2026, 8, 12, 22, 0), jst(2026, 8, 13, 6, 0))).toBe(480);
  });

  it('日跨ぎ勤務: 退勤時刻だけ記録され日付が同日でも翌日とみなす', () => {
    // 旧GAS版で問題になったケース: 出勤 23:00、退勤 07:00 が同じ日付行にある
    expect(calcWorkMinutes(jst(2026, 8, 12, 23, 0), jst(2026, 8, 12, 7, 0))).toBe(480);
  });

  it('深夜0時ちょうどをまたぐ場合', () => {
    expect(calcWorkMinutes(jst(2026, 8, 12, 20, 0), jst(2026, 8, 13, 0, 0))).toBe(240);
  });

  it('打刻が片方だけなら null', () => {
    expect(calcWorkMinutes(jst(2026, 8, 12, 9, 0), null)).toBeNull();
    expect(calcWorkMinutes(null, jst(2026, 8, 12, 18, 0))).toBeNull();
    expect(calcWorkMinutes(null, null)).toBeNull();
  });

  it('同時刻の打刻は 24 時間扱いになるため異常値として null', () => {
    const t = jst(2026, 8, 12, 9, 0);
    expect(calcWorkMinutes(t, t)).toBeNull();
  });

  it('20時間を超える異常な打刻は null（集計を壊さない）', () => {
    expect(calcWorkMinutes(jst(2026, 8, 12, 1, 0), jst(2026, 8, 12, 23, 0))).toBeNull();
  });

  it('20時間ちょうどは有効', () => {
    expect(calcWorkMinutes(jst(2026, 8, 12, 2, 0), jst(2026, 8, 12, 22, 0))).toBe(1200);
  });
});

describe('formatMinutes', () => {
  it('時:分 に整形する', () => {
    expect(formatMinutes(540)).toBe('9:00');
    expect(formatMinutes(510)).toBe('8:30');
    expect(formatMinutes(65)).toBe('1:05');
    expect(formatMinutes(0)).toBe('0:00');
  });

  it('null は空文字', () => {
    expect(formatMinutes(null)).toBe('');
    expect(formatMinutes(undefined)).toBe('');
  });
});

describe('parseJstLocalDateTime', () => {
  it('入力欄の値を JST の壁時計として解釈する', () => {
    // JST 9:00 は UTC 0:00
    expect(parseJstLocalDateTime('2026-08-12T09:00')?.toISOString()).toBe(
      '2026-08-12T00:00:00.000Z'
    );
  });

  it('JST の午前0時台は前日の UTC になる', () => {
    expect(parseJstLocalDateTime('2026-08-12T00:30')?.toISOString()).toBe(
      '2026-08-11T15:30:00.000Z'
    );
  });

  it('解釈した値を toJstDateOnly に通すと入力どおりの日付になる', () => {
    // 深夜勤務の打刻を手入力したケース。日付がずれないことを確認する
    const at = parseJstLocalDateTime('2026-08-12T01:00');
    expect(formatJstDate(at!)).toBe('2026-08-12');
    expect(toJstDateOnly(at!).toISOString()).toBe('2026-08-12T00:00:00.000Z');
  });

  it('秒まで付いた値も先頭の分までで解釈する', () => {
    expect(parseJstLocalDateTime('2026-08-12T09:00:45')?.toISOString()).toBe(
      '2026-08-12T00:00:00.000Z'
    );
  });

  it('空・不正な形式は undefined', () => {
    expect(parseJstLocalDateTime(undefined)).toBeUndefined();
    expect(parseJstLocalDateTime('')).toBeUndefined();
    expect(parseJstLocalDateTime('2026-08-12')).toBeUndefined();
    expect(parseJstLocalDateTime('きょう')).toBeUndefined();
  });

  it('範囲外の月日時分は undefined', () => {
    expect(parseJstLocalDateTime('2026-13-01T09:00')).toBeUndefined();
    expect(parseJstLocalDateTime('2026-08-32T09:00')).toBeUndefined();
    expect(parseJstLocalDateTime('2026-08-12T24:00')).toBeUndefined();
    expect(parseJstLocalDateTime('2026-08-12T09:60')).toBeUndefined();
  });
});

describe('parseJstDate', () => {
  it('日付だけの入力を JST 正午として解釈する', () => {
    // JST 12:00 は UTC 3:00
    expect(parseJstDate('2026-08-12')?.toISOString()).toBe('2026-08-12T03:00:00.000Z');
  });

  it('正午基準なので日付の切り出しがずれない', () => {
    const d = parseJstDate('2026-08-12');
    expect(toJstDateOnly(d!).toISOString()).toBe('2026-08-12T00:00:00.000Z');
  });

  it('空・不正は undefined', () => {
    expect(parseJstDate(undefined)).toBeUndefined();
    expect(parseJstDate('2026-08')).toBeUndefined();
  });
});

describe('shiftYearMonth', () => {
  it('前後の月にずらす', () => {
    expect(shiftYearMonth('2026-08', -1)).toBe('2026-07');
    expect(shiftYearMonth('2026-08', 1)).toBe('2026-09');
  });

  it('年をまたぐ', () => {
    expect(shiftYearMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftYearMonth('2026-12', 1)).toBe('2027-01');
  });

  it('複数月ずらせる', () => {
    expect(shiftYearMonth('2026-08', -12)).toBe('2025-08');
  });

  it('不正な形式は例外', () => {
    expect(() => shiftYearMonth('2026/08', 1)).toThrow();
  });
});
