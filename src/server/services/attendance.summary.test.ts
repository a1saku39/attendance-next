import { describe, it, expect } from 'vitest';
import type { AttendanceSession, SessionKind } from '@prisma/client';
import { openSessionOf, summarize, type RecordWithSessions } from './attendance';

let seq = 0;

function session(partial: Partial<AttendanceSession> = {}): AttendanceSession {
  seq += 1;
  return {
    id: `s${seq}`,
    attendanceRecordId: 'r1',
    kind: 'REGULAR' as SessionKind,
    clockInAt: null,
    clockOutAt: null,
    workMinutes: null,
    clockInLocation: null,
    clockOutLocation: null,
    note: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...partial,
  } as AttendanceSession;
}

/** 出勤〜退勤が揃った1回分の勤務 */
function worked(minutes: number, kind: SessionKind = 'REGULAR'): AttendanceSession {
  return session({
    kind,
    clockInAt: new Date('2026-08-12T00:00:00Z'),
    clockOutAt: new Date('2026-08-12T09:00:00Z'),
    workMinutes: minutes,
  });
}

/** 出勤したまま退勤していない勤務 */
function stillWorking(): AttendanceSession {
  return session({ clockInAt: new Date('2026-08-12T00:00:00Z') });
}

function record(partial: Partial<RecordWithSessions> = {}): RecordWithSessions {
  const sessions = partial.sessions ?? [];
  const workMinutes = sessions.reduce<number | null>(
    (sum, s) => (s.workMinutes == null ? sum : (sum ?? 0) + s.workMinutes),
    null
  );

  return {
    seq: 1,
    id: 'r1',
    employeeId: 'e1',
    workDate: new Date('2026-08-12T00:00:00Z'),
    dayType: 'WORK',
    workMinutes,
    remarks: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...partial,
    sessions,
  } as RecordWithSessions;
}

const EMPTY = {
  workDays: 0,
  totalWorkMinutes: 0,
  paidLeaveDays: 0,
  compensatoryLeaveDays: 0,
  incompleteDays: 0,
  emergencyCount: 0,
  emergencyMinutes: 0,
};

describe('summarize', () => {
  it('空配列はすべて0', () => {
    expect(summarize([])).toEqual(EMPTY);
  });

  it('通常勤務の日数と合計勤務時間を集計する', () => {
    const result = summarize([
      record({ sessions: [worked(540)] }),
      record({ sessions: [worked(480)] }),
    ]);

    expect(result.workDays).toBe(2);
    expect(result.totalWorkMinutes).toBe(1020);
  });

  it('同じ日に複数回勤務した場合、1日として数え時間は合算する', () => {
    // 通常勤務のあと緊急で呼び出されたケース
    const result = summarize([
      record({ sessions: [worked(540), worked(120, 'EMERGENCY')] }),
    ]);

    expect(result.workDays).toBe(1);
    expect(result.totalWorkMinutes).toBe(660);
  });

  it('緊急出動を内訳として別に数える（合計にも含める）', () => {
    const result = summarize([
      record({ sessions: [worked(540), worked(120, 'EMERGENCY')] }),
      record({ sessions: [worked(90, 'EMERGENCY')] }),
    ]);

    expect(result.totalWorkMinutes).toBe(750);
    expect(result.emergencyCount).toBe(2);
    expect(result.emergencyMinutes).toBe(210);
  });

  it('有給・代休は日数だけ数え、勤務時間には入れない', () => {
    const result = summarize([
      record({ dayType: 'PAID_LEAVE' }),
      record({ dayType: 'COMPENSATORY_LEAVE' }),
      record({ sessions: [worked(540)] }),
    ]);

    expect(result.paidLeaveDays).toBe(1);
    expect(result.compensatoryLeaveDays).toBe(1);
    expect(result.workDays).toBe(1);
    expect(result.totalWorkMinutes).toBe(540);
  });

  it('未退勤の日を数える（承認前に潰すべき件数）', () => {
    const result = summarize([
      record({ sessions: [stillWorking()] }),
      record({ sessions: [worked(540)] }),
    ]);

    expect(result.incompleteDays).toBe(1);
    expect(result.workDays).toBe(2);
  });

  it('複数回勤務のうち1回でも未退勤なら、その日を未退勤として数える', () => {
    const result = summarize([record({ sessions: [worked(540), stillWorking()] })]);

    expect(result.incompleteDays).toBe(1);
    expect(result.totalWorkMinutes).toBe(540);
  });

  it('退勤だけが記録された日は出勤日として数えない', () => {
    const result = summarize([
      record({ sessions: [session({ clockOutAt: new Date('2026-08-12T09:00:00Z') })] }),
    ]);

    expect(result.workDays).toBe(0);
    expect(result.incompleteDays).toBe(0);
  });
});

describe('openSessionOf', () => {
  it('退勤していない勤務を返す', () => {
    const open = stillWorking();
    expect(openSessionOf(record({ sessions: [worked(540), open] }))?.id).toBe(open.id);
  });

  it('すべて退勤済みなら null', () => {
    expect(openSessionOf(record({ sessions: [worked(540)] }))).toBeNull();
  });

  it('記録が無い場合も null', () => {
    expect(openSessionOf(null)).toBeNull();
  });
});
