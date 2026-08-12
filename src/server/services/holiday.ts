/**
 * 休日設定サービス
 *
 * 旧GAS版 Code.gs:754 getAllHolidaysMap / Code.gs:806 getHolidaySettings に相当。
 * 判定ロジック自体は src/lib/holiday.ts の純粋関数に置き、ここは永続化だけを扱う。
 */
import type { HolidaySetting } from '@prisma/client';
import { prisma } from '../db';
import { buildHolidayMap, type HolidayKind, type HolidayMap } from '@/lib/holiday';
import { yearMonthRange } from '@/lib/time';

/** 指定年月の休日判定マップを作る */
export async function getHolidayMapForMonth(yearMonth: string): Promise<HolidayMap> {
  const { start, end } = yearMonthRange(yearMonth);

  const settings = await prisma.holidaySetting.findMany({
    where: { date: { gte: start, lt: end } },
    select: { date: true, type: true },
  });

  return buildHolidayMap(settings);
}

/** 期間を指定して休日判定マップを作る（年跨ぎの集計用） */
export async function getHolidayMapForRange(
  start: Date,
  end: Date
): Promise<HolidayMap> {
  const settings = await prisma.holidaySetting.findMany({
    where: { date: { gte: start, lt: end } },
    select: { date: true, type: true },
  });

  return buildHolidayMap(settings);
}

export async function listHolidays(year: number): Promise<HolidaySetting[]> {
  return prisma.holidaySetting.findMany({
    where: {
      date: {
        gte: new Date(Date.UTC(year, 0, 1)),
        lt: new Date(Date.UTC(year + 1, 0, 1)),
      },
    },
    orderBy: { date: 'asc' },
  });
}

/** 休日を登録・更新する（管理者向け） */
export async function upsertHoliday(params: {
  date: Date;
  type: HolidayKind;
  name?: string | null;
}): Promise<HolidaySetting> {
  // @db.Date に合わせて UTC 00:00 に正規化する
  const date = new Date(
    Date.UTC(
      params.date.getUTCFullYear(),
      params.date.getUTCMonth(),
      params.date.getUTCDate()
    )
  );

  return prisma.holidaySetting.upsert({
    where: { date },
    create: { date, type: params.type, name: params.name ?? null },
    update: { type: params.type, name: params.name ?? null },
  });
}

export async function deleteHoliday(date: Date): Promise<void> {
  const normalized = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );

  await prisma.holidaySetting.deleteMany({ where: { date: normalized } });
}
