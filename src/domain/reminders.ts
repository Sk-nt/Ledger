import { addDays } from 'date-fns';
import { parseDateOnly, toDateOnly } from '../lib/date';
import { eventOccurrences, eventTitle } from './events';
import { isTaskDone } from './task';
import type { CalendarEvent, CalendarSettings, StatusDef, Task, TimeOfDay } from './types';

export { normalizeReminders } from './reminderList';

/**
 * タスク・予定の通知（2026-12-18 の依頼）。アプリを開いている間だけ、時間になったら端末の通知を出す。
 * ここでは「いつ・何を知らせるか」だけを決める（通知を出すのは画面の側）
 */

/** 何分前に知らせるか（0 は時間ちょうど） */
export const REMINDER_LEAD_OPTIONS = [0, 5, 10, 15, 30, 60] as const;
export type ReminderLead = (typeof REMINDER_LEAD_OPTIONS)[number];

export interface ReminderSettings {
  /** 予定を知らせる */
  events: boolean;
  /**
   * タスクの期限を知らせる（前の設定の名残り。2026-12-21 から、タスクはタスクごとに
   * 選んだリマインドだけで知らせ、この値は使わない）
   */
  tasks: boolean;
  /** 時刻のある予定・期限を、何分前に知らせるか */
  leadMinutes: ReminderLead;
  /** 終日の予定と、時刻のない期限を、その日の何時に知らせるか */
  allDayTime: TimeOfDay;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  events: true,
  tasks: true,
  leadMinutes: 10,
  allDayTime: '09:00',
};

export interface Reminder {
  /** 同じ知らせを 2 回出さないための鍵（種類・ID・回の日付・知らせる時刻） */
  key: string;
  kind: 'event' | 'task';
  /** 通知のタイトル */
  title: string;
  /** 通知の本文（いつのことか） */
  body: string;
  /** 知らせる時刻 */
  at: Date;
  /** 押したときに開くアドレス（ハッシュの中） */
  path: string;
}

function dateTime(date: string, time: TimeOfDay): Date {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const result = parseDateOnly(date);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

/**
 * タスク・予定ごとのリマインド（2026-12-21 の依頼）。何分前に知らせるかの並び。
 * - 時刻のあるもの：開始（期限）の時刻から何分前か
 * - 終日・時刻のないもの：その日の「終日の通知の時刻」（設定）から何分前か（0 は当日、1440 は前日）
 * Task.reminders・CalendarEvent.reminders が null（またはない）なら、設定の既定で知らせる。[] なら知らせない
 */
export const REMINDER_TIMED_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080] as const;
export const REMINDER_ALL_DAY_OPTIONS = [0, 1440, 2880, 10080] as const;

/** リマインド 1 つの呼び名（選ぶ画面・行の値） */
export function reminderLabel(minutes: number, allDay: boolean, allDayTime: TimeOfDay): string {
  if (allDay) {
    if (minutes === 0) return `当日 ${allDayTime}`;
    if (minutes % 10_080 === 0) return `${String(minutes / 10_080)} 週間前 ${allDayTime}`;
    if (minutes % 1440 === 0) {
      return minutes === 1440
        ? `前日 ${allDayTime}`
        : `${String(minutes / 1440)} 日前 ${allDayTime}`;
    }
    return `${durationLabel(minutes)}前`;
  }
  if (minutes === 0) return '開始時刻';
  return `${durationLabel(minutes)}前`;
}

function durationLabel(minutes: number): string {
  if (minutes % 10_080 === 0) return `${String(minutes / 10_080)} 週間`;
  if (minutes % 1440 === 0) return `${String(minutes / 1440)} 日`;
  if (minutes % 60 === 0) return `${String(minutes / 60)} 時間`;
  return `${String(minutes)} 分`;
}

