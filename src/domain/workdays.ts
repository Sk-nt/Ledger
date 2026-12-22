import { addDays } from 'date-fns';
import { parseDateOnly, toDateOnly } from '../lib/date';
import { japaneseHolidayName } from './holidays';
import type { CalendarSettings, CustomHoliday, DateOnly } from './types';

export const CALENDAR_SETTINGS_ID = 'calendar';

/** はじめの設定：土日と日本の祝日が休み */
export const DEFAULT_CALENDAR_SETTINGS: CalendarSettings = {
  id: CALENDAR_SETTINGS_ID,
  offWeekdays: [0, 6],
  useNationalHolidays: true,
  holidays: [],
  workdays: [],
  updatedAt: '1970-01-01T00:00:00.000Z',
};

/**
 * 設定から作る引き表（2026-12-21）。式は 1 日に何十回も営業日かを調べるので、
 * 配列を毎回探さずに済むようにする。設定は DB から読んだ変わらない写しなので、
 * 設定のオブジェクトごとに 1 回だけ作る（設定が変わると別のオブジェクトになる）
 */
interface SettingsLookup {
  /** 会社の休み：日付 → 休み（同じ日が 2 つあれば先のもの。find と同じ） */
  holidays: Map<DateOnly, CustomHoliday>;
  workdays: Set<DateOnly>;
  offWeekdays: Set<number>;
  /** 日付 → 営業日か の覚え書き */
  isWorkday: Map<DateOnly, boolean>;
}

/** 覚え書きが大きくなりすぎないように、これを超えたら消す */
const MAX_MEMO_SIZE = 50_000;

const lookupCache = new WeakMap<CalendarSettings, SettingsLookup>();

function lookupOf(settings: CalendarSettings): SettingsLookup {
  const cached = lookupCache.get(settings);
  if (cached) return cached;
  const holidays = new Map<DateOnly, CustomHoliday>();
  for (const holiday of settings.holidays) {
    if (!holidays.has(holiday.date)) holidays.set(holiday.date, holiday);
  }
  const lookup: SettingsLookup = {
    holidays,
    workdays: new Set(settings.workdays),
    offWeekdays: new Set(settings.offWeekdays),
    isWorkday: new Map(),
  };
  lookupCache.set(settings, lookup);
  return lookup;
}

function holidayNameOf(
  date: DateOnly,
  settings: CalendarSettings,
  lookup: SettingsLookup,
): string | null {
  const custom = lookup.holidays.get(date);
  if (custom) return custom.name === '' ? '休み' : custom.name;
  return settings.useNationalHolidays ? japaneseHolidayName(date) : null;
}

/** その日の休みの名前（会社の休み → 祝日の順。休みの名前がなければ null） */
export function holidayName(date: DateOnly, settings: CalendarSettings): string | null {
  return holidayNameOf(date, settings, lookupOf(settings));
}

/** 営業日か（休みの曜日・祝日・会社の休みでない日。「営業日にする日」は必ず営業日） */
export function isWorkday(date: DateOnly, settings: CalendarSettings): boolean {
  const lookup = lookupOf(settings);
  const cached = lookup.isWorkday.get(date);
  if (cached !== undefined) return cached;
  let result: boolean;
  if (lookup.workdays.has(date)) result = true;
  else if (lookup.offWeekdays.has(parseDateOnly(date).getDay())) result = false;
  else result = holidayNameOf(date, settings, lookup) === null;
  if (lookup.isWorkday.size >= MAX_MEMO_SIZE) lookup.isWorkday.clear();
  lookup.isWorkday.set(date, result);
  return result;
}

/** 前（-1）か次（1）の、いちばん近い営業日（その日が営業日ならその日）。見つからなければ null */
export function nearestWorkday(
  date: DateOnly,
  direction: 1 | -1,
  settings: CalendarSettings,
): DateOnly | null {
  let current = parseDateOnly(date);
  // 毎日が休みの設定でも止まるように、1 年分までにする
  for (let i = 0; i < 366; i += 1) {
    const value = toDateOnly(current);
    if (isWorkday(value, settings)) return value;
    current = addDays(current, direction);
  }
  return null;
}

/** 設定ごとの、月 → 営業日の覚え書き（設定が変わると別の覚え書きになる） */
const monthCache = new WeakMap<CalendarSettings, Map<string, DateOnly[]>>();

/** その月の営業日（日付の早い順） */
export function workdaysOfMonth(
  year: number,
  month: number,
  settings: CalendarSettings,
): DateOnly[] {
  let byMonth = monthCache.get(settings);
  if (!byMonth) {
    byMonth = new Map();
    monthCache.set(settings, byMonth);
  }
  const cacheKey = `${String(year)}-${String(month)}`;
  const cached = byMonth.get(cacheKey);
  if (cached) return cached;
  const result: DateOnly[] = [];
  const last = new Date(year, month, 0).getDate();
  for (let day = 1; day <= last; day += 1) {
    const value = toDateOnly(new Date(year, month - 1, day));
    if (isWorkday(value, settings)) result.push(value);
  }
  byMonth.set(cacheKey, result);
  return result;
}
