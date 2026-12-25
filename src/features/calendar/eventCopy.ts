import { addDays, differenceInCalendarDays } from 'date-fns';
import { createStore } from 'zustand/vanilla';
import type { CalendarEventInput } from '../../data/repositories';
import { ownColor } from '../../domain/taskColor';
import type { CalendarEvent, DateOnly } from '../../domain/types';
import { parseDateOnly, toDateOnly } from '../../lib/date';

/** 日付を days 日ずらす */
export function shiftDate(date: DateOnly, days: number): DateOnly {
  return toDateOnly(addDays(parseDateOnly(date), days));
}

/** from から to まで何日か */
export function daysBetween(from: DateOnly, to: DateOnly): number {
  return differenceInCalendarDays(parseDateOnly(to), parseDateOnly(from));
}

/**
 * 予定を別の日に写すときの中身（2026-12-17）。開始日を startDate にし、終了日は同じ日数だけずらす。
 * 時刻・色・リスト・場所・メモはそのまま。繰り返しは写さない（写した先は 1 回だけの予定）
 */
export function copyInput(event: CalendarEvent, startDate: DateOnly): CalendarEventInput {
  const length = daysBetween(event.startDate, event.endDate);
  return {
    title: event.title,
    allDay: event.allDay,
    startDate,
    startTime: event.startTime,
    endDate: shiftDate(startDate, length),
    endTime: event.endTime,
    color: ownColor(event),
    listId: event.listId ?? null,
    location: event.location,
    memo: event.memo,
    recurrence: null,
    recurrenceUntil: null,
    dateRule: null,
  };
}

/** 繰り返しの予定か（日付を動かすと全部の回がずれるので、ドラッグで日を動かさない） */
export function isRepeating(event: CalendarEvent): boolean {
  return event.recurrence !== null || event.dateRule != null;
}

interface EventClipboard {
  /** 右クリックの「コピー」で覚えた予定（アプリの中だけ。OS のクリップボードは使わない） */
  copied: CalendarEvent | null;
  copy: (event: CalendarEvent) => void;
}

export const eventClipboard = createStore<EventClipboard>()((set) => ({
  copied: null,
  copy: (event) => {
    set({ copied: event });
  },
}));

/** ドラッグで運ぶ予定のデータの種類 */
export const EVENT_DRAG_TYPE = 'application/x-ledger-event';

/** ドラッグで運ぶ中身：予定の ID と、つかんだ回の開始日 */
export interface EventDragData {
  id: string;
  from: DateOnly;
}
