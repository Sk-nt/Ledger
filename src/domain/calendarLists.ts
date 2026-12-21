import { autoColorOf } from './taskColor';
import {
  COLOR_TOKENS,
  type CalendarEvent,
  type CalendarList,
  type ColorToken,
  type ColorValue,
  type ID,
  type Task,
} from './types';

/** はじめからある「メイン」のリスト。どの端末でも同じ id にして、同期で 2 つにならないようにする */
export const MAIN_LIST_ID = 'main';

export const MAIN_LIST: CalendarList = {
  id: MAIN_LIST_ID,
  name: 'メイン',
  color: 'blue',
  order: 0,
  createdAt: '1970-01-01T00:00:00.000Z',
  updatedAt: '1970-01-01T00:00:00.000Z',
};

/** 予定のリスト（決めていなければメイン） */
export function eventListId(event: Pick<CalendarEvent, 'listId'>): ID {
  return event.listId ?? MAIN_LIST_ID;
}

/** タスクのリスト（決めていなければメイン） */
export function taskListId(task: Pick<Task, 'calendarListId'>): ID {
  return task.calendarListId ?? MAIN_LIST_ID;
}

/**
 * 予定の色：予定ごとに決めていればその色、なければ（自動）予定ごとに決まった色（タスクと同じ決め方。
 * 2026-12-17 の依頼で、リストの色から変えた。リストの色はサイドパネルのリストの印に使う）
 */
export function eventColor(event: Pick<CalendarEvent, 'id' | 'color'>): ColorValue {
  return event.color ?? autoColorOf(event.id);
}

/** 消えたリストを指していたら、メインとして扱う */
export function knownListId(id: ID, lists: readonly CalendarList[]): ID {
  return lists.some((list) => list.id === id) ? id : MAIN_LIST_ID;
}

/** 隠したリストの予定を除く（消えたリストのものはメインとして扱う） */
export function shownEvents<T extends Pick<CalendarEvent, 'listId'>>(
  events: readonly T[],
  lists: readonly CalendarList[],
  hidden: readonly ID[],
): readonly T[] {
  if (hidden.length === 0) return events;
  return events.filter((event) => !hidden.includes(knownListId(eventListId(event), lists)));
}

/** 隠したリストのタスクを除く（カレンダーだけで使う。タスクの画面には効かない） */
export function shownTasks<T extends Pick<Task, 'calendarListId'>>(
  tasks: readonly T[],
  lists: readonly CalendarList[],
  hidden: readonly ID[],
): readonly T[] {
  if (hidden.length === 0) return tasks;
  return tasks.filter((task) => !hidden.includes(knownListId(taskListId(task), lists)));
}

/** 新しいリストの色：まだ使っていない色（灰色以外）を順に選ぶ */
export function nextListColor(lists: readonly CalendarList[]): ColorToken {
  const candidates = COLOR_TOKENS.filter((color) => color !== 'gray' && color !== 'black');
  const used = new Set(lists.map((list) => list.color));
  return (
    candidates.find((color) => !used.has(color)) ??
    candidates[lists.length % candidates.length] ??
    'gray'
  );
}
