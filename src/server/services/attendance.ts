/**
 * 打刻サービス
 *
 * 旧GAS版 Code.gs:491 updateOrAppendRow に相当する処理を、
 * スプレッドシートの行走査ではなく DB の一意制約 (employeeId, workDate) で担保する。
 *
 * 【1日の記録と、1回の勤務を分けている理由】
 * 同じ日に緊急で呼び出されて再度勤務することがあるため、
 * 1日を1組の出退勤では表せない。
 * 日の情報（勤務区分・備考・合計）は AttendanceRecord に、
 * 1回ごとの出退勤は AttendanceSession に持たせている。
 * 「1社員1日1行」という旧版の重複行対策はそのまま維持される。
 *
 * 【旧版からの意図的な挙動変更】
 * 旧版は退勤打刻を「打刻時刻の日付」の行に書いていたため、
 * 22:00 出勤 → 翌 06:00 退勤 のような日跨ぎ勤務では
 * 出勤と退勤が別々の行に分かれ、勤務時間が計算できなかった。
 *
 * 新実装では退勤時に「退勤していないセッション」を当日 → 前日の順に探して閉じるため、
 * 日跨ぎ勤務が正しく1件の勤務としてまとまる。
 */
import {
  Prisma,
  type AttendanceRecord,
  type AttendanceSession,
  type DayType,
  type SessionKind,
} from '@prisma/client';
import { prisma } from '../db';
import {
  calcWorkMinutes,
  MAX_WORK_MINUTES,
  toJstDateOnly,
  yearMonthRange,
} from '@/lib/time';

export type RecordWithSessions = AttendanceRecord & { sessions: AttendanceSession[] };

export type ClockInput = {
  employeeId: string;
  /** 打刻時刻。未指定なら現在時刻 */
  at?: Date;
  remarks?: string | null;
  /** 緊急出動として記録する場合に EMERGENCY を指定する */
  kind?: SessionKind;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const sessionOrder = { orderBy: { clockInAt: 'asc' } } as const;

function previousDay(date: Date): Date {
  return new Date(date.getTime() - DAY_MS);
}

/**
 * その日の合計勤務時間を各セッションから計算して書き戻す。
 *
 * 合計を保持しているのは集計や外部連携で毎回セッションを畳まずに済ませるため。
 * 値が食い違わないよう、更新はこの関数だけで行う。
 */
async function recalcDayTotal(
  tx: Prisma.TransactionClient,
  recordId: string
): Promise<RecordWithSessions> {
  const sessions = await tx.attendanceSession.findMany({
    where: { attendanceRecordId: recordId },
  });

  const minutes = sessions.reduce<number | null>(
    (sum, s) => (s.workMinutes == null ? sum : (sum ?? 0) + s.workMinutes),
    null
  );

  return tx.attendanceRecord.update({
    where: { id: recordId },
    data: { workMinutes: minutes },
    include: { sessions: sessionOrder },
  });
}

/** その日の記録を用意する（無ければ作る） */
async function ensureRecord(
  tx: Prisma.TransactionClient,
  employeeId: string,
  workDate: Date,
  remarks?: string | null
): Promise<AttendanceRecord> {
  return tx.attendanceRecord.upsert({
    where: { employeeId_workDate: { employeeId, workDate } },
    create: {
      employeeId,
      workDate,
      dayType: 'WORK',
      remarks: remarks ?? null,
    },
    update: {
      ...(remarks != null ? { remarks } : {}),
      deletedAt: null,
    },
  });
}

/**
 * 出勤打刻。
 *
 * 退勤していないセッションが既にある場合は新しく作らない。
 * 二重に押しても最初の出勤時刻が失われないようにするため（旧版も同様の配慮をしていた）。
 * 退勤済みのあとに押した場合は、緊急出動などの2回目の勤務として新しいセッションを作る。
 */
export async function clockIn(input: ClockInput): Promise<RecordWithSessions> {
  const at = input.at ?? new Date();
  const workDate = toJstDateOnly(at);

  return prisma.$transaction(async (tx) => {
    const record = await ensureRecord(tx, input.employeeId, workDate, input.remarks);

    const open = await tx.attendanceSession.findFirst({
      where: {
        attendanceRecordId: record.id,
        clockInAt: { not: null },
        clockOutAt: null,
      },
    });

    if (open) {
      // 既に勤務中。二重打刻で最初の出勤時刻を失わないよう何もしない
      return tx.attendanceRecord.findUniqueOrThrow({
        where: { id: record.id },
        include: { sessions: sessionOrder },
      });
    }

    await tx.attendanceSession.create({
      data: {
        attendanceRecordId: record.id,
        kind: input.kind ?? 'REGULAR',
        clockInAt: at,
      },
    });

    return recalcDayTotal(tx, record.id);
  });
}

/**
 * 退勤打刻。
 * 退勤していないセッションを「当日 → 前日」の順に探して閉じる（日跨ぎ勤務対応）。
 * どちらにも無ければ、当日に退勤時刻だけのセッションを残して後から直せるようにする。
 */
export async function clockOut(input: ClockInput): Promise<RecordWithSessions> {
  const at = input.at ?? new Date();
  const today = toJstDateOnly(at);

  return prisma.$transaction(async (tx) => {
    const open = await tx.attendanceSession.findFirst({
      where: {
        clockInAt: { not: null },
        clockOutAt: null,
        attendanceRecord: {
          employeeId: input.employeeId,
          workDate: { in: [today, previousDay(today)] },
          deletedAt: null,
        },
      },
      orderBy: { attendanceRecord: { workDate: 'desc' } },
    });

    if (open) {
      await tx.attendanceSession.update({
        where: { id: open.id },
        data: {
          clockOutAt: at,
          workMinutes: calcWorkMinutes(open.clockInAt, at),
        },
      });

      if (input.remarks != null) {
        await tx.attendanceRecord.update({
          where: { id: open.attendanceRecordId },
          data: { remarks: input.remarks },
        });
      }

      return recalcDayTotal(tx, open.attendanceRecordId);
    }

    // 出勤打刻がないまま退勤だけ押されたケース。記録は残し、後から修正できるようにする
    const record = await ensureRecord(tx, input.employeeId, today, input.remarks);

    await tx.attendanceSession.create({
      data: {
        attendanceRecordId: record.id,
        kind: input.kind ?? 'REGULAR',
        clockOutAt: at,
      },
    });

    return recalcDayTotal(tx, record.id);
  });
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
}): Promise<RecordWithSessions> {
  const workDate = toJstDateOnly(params.date);

  return prisma.$transaction(async (tx) => {
    const record = await ensureRecord(tx, params.employeeId, workDate, params.remarks);

    // 休暇に切り替えるので勤務時刻は消す
    await tx.attendanceSession.deleteMany({ where: { attendanceRecordId: record.id } });

    return tx.attendanceRecord.update({
      where: { id: record.id },
      data: {
        dayType: params.dayType,
        workMinutes: null,
        ...(params.remarks != null ? { remarks: params.remarks } : {}),
        deletedAt: null,
      },
      include: { sessions: sessionOrder },
    });
  });
}

