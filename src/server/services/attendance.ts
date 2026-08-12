/**
 * 打刻サービス
 *
 * 旧GAS版 Code.gs:491 updateOrAppendRow に相当する処理を、
 * スプレッドシートの行走査ではなく DB の一意制約 (employeeId, workDate) で担保する。
 *
 * 【旧版からの意図的な挙動変更】
 * 旧版は退勤打刻を「打刻時刻の日付」の行に書いていたため、
 * 22:00 出勤 → 翌 06:00 退勤 のような日跨ぎ勤務では
 * 出勤と退勤が別々の行に分かれ、勤務時間が計算できなかった。
 * （同一行に両方ある場合だけ数式 IF(退勤<出勤,1,0) で 24h 加算していた）
 *
 * 新実装では退勤時に「未退勤の記録」を当日 → 前日の順に探して閉じるため、
 * 日跨ぎ勤務が正しく1件の記録にまとまる。
 */
import { Prisma, type AttendanceRecord, type DayType } from '@prisma/client';
import { prisma } from '../db';
import { calcWorkMinutes, toJstDateOnly, yearMonthRange } from '@/lib/time';

/** 打刻時に記録する位置情報 */
export type GeoLocation = {
  lat: number;
  lng: number;
  accuracy?: number;
};

export type ClockInput = {
  employeeId: string;
  /** 打刻時刻。未指定なら現在時刻 */
  at?: Date;
  remarks?: string | null;
  location?: GeoLocation | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function previousDay(date: Date): Date {
  return new Date(date.getTime() - DAY_MS);
}

function toJson(location: GeoLocation | null | undefined) {
  return location ? (location as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
}

/**
 * 出勤打刻。
 * 同じ日に既に出勤記録がある場合は上書きせず、既存の記録をそのまま返す。
 * （二重打刻で最初の出勤時刻が失われるのを防ぐ。旧版も同様の配慮をしていた）
 */
export async function clockIn(input: ClockInput): Promise<AttendanceRecord> {
  const at = input.at ?? new Date();
  const workDate = toJstDateOnly(at);

  const existing = await prisma.attendanceRecord.findUnique({
    where: { employeeId_workDate: { employeeId: input.employeeId, workDate } },
  });

  if (existing?.clockInAt) {
    // 既に出勤済み。備考だけは追記を許す
    if (input.remarks != null && input.remarks !== existing.remarks) {
      return prisma.attendanceRecord.update({
        where: { id: existing.id },
        data: { remarks: input.remarks },
      });
    }
    return existing;
  }

  return prisma.attendanceRecord.upsert({
    where: { employeeId_workDate: { employeeId: input.employeeId, workDate } },
    create: {
      employeeId: input.employeeId,
      workDate,
      dayType: 'WORK',
      clockInAt: at,
      clockInLocation: toJson(input.location),
      remarks: input.remarks ?? null,
    },
    update: {
      clockInAt: at,
      clockInLocation: toJson(input.location),
      ...(input.remarks != null ? { remarks: input.remarks } : {}),
      deletedAt: null,
    },
  });
}

/**
 * 退勤打刻。
 * 未退勤の記録を「当日 → 前日」の順に探して閉じる（日跨ぎ勤務対応）。
 * どちらにも未退勤の記録がなければ、当日の記録として退勤時刻のみを残す。
 */
export async function clockOut(input: ClockInput): Promise<AttendanceRecord> {
  const at = input.at ?? new Date();
  const today = toJstDateOnly(at);

  const target = await findOpenRecord(input.employeeId, today);

  if (target) {
    return prisma.attendanceRecord.update({
      where: { id: target.id },
      data: {
        clockOutAt: at,
        clockOutLocation: toJson(input.location),
        workMinutes: calcWorkMinutes(target.clockInAt, at),
        ...(input.remarks != null ? { remarks: input.remarks } : {}),
      },
    });
  }

  // 出勤打刻がないまま退勤だけ押されたケース。記録は残し、後から修正できるようにする
  return prisma.attendanceRecord.upsert({
    where: { employeeId_workDate: { employeeId: input.employeeId, workDate: today } },
    create: {
      employeeId: input.employeeId,
      workDate: today,
      dayType: 'WORK',
      clockOutAt: at,
      clockOutLocation: toJson(input.location),
      remarks: input.remarks ?? null,
    },
    update: {
      clockOutAt: at,
      clockOutLocation: toJson(input.location),
      ...(input.remarks != null ? { remarks: input.remarks } : {}),
      deletedAt: null,
    },
  });
}

/**
 * 未退勤（出勤済みかつ退勤未記録）の記録を探す。
 * 当日を優先し、なければ前日を見る。
 */
async function findOpenRecord(
  employeeId: string,
  today: Date
): Promise<AttendanceRecord | null> {
  const candidates = await prisma.attendanceRecord.findMany({
    where: {
      employeeId,
      workDate: { in: [today, previousDay(today)] },
      clockInAt: { not: null },
      clockOutAt: null,
      deletedAt: null,
    },
    orderBy: { workDate: 'desc' },
  });

  return candidates[0] ?? null;
}

/**
 * 休暇（有給・代休）を登録する。
 * 旧版の「休暇」ボタン → 有給休暇 / 代休 モーダルに相当。
 */
export async function recordLeave(params: {
  employeeId: string;
  date: Date;
  dayType: Extract<DayType, 'PAID_LEAVE' | 'COMPENSATORY_LEAVE'>;
  remarks?: string | null;
}): Promise<AttendanceRecord> {
  const workDate = toJstDateOnly(params.date);

  return prisma.attendanceRecord.upsert({
    where: { employeeId_workDate: { employeeId: params.employeeId, workDate } },
    create: {
      employeeId: params.employeeId,
      workDate,
      dayType: params.dayType,
      remarks: params.remarks ?? null,
    },
    update: {
      dayType: params.dayType,
      // 休暇に切り替えるので勤務時刻は消す
      clockInAt: null,
      clockOutAt: null,
      workMinutes: null,
      ...(params.remarks != null ? { remarks: params.remarks } : {}),
      deletedAt: null,
    },
  });
}

/** 指定日の打刻状況（打刻画面の表示用） */
export async function getRecordForDate(
  employeeId: string,
  date: Date
): Promise<AttendanceRecord | null> {
  return prisma.attendanceRecord.findFirst({
    where: {
      employeeId,
      workDate: toJstDateOnly(date),
      deletedAt: null,
    },
  });
}

/** 指定社員の月次打刻一覧（日付昇順） */
export async function getMonthlyRecords(
  employeeId: string,
  yearMonth: string
): Promise<AttendanceRecord[]> {
  const { start, end } = yearMonthRange(yearMonth);

  return prisma.attendanceRecord.findMany({
    where: {
      employeeId,
      workDate: { gte: start, lt: end },
      deletedAt: null,
    },
    orderBy: { workDate: 'asc' },
  });
}

/** 月次の集計値。承認画面のサマリ表示に使う */
export type MonthlySummary = {
  workDays: number;
  totalWorkMinutes: number;
  paidLeaveDays: number;
  compensatoryLeaveDays: number;
  /** 出勤打刻はあるが退勤打刻がない日数。承認前に潰すべき件数 */
  incompleteDays: number;
};

export function summarize(records: ReadonlyArray<AttendanceRecord>): MonthlySummary {
  const summary: MonthlySummary = {
    workDays: 0,
    totalWorkMinutes: 0,
    paidLeaveDays: 0,
    compensatoryLeaveDays: 0,
    incompleteDays: 0,
  };

  for (const r of records) {
    if (r.dayType === 'PAID_LEAVE') {
      summary.paidLeaveDays += 1;
      continue;
    }
    if (r.dayType === 'COMPENSATORY_LEAVE') {
      summary.compensatoryLeaveDays += 1;
      continue;
    }

    if (r.clockInAt) summary.workDays += 1;
    if (r.workMinutes) summary.totalWorkMinutes += r.workMinutes;
    if (r.clockInAt && !r.clockOutAt) summary.incompleteDays += 1;
  }

  return summary;
}

/**
 * 打刻の手動修正（管理者・本人による訂正）。
 * 旧GAS版 Code.gs:337 updateDailyAttendance に相当。
 */
export async function updateRecord(params: {
  employeeId: string;
  date: Date;
  clockInAt?: Date | null;
  clockOutAt?: Date | null;
  dayType?: DayType;
  remarks?: string | null;
}): Promise<AttendanceRecord> {
  const workDate = toJstDateOnly(params.date);

  const clockInAt = params.clockInAt ?? null;
  const clockOutAt = params.clockOutAt ?? null;

  return prisma.attendanceRecord.upsert({
    where: { employeeId_workDate: { employeeId: params.employeeId, workDate } },
    create: {
      employeeId: params.employeeId,
      workDate,
      dayType: params.dayType ?? 'WORK',
      clockInAt,
      clockOutAt,
      workMinutes: calcWorkMinutes(clockInAt, clockOutAt),
      remarks: params.remarks ?? null,
    },
    update: {
      ...(params.dayType ? { dayType: params.dayType } : {}),
      clockInAt,
      clockOutAt,
      workMinutes: calcWorkMinutes(clockInAt, clockOutAt),
      ...(params.remarks !== undefined ? { remarks: params.remarks } : {}),
      deletedAt: null,
    },
  });
}

/**
 * 打刻記録の削除（論理削除）。
 * 誤って登録した日を消すために使う。
 *
 * 物理削除しないのは、外部連携先が「消えたこと」を検知できるようにするため
 * （設計方針の deletedAt 採用理由と同じ）。
 */
export async function deleteRecord(params: {
  employeeId: string;
  date: Date;
}): Promise<AttendanceRecord | null> {
  const workDate = toJstDateOnly(params.date);

  const existing = await prisma.attendanceRecord.findUnique({
    where: { employeeId_workDate: { employeeId: params.employeeId, workDate } },
  });

  if (!existing || existing.deletedAt) return null;

  return prisma.attendanceRecord.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });
}
