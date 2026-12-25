import { addDays, endOfMonth, startOfMonth, startOfWeek } from 'date-fns';
import { parseDateOnly, toDateOnly, WEEK_STARTS_ON } from '../lib/date';
import type { DateOnly, Timestamp } from './types';

/** 検索を絞る期間（直した日で見る。2026-12-25 の依頼） */
export const SEARCH_PERIODS = ['今日', '今週', '先週', '今月'] as const;
export type SearchPeriod = (typeof SEARCH_PERIODS)[number];

/** 期間の最初と最後の日（両端を含む） */
export function periodRange(
  period: SearchPeriod,
  today: DateOnly,
): { from: DateOnly; to: DateOnly } {
  const date = parseDateOnly(today);
  if (period === '今日') return { from: today, to: today };
  if (period === '今月') {
    return { from: toDateOnly(startOfMonth(date)), to: toDateOnly(endOfMonth(date)) };
  }
  const thisWeek = startOfWeek(date, { weekStartsOn: WEEK_STARTS_ON });
  const first = period === '先週' ? addDays(thisWeek, -7) : thisWeek;
  return { from: toDateOnly(first), to: toDateOnly(addDays(first, 6)) };
}

/** 直した日が期間に入るか（期間がなければ、すべて入る） */
export function inPeriod(
  updatedAt: Timestamp,
  period: SearchPeriod | null,
  today: DateOnly,
): boolean {
  if (period === null) return true;
  const { from, to } = periodRange(period, today);
  const day = toDateOnly(new Date(updatedAt));
  return from <= day && day <= to;
}

/** 打った語から、期間を表す 1 語（「先週」など）を取り出す。文の一部（「先週分」など）は取り出さない */
export function takePeriod(terms: readonly string[]): {
  period: SearchPeriod | null;
  terms: string[];
} {
  const period = SEARCH_PERIODS.find((word) => terms.includes(word)) ?? null;
  return { period, terms: terms.filter((term) => term !== period) };
}

/** 打った文字から、期間の語だけを外す（ボタンで期間を選び直したとき） */
export function withoutPeriod(query: string): string {
  return query
    .split(/\s+/)
    .filter((word) => !SEARCH_PERIODS.some((period) => period === word))
    .join(' ');
}