/** 指定日の打刻状況（打刻画面の表示用） */
export async function getRecordForDate(
  employeeId: string,
  date: Date
): Promise<RecordWithSessions | null> {
  return prisma.attendanceRecord.findFirst({
    where: {
      employeeId,
      workDate: toJstDateOnly(date),
      deletedAt: null,
    },
    include: { sessions: sessionOrder },
  });
}

/** 指定社員の月次打刻一覧（日付昇順） */
export async function getMonthlyRecords(
  employeeId: string,
  yearMonth: string
): Promise<RecordWithSessions[]> {
  const { start, end } = yearMonthRange(yearMonth);

  return prisma.attendanceRecord.findMany({
    where: {
      employeeId,
      workDate: { gte: start, lt: end },
      deletedAt: null,
    },
    orderBy: { workDate: 'asc' },
    include: { sessions: sessionOrder },
  });
}

/** 勤務中のセッション（打刻画面のボタン表示に使う） */
export function openSessionOf(
  record: Pick<RecordWithSessions, 'sessions'> | null
): AttendanceSession | null {
  return record?.sessions.find((s) => s.clockInAt && !s.clockOutAt) ?? null;
}

/** 月次の集計値。承認画面のサマリ表示に使う */
export type MonthlySummary = {
  workDays: number;
  totalWorkMinutes: number;
  paidLeaveDays: number;
  compensatoryLeaveDays: number;
  /** 出勤打刻はあるが退勤打刻がない日数。承認前に潰すべき件数 */
  incompleteDays: number;
  /** 緊急出動の回数と時間。合計に含めたうえで内訳として出す */
  emergencyCount: number;
  emergencyMinutes: number;
};

export function summarize(records: ReadonlyArray<RecordWithSessions>): MonthlySummary {
  const summary: MonthlySummary = {
    workDays: 0,
    totalWorkMinutes: 0,
    paidLeaveDays: 0,
    compensatoryLeaveDays: 0,
    incompleteDays: 0,
    emergencyCount: 0,
    emergencyMinutes: 0,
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

    if (r.sessions.some((s) => s.clockInAt)) summary.workDays += 1;
    if (r.workMinutes) summary.totalWorkMinutes += r.workMinutes;
    if (r.sessions.some((s) => s.clockInAt && !s.clockOutAt)) summary.incompleteDays += 1;

    for (const s of r.sessions) {
      if (s.kind !== 'EMERGENCY') continue;
      summary.emergencyCount += 1;
      if (s.workMinutes) summary.emergencyMinutes += s.workMinutes;
    }
  }

  return summary;
}

