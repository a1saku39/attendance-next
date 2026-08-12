import { describe, expect, it } from 'vitest';
import {
  buildAttendanceRecords,
  indexByName,
  normalizeDate,
  normalizeTime,
  resolveApprover,
  toDayType,
  type RawAttendanceRow,
} from './migration';
import { calcWorkMinutes, formatJstTime } from './time';

function row(p: Partial<RawAttendanceRow> & { date: string; code: string }): RawAttendanceRow {
  return {
    clockIn: '',
    clockOut: '',
    dayTypeLabel: '',
    remarks: '',
    lineNo: 1,
    ...p,
  };
}

describe('normalizeDate', () => {
  it('区切り文字と桁数の揺れを吸収する', () => {
    expect(normalizeDate('2026/08/12')).toBe('2026-08-12');
    expect(normalizeDate('2026-08-12')).toBe('2026-08-12');
    expect(normalizeDate('2026/8/2')).toBe('2026-08-02');
  });

  it('日付の後ろに時刻が付いていても日付を取る', () => {
    expect(normalizeDate('2026/08/12 9:00:00')).toBe('2026-08-12');
  });

  it('解釈できない値は null', () => {
    expect(normalizeDate('')).toBeNull();
    expect(normalizeDate('令和8年8月12日')).toBeNull();
    expect(normalizeDate('2026/13/01')).toBeNull();
  });
});

describe('normalizeTime', () => {
  it('時刻の表記揺れを吸収する', () => {
    expect(normalizeTime('9:00')).toBe('09:00');
    expect(normalizeTime('09:00:00')).toBe('09:00');
    expect(normalizeTime('22:30')).toBe('22:30');
  });

  it('日付付きの値から時刻だけ取る', () => {
    expect(normalizeTime('2026/08/12 9:05:00')).toBe('09:05');
  });

  it('解釈できない値は null', () => {
    expect(normalizeTime('')).toBeNull();
    expect(normalizeTime('午前9時')).toBeNull();
    expect(normalizeTime('25:00')).toBeNull();
  });
});

describe('toDayType', () => {
  it('種別の表記から区分を決める', () => {
    expect(toDayType('出勤')).toBe('WORK');
    expect(toDayType('')).toBe('WORK');
    expect(toDayType('有給休暇')).toBe('PAID_LEAVE');
    expect(toDayType('有休')).toBe('PAID_LEAVE');
    expect(toDayType('代休')).toBe('COMPENSATORY_LEAVE');
    expect(toDayType('　代 休　')).toBe('COMPENSATORY_LEAVE');
  });
});

