import { isOverdue } from './completion';
import type { QueryContext, QueryResult } from './query';
import { isTaskDone } from './task';
import type { Task } from './types';

/** あらかじめ用意された、条件の決まったビュー（「今日」「今週」はカレンダーの 1 日・週に移した） */
export type SmartViewId = 'done' | 'overdue';

export const SMART_VIEW_LABELS: Record<SmartViewId, string> = {
  overdue: '期限切れ',
  done: '完了',
};

/** 期日の早い順（同じ日なら時刻の早い順、時刻なしはその日の最後）。同じなら並び順 */
export function compareDue(a: Task, b: Task): number {
  const dateA = a.dueDate ?? '9999-12-31';
  const dateB = b.dueDate ?? '9999-12-31';
  if (dateA !== dateB) return dateA < dateB ? -1 : 1;
  const timeA = a.dueTime ?? '24:00';
  const timeB = b.dueTime ?? '24:00';
  if (timeA !== timeB) return timeA < timeB ? -1 : 1;
  return a.order - b.order;
}

function byDue(tasks: readonly Task[]): Task[] {
  return [...tasks].sort(compareDue);
}

function selectOverdue(tasks: readonly Task[], ctx: QueryContext): QueryResult {
  return {
    tasks: byDue(tasks.filter((task) => isOverdue(task, ctx.statuses, ctx.now))),
    groups: null,
  };
}

/** 完了したタスク。最近完了したものから（完了日時がないものは最後、同じなら並び順） */
function selectDone(tasks: readonly Task[], ctx: QueryContext): QueryResult {
  const done = tasks.filter((task) => isTaskDone(task, ctx.statuses));
  done.sort((a, b) => {
    const atA = a.completedAt ?? '';
    const atB = b.completedAt ?? '';
    if (atA !== atB) return atA > atB ? -1 : 1;
    return a.order - b.order;
  });
  return { tasks: done, groups: null };
}

/** スマートビューに出すタスクと見出し */
export const SMART_VIEW_SELECTORS: Record<
  SmartViewId,
  (tasks: readonly Task[], ctx: QueryContext) => QueryResult
> = {
  overdue: selectOverdue,
  done: selectDone,
};

/** サイドバーに出す件数（未完了のタスクだけ数える） */
export function countSmartView(id: SmartViewId, tasks: readonly Task[], ctx: QueryContext): number {
  return SMART_VIEW_SELECTORS[id](tasks, ctx).tasks.filter(
    (task) => !isTaskDone(task, ctx.statuses),
  ).length;
}