// ---------------------------------------------------------------------------
// 修正（本人・管理者による訂正）
// ---------------------------------------------------------------------------

export type SessionInput = {
  /** 既存セッションを直す場合に指定。未指定なら新しい勤務として追加する */
  id?: string;
  kind: SessionKind;
  clockInAt: Date | null;
  clockOutAt: Date | null;
  note?: string | null;
};

/**
 * 1日分をまとめて置き換える。
 * 旧GAS版 Code.gs:337 updateDailyAttendance に相当するが、
 * 1日に複数の勤務を持てるようになったためセッションの一覧を受け取る。
 *
 * 渡されなかった既存セッションは削除される（画面の内容がそのまま反映される）。
 */
export async function updateRecord(params: {
  employeeId: string;
  date: Date;
  dayType?: DayType;
  remarks?: string | null;
  sessions: ReadonlyArray<SessionInput>;
}): Promise<RecordWithSessions> {
  const workDate = toJstDateOnly(params.date);
  const dayType = params.dayType ?? 'WORK';
  // 休暇の日に勤務時刻が残っていると集計がおかしくなるので落とす
  const sessions = dayType === 'WORK' ? params.sessions : [];

  return prisma.$transaction(async (tx) => {
    const record = await tx.attendanceRecord.upsert({
      where: { employeeId_workDate: { employeeId: params.employeeId, workDate } },
      create: {
        employeeId: params.employeeId,
        workDate,
        dayType,
        remarks: params.remarks ?? null,
      },
      update: {
        dayType,
        ...(params.remarks !== undefined ? { remarks: params.remarks } : {}),
        deletedAt: null,
      },
    });

    const keepIds = sessions.map((s) => s.id).filter((id): id is string => Boolean(id));
    await tx.attendanceSession.deleteMany({
      where: {
        attendanceRecordId: record.id,
        ...(keepIds.length > 0 ? { id: { notIn: keepIds } } : {}),
      },
    });

    for (const s of sessions) {
      const data = {
        kind: s.kind,
        clockInAt: s.clockInAt,
        clockOutAt: s.clockOutAt,
        workMinutes: calcWorkMinutes(s.clockInAt, s.clockOutAt),
        note: s.note ?? null,
      };

      if (s.id) {
        await tx.attendanceSession.update({ where: { id: s.id }, data });
      } else {
        await tx.attendanceSession.create({
          data: { attendanceRecordId: record.id, ...data },
        });
      }
    }

    return recalcDayTotal(tx, record.id);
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

// ---------------------------------------------------------------------------
// 退勤の押し忘れ
// ---------------------------------------------------------------------------

export type ForgottenSession = AttendanceSession & {
  attendanceRecord: Pick<AttendanceRecord, 'id' | 'workDate' | 'employeeId'>;
};

/**
 * 退勤を押し忘れたまま残っている勤務を探す。
 *
 * 「勤務中のまま日付が変わった」だけでは判定できない。夜勤は前日から続くのが普通で、
 * それを押し忘れ扱いすると毎回誤検知になる。
 * 勤務として成立しうる上限（MAX_WORK_MINUTES）を超えて開いたままのものだけを拾う。
 * この上限を超えた記録は calcWorkMinutes が勤務時間を出せないため、
 * どのみち直さないと集計に入らない。
 */
export async function findForgottenSession(
  employeeId: string,
  now: Date = new Date()
): Promise<ForgottenSession | null> {
  const limit = new Date(now.getTime() - MAX_WORK_MINUTES * 60 * 1000);

  return prisma.attendanceSession.findFirst({
    where: {
      clockInAt: { not: null, lt: limit },
      clockOutAt: null,
      attendanceRecord: { employeeId, deletedAt: null },
    },
    orderBy: { clockInAt: 'asc' },
    include: {
      attendanceRecord: { select: { id: true, workDate: true, employeeId: true } },
    },
  });
}

/**
 * 押し忘れた勤務に退勤時刻を入れて閉じる。
 * 他人の記録を閉じられないよう、社員IDを条件に含めて取得する。
 */
export async function closeSession(params: {
  sessionId: string;
  employeeId: string;
  clockOutAt: Date;
}): Promise<RecordWithSessions | null> {
  return prisma.$transaction(async (tx) => {
    const session = await tx.attendanceSession.findFirst({
      where: {
        id: params.sessionId,
        attendanceRecord: { employeeId: params.employeeId },
      },
    });

    if (!session) return null;

    await tx.attendanceSession.update({
      where: { id: session.id },
      data: {
        clockOutAt: params.clockOutAt,
        workMinutes: calcWorkMinutes(session.clockInAt, params.clockOutAt),
      },
    });

    return recalcDayTotal(tx, session.attendanceRecordId);
  });
}