describe('buildAttendanceRecords', () => {
  it('通常の1日を変換する', () => {
    const { records, issues } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', clockIn: '9:00', clockOut: '18:00', remarks: '通常' }),
    ]);

    expect(issues).toHaveLength(0);
    expect(records).toHaveLength(1);
    expect(records[0].date).toBe('2026-08-12');
    expect(formatJstTime(records[0].clockInAt!)).toBe('09:00');
    expect(formatJstTime(records[0].clockOutAt!)).toBe('18:00');
    expect(records[0].remarks).toBe('通常');
  });

  it('日跨ぎ勤務を1件にまとめる（旧版で計算できなかったケース）', () => {
    const { records } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', clockIn: '22:00', clockOut: '', lineNo: 1 }),
      row({ date: '2026/08/13', code: '1001', clockIn: '', clockOut: '6:00', lineNo: 2 }),
    ]);

    expect(records).toHaveLength(1);
    expect(records[0].date).toBe('2026-08-12');
    expect(records[0].mergedFromNextDay).toBe(true);
    // 22:00 → 翌 06:00 で 8時間
    expect(calcWorkMinutes(records[0].clockInAt, records[0].clockOutAt)).toBe(480);
  });

  it('翌日に出勤がある場合は統合しない（別々の勤務日）', () => {
    const { records } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', clockIn: '22:00', clockOut: '', lineNo: 1 }),
      row({ date: '2026/08/13', code: '1001', clockIn: '9:00', clockOut: '18:00', lineNo: 2 }),
    ]);

    expect(records).toHaveLength(2);
    expect(records[0].clockOutAt).toBeNull();
  });

  it('別の社員の退勤を巻き込まない', () => {
    const { records } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', clockIn: '22:00', lineNo: 1 }),
      row({ date: '2026/08/13', code: '1002', clockOut: '6:00', lineNo: 2 }),
    ]);

    expect(records).toHaveLength(2);
    expect(records.find((r) => r.code === '1001')!.clockOutAt).toBeNull();
  });

  it('休暇の行は統合の対象にしない', () => {
    const { records } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', clockIn: '22:00', lineNo: 1 }),
      row({ date: '2026/08/13', code: '1001', dayTypeLabel: '有給休暇', clockOut: '6:00', lineNo: 2 }),
    ]);

    expect(records).toHaveLength(2);
    const leave = records.find((r) => r.date === '2026-08-13')!;
    expect(leave.dayType).toBe('PAID_LEAVE');
    expect(leave.clockOutAt).toBeNull();
  });

  it('休暇の行は勤務時刻を持たせない', () => {
    const { records } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', dayTypeLabel: '代休', clockIn: '9:00', clockOut: '18:00' }),
    ]);

    expect(records[0].dayType).toBe('COMPENSATORY_LEAVE');
    expect(records[0].clockInAt).toBeNull();
    expect(records[0].clockOutAt).toBeNull();
  });

  it('同じ社員・同じ日の重複行は統合し、警告を残す', () => {
    const { records, issues } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', clockIn: '9:00', lineNo: 1 }),
      row({ date: '2026/08/12', code: '1001', clockOut: '18:00', lineNo: 2 }),
    ]);

    expect(records).toHaveLength(1);
    expect(formatJstTime(records[0].clockInAt!)).toBe('09:00');
    expect(formatJstTime(records[0].clockOutAt!)).toBe('18:00');
    expect(issues.some((i) => i.message.includes('複数'))).toBe(true);
  });

  it('社員コードや日付が壊れている行は取り込まず記録に残す', () => {
    const { records, issues } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '', lineNo: 1 }),
      row({ date: 'よくわからない', code: '1001', lineNo: 2 }),
    ]);

    expect(records).toHaveLength(0);
    expect(issues).toHaveLength(2);
    expect(issues[0].lineNo).toBe(1);
    expect(issues[1].message).toContain('日付');
  });

  it('時刻が壊れている行は警告を出しつつ、日付の記録自体は残す', () => {
    const { records, issues } = buildAttendanceRecords([
      row({ date: '2026/08/12', code: '1001', clockIn: '午前9時', lineNo: 3 }),
    ]);

    expect(records).toHaveLength(1);
    expect(records[0].clockInAt).toBeNull();
    expect(issues[0].message).toContain('出勤時刻');
  });
});

describe('resolveApprover', () => {
  const index = indexByName([
    { id: 'a', name: '山田 太郎' },
    { id: 'b', name: '佐藤 花子' },
    { id: 'c', name: '佐藤 花子' },
  ]);

  it('氏名から社員を引く（空白の有無を無視する）', () => {
    expect(resolveApprover('山田太郎', index)).toEqual({ id: 'a', issue: null });
    expect(resolveApprover('山田 太郎', index)).toEqual({ id: 'a', issue: null });
  });

  it('同姓同名は決め打ちせず、手動対応を促す', () => {
    const r = resolveApprover('佐藤 花子', index);
    expect(r.id).toBeNull();
    expect(r.issue).toContain('2 名');
  });

  it('一致しない氏名は問題として報告する', () => {
    const r = resolveApprover('存在 しない', index);
    expect(r.id).toBeNull();
    expect(r.issue).toContain('見つかりません');
  });

  it('空欄は承認者なしとして扱い、問題にはしない', () => {
    expect(resolveApprover('', index)).toEqual({ id: null, issue: null });
  });
});
