/**
 * 休日判定（純粋関数）
 *
 * 旧GAS版 Code.gs:786 isHoliday と同じ判定順序:
 *   1. 「設定_休日」に登録されていればその日は休日
 *   2. 登録がなければ土日を休日とみなす
 *
 * 旧版は date.getDay() をスクリプトのタイムゾーン依存で呼んでいたが、
 * ここでは JST 基準に固定して曖昧さをなくす。
 */

import { formatJstDate, jstDayOfWeek } from './time';

export type HolidayKind = 'LEGAL' | 'COMPANY' | 'PUBLIC';

/** キーは JST 基準の "YYYY-MM-DD" */
export type HolidayMap = ReadonlyMap<string, HolidayKind>;

const SUNDAY = 0;
const SATURDAY = 6;

/**
 * その日が休日なら種別を、平日なら null を返す。
 *
 * 設定に明示的な登録があればそれを最優先する（祝日に出勤日を設定する等の
 * 例外運用ができるよう、登録された種別をそのまま返す）。
 */
export function resolveHoliday(
  instant: Date,
  holidays: HolidayMap
): HolidayKind | null {
  const configured = holidays.get(formatJstDate(instant));
  if (configured) return configured;

  const day = jstDayOfWeek(instant);
  if (day === SUNDAY) return 'LEGAL';
  if (day === SATURDAY) return 'COMPANY';

  return null;
}

/** 休日かどうかの真偽値だけが欲しい場合 */
export function isHoliday(instant: Date, holidays: HolidayMap): boolean {
  return resolveHoliday(instant, holidays) !== null;
}

/**
 * DB から取得した休日設定の配列を、判定用のマップに変換する。
 * date は Prisma の `@db.Date`（UTC 00:00 正規化済み）で渡ってくる。
 */
export function buildHolidayMap(
  settings: ReadonlyArray<{ date: Date; type: HolidayKind }>
): HolidayMap {
  const map = new Map<string, HolidayKind>();
  for (const s of settings) {
    // @db.Date は UTC 00:00 なので、JST に読み替えず ISO の日付部分をそのまま使う
    map.set(s.date.toISOString().slice(0, 10), s.type);
  }
  return map;
}
