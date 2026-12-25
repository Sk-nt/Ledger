import { isTaskDone } from './task';
import { dayEvents } from './quickCalendar';
import type { EventOccurrence } from './events';
import { compareDue } from './smartViews';
import { toDateOnly } from '../lib/date';
import type { DateOnly, StatusDef, Task, TimeOfDay } from './types';

export interface TodayTodos {
  /** 期日が昨日までのもの（古い順） */
  late: Task[];
  /** 期日が今日のもの（時刻の早い順、時刻のないものは後ろ） */
  due: Task[];
  /** 今日、何かを完了にしたか（ぜんぶ終わったのか、はじめからないのかを書き分ける） */
  finishedSome: boolean;
}

/**
 * Drop の画面の「今日」に出すタスク（2026-12-25）。
 * 時刻を過ぎただけのものは、まだ今日のうちにやることなので「今日まで」に残す
 */
export function todayTodos(
  tasks: readonly Task[],
  statuses: readonly StatusDef[],
  today: DateOnly,
): TodayTodos {
  const open = tasks.filter((task) => !isTaskDone(task, statuses)).sort(compareDue);
  return {
    late: open.filter((task) => task.dueDate !== null && task.dueDate < today),
    due: open.filter((task) => task.dueDate === today),
    finishedSome: tasks.some(
      (task) => task.completedAt !== null && toDateOnly(new Date(task.completedAt)) === today,
    ),
  };
}

export interface TodayEvent {
  occurrence: EventOccurrence;
  /** 始まりの時刻（null は終日、または前の日から続く予定） */
  time: TimeOfDay | null;
  past: boolean;
}

/** 今日の予定。終わったものには印を付ける（now は 'HH:mm'） */
export function todayEvents(
  occurrences: readonly EventOccurrence[],
  today: DateOnly,
  now: TimeOfDay,
): TodayEvent[] {
  return dayEvents(occurrences, today).map(({ occurrence, time }) => ({
    occurrence,
    time,
    past:
      !occurrence.event.allDay && occurrence.endDate === today && occurrence.event.endTime <= now,
  }));
}

/** 時刻のあるもの：始まる時刻のある予定と、時刻までにやるタスク */
export type TimedEntry =
  | { kind: 'event'; time: TimeOfDay; row: TodayEvent }
  | { kind: 'task'; time: TimeOfDay; task: Task };

export interface TodayPlan {
  /** 終日の予定と、前の日から続く予定 */
  wholeDay: TodayEvent[];
  /** 時刻が「いま」までのもの（時刻の早い順） */
  before: TimedEntry[];
  /** これからのもの（時刻の早い順） */
  after: TimedEntry[];
  /** 時刻を決めていないタスク */
  anytime: Task[];
  /** 次に始まる予定（なければ null） */
  next: TodayEvent | null;
}

/** 今日のタスクと予定を、時刻の順に 1 本へまとめ、「いま」の前後に分ける（2026-12-25 の依頼。now は 'HH:mm'） */
export function todayPlan(
  due: readonly Task[],
  events: readonly TodayEvent[],
  now: TimeOfDay,
): TodayPlan {
  // 同じ時刻なら予定が先（並べ替えは、もとの順を保つ）
  const timed: TimedEntry[] = [
    ...events.flatMap((row) =>
      row.time === null ? [] : [{ kind: 'event' as const, time: row.time, row }],
    ),
    ...due.flatMap((task) =>
      task.dueTime === null ? [] : [{ kind: 'task' as const, time: task.dueTime, task }],
    ),
  ].sort((a, b) => a.time.localeCompare(b.time));
  const after = timed.filter(({ time }) => time > now);
  const next = after.find((entry) => entry.kind === 'event');
  return {
    wholeDay: events.filter(({ time }) => time === null),
    before: timed.filter(({ time }) => time <= now),
    after,
    anytime: due.filter((task) => task.dueTime === null),
    next: next?.row ?? null,
  };
}
