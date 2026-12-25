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
 * 「今日やること」に出すタスク（2026-12-25）。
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
      !occurrence.event.allDay &&
      occurrence.endDate === today &&
      occurrence.event.endTime <= now,
  }));
}
