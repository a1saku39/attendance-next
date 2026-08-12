/**
 * 日時ユーティリティ（純粋関数）
 *
 * このアプリの勤務日はすべて JST（UTC+9）基準で判定する。
 * サーバーが UTC で動く前提なので、日付の切り出しは必ずこのモジュール経由で行うこと。
 *
 * 旧GAS版は Utilities.formatDate(date, "Asia/Tokyo", ...) に依存していたが、
 * ここでは外部依存なしで同じ結果になるよう固定オフセットで計算する。
 * （日本は現在サマータイムを採用していないため固定オフセットで正しい）
 */

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 1日の勤務としてありえる上限。これを超える場合は打刻ミスとみなす */
export const MAX_WORK_MINUTES = 20 * 60;

/** UTC の瞬間を JST の壁時計に読み替えた Date を返す（内部用） */
function shiftToJst(instant: Date): Date {
  return new Date(instant.getTime() + JST_OFFSET_MS);
}

/**
 * その瞬間が JST で何月何日かを求め、その日付を表す Date を返す。
 * Prisma の `@db.Date` に渡す値として使う（時刻部分は UTC 00:00 に正規化）。
 *
 * 例: 2026-08-12T22:00:00Z（JST 8/13 07:00）→ 2026-08-13
 */
export function toJstDateOnly(instant: Date): Date {
  const jst = shiftToJst(instant);
  return new Date(
    Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate())
  );
}

/** JST 基準の "YYYY-MM-DD" */
export function formatJstDate(instant: Date): string {
  const jst = shiftToJst(instant);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(jst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** JST 基準の "HH:mm" */
export function formatJstTime(instant: Date): string {
  const jst = shiftToJst(instant);
  const h = String(jst.getUTCHours()).padStart(2, '0');
  const min = String(jst.getUTCMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

/** JST 基準の "YYYY-MM" */
export function toYearMonth(instant: Date): string {
  return formatJstDate(instant).slice(0, 7);
}

/** JST 基準の曜日（0=日曜）。休日判定に使う */
export function jstDayOfWeek(instant: Date): number {
  return shiftToJst(instant).getUTCDay();
}

/** "YYYY-MM" を受け取り、その月の JST 初日・翌月初日を UTC 基準の日付で返す */
export function yearMonthRange(yearMonth: string): { start: Date; end: Date } {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) {
    throw new Error(`年月の形式が不正です: ${yearMonth}（YYYY-MM で指定してください）`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new Error(`月が範囲外です: ${yearMonth}`);
  }
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}

/**
 * 勤務時間（分）を計算する。
 *
 * 旧GAS版 v3.3 で修正された「日跨ぎ勤務」に対応する:
 * 退勤時刻が出勤時刻以前になっている場合は翌日に退勤したものとみなし、24時間を加算する。
 *
 * @returns 勤務分数。打刻が不正な場合は null
 */
export function calcWorkMinutes(
  clockInAt: Date | null | undefined,
  clockOutAt: Date | null | undefined
): number | null {
  if (!clockInAt || !clockOutAt) return null;

  let diffMs = clockOutAt.getTime() - clockInAt.getTime();

  // 日跨ぎ勤務: 退勤が出勤と同時刻または過去なら翌日とみなす
  if (diffMs <= 0) {
    diffMs += DAY_MS;
  }

  const minutes = Math.round(diffMs / 60000);

  // 24時間加算してもなお異常に長い場合は打刻ミス。集計を壊さないよう null を返す
  if (minutes <= 0 || minutes > MAX_WORK_MINUTES) return null;

  return minutes;
}

/** 分を "H:MM" 表記にする（例: 510 → "8:30"） */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}