/** 決めたリマインドの並びを 1 行の文字に（なし・既定も） */
export function remindersSummary(
  reminders: readonly number[] | null | undefined,
  allDay: boolean,
  settings: ReminderSettings,
): string {
  if (reminders == null) {
    const lead = allDay ? 0 : settings.leadMinutes;
    return `既定（${reminderLabel(lead, allDay, settings.allDayTime)}）`;
  }
  if (reminders.length === 0) return 'しない';
  return reminders.map((minutes) => reminderLabel(minutes, allDay, settings.allDayTime)).join('、');
}

/** その日から何日後か（終日の通知の本文） */
function dayWord(daysBefore: number): string {
  if (daysBefore === 0) return '今日';
  if (daysBefore === 1) return '明日';
  return `${String(daysBefore)} 日後`;
}

function leadLabel(minutes: number): string {
  if (minutes === 0) return '';
  return `（${durationLabel(minutes)}前）`;
}

/**
 * from より後で to までに知らせる時刻が来るもの（知らせる時刻の早い順）。
 * 消したタスク・終わったタスクは知らせない
 */
export function remindersBetween(
  input: {
    events: readonly CalendarEvent[];
    tasks: readonly Task[];
    statuses: readonly StatusDef[];
    calendarSettings?: CalendarSettings;
  },
  settings: ReminderSettings,
  from: Date,
  to: Date,
): Reminder[] {
  const result: Reminder[] = [];
  const inRange = (at: Date) => at > from && at <= to;
  // 前に知らせる分（最大 30 日）だけ先の回も拾えるように広めに見る
  const firstDay = toDateOnly(addDays(from, -1));
  const lastDay = toDateOnly(addDays(to, 31));
  /** その項目で知らせる、何分前の並び（決めていなければ設定の既定。既定で切っている種類は知らせない） */
  const offsetsOf = (
    reminders: readonly number[] | null | undefined,
    allDay: boolean,
    on: boolean,
  ) => {
    if (reminders != null) return reminders;
    if (!on) return [];
    return [allDay ? 0 : settings.leadMinutes];
  };

  for (const event of input.events) {
    const offsets = offsetsOf(event.reminders, event.allDay, settings.events);
    if (offsets.length === 0) continue;
    const title = eventTitle(event);
    for (const occurrence of eventOccurrences(event, firstDay, lastDay, input.calendarSettings)) {
      const base = dateTime(
        occurrence.startDate,
        event.allDay ? settings.allDayTime : event.startTime,
      );
      for (const minutes of offsets) {
        const at = new Date(base.getTime() - minutes * 60_000);
        if (!inRange(at)) continue;
        result.push({
          key: `event:${event.id}:${occurrence.startDate}:${event.allDay ? settings.allDayTime : event.startTime}:${String(minutes)}`,
          kind: 'event',
          title,
          body: event.allDay
            ? `${dayWord(Math.floor(minutes / 1440))}の予定（終日）`
            : `${event.startTime} からの予定${leadLabel(minutes)}`,
          at,
          path: '/calendar',
        });
      }
    }
  }

  for (const task of input.tasks) {
    if (task.deletedAt !== null || task.dueDate === null) continue;
    if (isTaskDone(task, input.statuses)) continue;
    const allDay = task.dueTime === null;
    // タスクは選んだリマインドだけ知らせる（決めていなければ「しない」。2026-12-21 の依頼）
    const offsets = task.reminders ?? [];
    const title = task.title.trim() === '' ? '無題のタスク' : task.title;
    const base = dateTime(task.dueDate, task.dueTime ?? settings.allDayTime);
    for (const minutes of offsets) {
      const at = new Date(base.getTime() - minutes * 60_000);
      if (!inRange(at)) continue;
      result.push({
        key: `task:${task.id}:${task.dueDate}:${task.dueTime ?? settings.allDayTime}:${String(minutes)}`,
        kind: 'task',
        title,
        body: allDay
          ? `${dayWord(Math.floor(minutes / 1440))}が期限のタスク`
          : `${task.dueTime ?? ''} が期限のタスク${leadLabel(minutes)}`,
        at,
        path: `/?task=${task.id}`,
      });
    }
  }

  return result.sort((a, b) => a.at.getTime() - b.at.getTime());
}
