import { differenceInCalendarDays } from 'date-fns';
import { WEEKDAY_LABELS } from '../domain/recurrence';
import type { DateOnly, TimeOfDay, Timestamp } from '../domain/types';
import { parseDateOnly } from './date';

/** 「2026年12月18日（金）」。年が今年なら年を省く */
export function dateLabel(date: DateOnly, now: Date = new Date()): string {
  const day = parseDateOnly(date);
  const weekday = WEEKDAY_LABELS[day.getDay()] ?? '';
  const year = day.getFullYear() === now.getFullYear() ? '' : `${String(day.getFullYear())}年`;
  return `${year}${String(day.getMonth() + 1)}月${String(day.getDate())}日（${weekday}）`;
}

/** 日付と時刻（時刻がなければ日付だけ） */
export function dateTimeLabel(date: DateOnly, time: TimeOfDay | null, now?: Date): string {
  return time === null ? dateLabel(date, now) : `${dateLabel(date, now)} ${time}`;
}

/**
 * 予定の日時。終日なら「12月18日（金）終日」、同じ日なら「12月18日（金） 10:00〜11:30」、
 * 日をまたぐなら「12月18日（金） 10:00 〜 12月19日（土） 11:00」
 */
export function eventRangeLabel(
  event: {
    allDay: boolean;
    startDate: DateOnly;
    startTime: TimeOfDay;
    endDate: DateOnly;
    endTime: TimeOfDay;
  },
  now?: Date,
): string {
  const sameDay = event.startDate === event.endDate;
  if (event.allDay) {
    return sameDay
      ? `${dateLabel(event.startDate, now)} 終日`
      : `${dateLabel(event.startDate, now)} 〜 ${dateLabel(event.endDate, now)} 終日`;
  }
  return sameDay
    ? `${dateLabel(event.startDate, now)} ${event.startTime}〜${event.endTime}`
    : `${dateLabel(event.startDate, now)} ${event.startTime} 〜 ${dateLabel(event.endDate, now)} ${event.endTime}`;
}

/** 直した日などを短く：「今日」「昨日」「12/17」（今年でなければ「2025/12/17」） */
export function shortDayLabel(at: Timestamp, today: DateOnly): string {
  const day = new Date(at);
  const base = parseDateOnly(today);
  const days = differenceInCalendarDays(base, day);
  if (days === 0) return '今日';
  if (days === 1) return '昨日';
  const label = `${String(day.getMonth() + 1)}/${String(day.getDate())}`;
  return day.getFullYear() === base.getFullYear()
    ? label
    : `${String(day.getFullYear())}/${label}`;
}

/** 狭い所に出す期日：「1/8(金)」 */
export function slashDateLabel(date: DateOnly): string {
  const day = parseDateOnly(date);
  return `${String(day.getMonth() + 1)}/${String(day.getDate())}(${WEEKDAY_LABELS[day.getDay()] ?? ''})`;
}
