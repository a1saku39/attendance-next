import { describe, it, expect } from 'vitest';
import type { AttendanceRecord } from '@prisma/client';
import { summarize } from './attendance';

function record(partial: Partial<AttendanceRecord>): AttendanceRecord {
  return {
    seq: 1,
    id: 'x',
    employeeId: 'e1',
    workDate: new Date('2026-08-12T00:00:00Z'),
    dayType: 'WORK',
    clockInAt: null,
    clockOutAt: null,
    workMinutes: null,
    remarks: null,
    clockInLocation: null,
    clockOutLocation: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...partial,
  } as AttendanceRecord;
}

describe('summarize', () => {
  it('空配列はすべて0', () => {
    expect(summarize([])).toEqual({
      workDays: 0,
      totalWorkMinutes: 0,
      paidLeaveDays: 0,
      compensatoryLeaveDays: 0,
      incompleteDays: 0,
    });
  });

  it('通常勤務の日数と合計勤務時間を集計する', () => {
    const result = summarize([
      record({ clockInAt: new Date(), clockOutAt: new Date(), workMinutes: 540 }),
      record({ clockInAt: new Date(), clockOutAt: new Date(), workMinutes: 480 }),
    ]);
    expect(result.workDays).toBe(2);
    expect(result.totalWorkMinutes).toBe(1020);
    expect(result.incompleteDays).toBe(0);
  });

  it('退勤打刻がない日を incompleteDays として数える', () => {
    const result = summarize([
      record({ clockInAt: new Date(), clockOutAt: null }),
      record({ clockInAt: new Date(), clockOutAt: new Date(), workMinutes: 540 }),
    ]);
    expect(result.workDays).toBe(2);
    expect(result.incompleteDays).toBe(1);
    expect(result.totalWorkMinutes).toBe(540);
  });

  it('有給・代休は勤務日数に含めない', () => {
    const result = summarize([
      record({ dayType: 'PAID_LEAVE' }),
      record({ dayType: 'PAID_LEAVE' }),
      record({ dayType: 'COMPENSATORY_LEAVE' }),
      record({ clockInAt: new Date(), clockOutAt: new Date(), workMinutes: 540 }),
    ]);
    expect(result.paidLeaveDays).toBe(2);
    expect(result.compensatoryLeaveDays).toBe(1);
    expect(result.workDays).toBe(1);
    expect(result.totalWorkMinutes).toBe(540);
  });

  it('休暇日に打刻が残っていても勤務時間には加算しない', () => {
    const result = summarize([
      record({ dayType: 'PAID_LEAVE', clockInAt: new Date(), workMinutes: 300 }),
    ]);
    expect(result.paidLeaveDays).toBe(1);
    expect(result.workDays).toBe(0);
    expect(result.totalWorkMinutes).toBe(0);
  });

  it('退勤打刻だけある日は勤務日数に数えない', () => {
    const result = summarize([record({ clockOutAt: new Date() })]);
    expect(result.workDays).toBe(0);
    expect(result.incompleteDays).toBe(0);
  });
});
