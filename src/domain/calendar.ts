import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { parseDateOnly, toDateOnly, WEEK_STARTS_ON } from '../lib/date';
import type { DateOnly, Task } from './types';

export type CalendarMode = 'month' | 'week' | 'day';

/** カレンダーに表示する週（日曜始まり）。1 週は 7 日の日付。1 日表示はその日だけ */
export function calendarWeeks(anchor: DateOnly, mode: CalendarMode): DateOnly[][] {
  if (mode === 'day') return [[anchor]];
  const date = parseDateOnly(anchor);
  const first =
    mode === 'month'
      ? startOfWeek(startOfMonth(date), { weekStartsOn: WEEK_STARTS_ON })
      : startOfWeek(date, { weekStartsOn: WEEK_STARTS_ON });
  const last =
    mode === 'month'
      ? endOfWeek(endOfMonth(date), { weekStartsOn: WEEK_STARTS_ON })
      : endOfWeek(date, { weekStartsOn: WEEK_STARTS_ON });
  const weeks: DateOnly[][] = [];
  for (let day = first; day <= last; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => toDateOnly(addDays(day, i))));
  }
  return weeks;
}

/** 前・次の月（週・日）の基準日 */
export function shiftAnchor(anchor: DateOnly, mode: CalendarMode, step: number): DateOnly {
  const date = parseDateOnly(anchor);
  if (mode === 'day') return toDateOnly(addDays(date, step));
  if (mode === 'week') return toDateOnly(addDays(date, step * 7));
  return toDateOnly(new Date(date.getFullYear(), date.getMonth() + step, 1));
}

/**
 * タスクがカレンダーに占める期間。期日の日に置き、開始日が期日以前なら開始日からの帯にする。
 * 期日がなく開始日だけあれば開始日の 1 日。どちらもなければ null（カレンダーに出さない）
 */
export function taskSpan(task: Task): { start: DateOnly; end: DateOnly } | null {
  if (task.dueDate !== null) {
    const start =
      task.startDate !== null && task.startDate <= task.dueDate ? task.startDate : task.dueDate;
    return { start, end: task.dueDate };
  }
  if (task.startDate !== null) return { start: task.startDate, end: task.startDate };
  return null;
}

/** 1 週の中の帯 1 本 */
export interface WeekSegment {
  task: Task;
  /** 週の中の列（0 = 日曜） */
  startColumn: number;
  endColumn: number;
  /** 上から何段目か（0 始まり） */
  lane: number;
  /** 前の週から続いている／次の週へ続く */
  continuesBefore: boolean;
  continuesAfter: boolean;
}

/**
 * 1 週分の帯を並べる。重ならないように段を割り当てる。
 * 早く始まるもの → 長いもの → 並び順の順に、空いている一番上の段に置く。
 * nameColumns は、名前を帯の右の外に出すときに、名前がふさぐ列の数（出さなければ 0）
 */
export function layoutWeek(
  week: readonly DateOnly[],
  tasks: readonly Task[],
  nameColumns: (task: Task) => number = () => 0,
): WeekSegment[] {
  const first = week[0];
  const last = week[week.length - 1];
  if (first === undefined || last === undefined) return [];

  const items = tasks
    .map((task) => ({ task, span: taskSpan(task) }))
    .filter(
      (item): item is { task: Task; span: { start: DateOnly; end: DateOnly } } =>
        item.span !== null && item.span.start <= last && item.span.end >= first,
    )
    .sort(
      (a, b) =>
        (a.span.start < b.span.start ? -1 : a.span.start > b.span.start ? 1 : 0) ||
        (a.span.end > b.span.end ? -1 : a.span.end < b.span.end ? 1 : 0) ||
        a.task.order - b.task.order,
    );

  const lanes: number[] = []; // 段ごとの、使っている最後の列
  return items.map(({ task, span }) => {
    const start = span.start < first ? first : span.start;
    const end = span.end > last ? last : span.end;
    const startColumn = week.indexOf(start);
    const endColumn = week.indexOf(end);
    const usedTo = endColumn + nameColumns(task);
    let lane = lanes.findIndex((used) => used < startColumn);
    if (lane === -1) {
      lane = lanes.length;
      lanes.push(usedTo);
    } else {
      lanes[lane] = usedTo;
    }
    return {
      task,
      startColumn,
      endColumn,
      lane,
      continuesBefore: span.start < first,
      continuesAfter: span.end > last,
    };
  });
}

/** 帯を to の日へ動かしたときの新しい日付（期間の長さは保つ）。from は掴んだ日 */
export function moveTaskDates(
  task: Task,
  from: DateOnly,
  to: DateOnly,
): Pick<Task, 'dueDate' | 'startDate'> {
  const delta = differenceInCalendarDays(parseDateOnly(to), parseDateOnly(from));
  const shift = (value: DateOnly | null) =>
    value === null ? null : toDateOnly(addDays(parseDateOnly(value), delta));
  return { dueDate: shift(task.dueDate), startDate: shift(task.startDate) };
}

/** カレンダーに出ないタスク（期日も開始日もない） */
export function undatedTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => taskSpan(task) === null);
}

/** 何日かにまたがる帯にするもの（予定・タスクなど。key は帯ごとに重ならない値） */
export interface SpanInput<T> {
  key: string;
  item: T;
  start: DateOnly;
  end: DateOnly;
}

/** 並べた日（1 週・週の表示の日々）の中の帯 1 本 */
export interface SpanLayout<T> {
  key: string;
  item: T;
  /** 並べた日の中の列（0 始まり） */
  startColumn: number;
  endColumn: number;
  /** 上から何段目か（0 始まり） */
  lane: number;
  /** 前から続いている／後ろへ続く */
  continuesBefore: boolean;
  continuesAfter: boolean;
}

/**
 * 並べた日の中に、何日かにまたがる帯を重ならないように段を割り当てて置く（2026-12-17）。
 * 早く始まるもの → 長いものの順に、空いている一番上の段に置く。並べた日に重ならないものは出さない
 */
export function layoutSpans<T>(
  days: readonly DateOnly[],
  inputs: readonly SpanInput<T>[],
): SpanLayout<T>[] {
  const first = days[0];
  const last = days[days.length - 1];
  if (first === undefined || last === undefined) return [];
  const items = inputs
    .filter((input) => input.start <= last && input.end >= first)
    .sort(
      (a, b) =>
        (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) ||
        (a.end > b.end ? -1 : a.end < b.end ? 1 : 0),
    );
  const lanes: number[] = []; // 段ごとの、使っている最後の列
  return items.map((input) => {
    const startColumn = input.start < first ? 0 : days.indexOf(input.start);
    const endColumn = input.end > last ? days.length - 1 : days.indexOf(input.end);
    let lane = lanes.findIndex((used) => used < startColumn);
    if (lane === -1) {
      lane = lanes.length;
      lanes.push(endColumn);
    } else {
      lanes[lane] = endColumn;
    }
    return {
      key: input.key,
      item: input.item,
      startColumn,
      endColumn,
      lane,
      continuesBefore: input.start < first,
      continuesAfter: input.end > last,
    };
  });
}
