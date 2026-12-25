import { combineDateTime, parseDateOnly } from '../lib/date';
import { DomainError } from './errors';
import { descendantIds } from './hierarchy';
import { sortByOrder } from './order';
import { defaultStatusId, isTaskDone } from './task';
import type { ID, StatusDef, Task } from './types';

/** 「完了」にするときに使うステータス：カテゴリ「完了」の並び順の先頭 */
export function doneStatusId(statuses: readonly StatusDef[]): ID {
  const status = sortByOrder(statuses).find((s) => s.category === 'done');
  if (!status) {
    throw new DomainError('not-found', '種類が「完了」のステータスがありません');
  }
  return status.id;
}

/** チェックボックスで完了／未完了を切り替えるときの移し先のステータス */
export function statusIdForCompletion(statuses: readonly StatusDef[], done: boolean): ID {
  return done ? doneStatusId(statuses) : defaultStatusId(statuses);
}

/** 親を完了にすると一緒に完了になる、まだ終わっていないサブタスク（孫以下も） */
export function unfinishedDescendants(
  parentId: ID,
  tasks: readonly Task[],
  statuses: readonly StatusDef[],
): Task[] {
  const ids = new Set(descendantIds(parentId, tasks));
  return tasks.filter((task) => ids.has(task.id) && !isTaskDone(task, statuses));
}

/**
 * 期限切れか。完了しているタスクは期限切れにしない。
 * 時刻があればその時刻を過ぎたら、日付だけならその日が終わったら期限切れ。
 */
export function isOverdue(task: Task, statuses: readonly StatusDef[], now: Date): boolean {
  if (task.dueDate === null || isTaskDone(task, statuses)) return false;
  if (task.dueTime !== null) {
    return now.getTime() > combineDateTime(task.dueDate, task.dueTime).getTime();
  }
  const dueDay = parseDateOnly(task.dueDate);
  const endOfDueDay = new Date(dueDay.getFullYear(), dueDay.getMonth(), dueDay.getDate() + 1);
  return now.getTime() >= endOfDueDay.getTime();
}

/**
 * 完了していないタスクだけにする（「すべてのタスク」とプロジェクトの画面）。
 * ただし、表示している親のサブタスクは、完了していても残す（親の中で進み具合が見えるように）
 */
export function withoutDoneTasks(tasks: readonly Task[], statuses: readonly StatusDef[]): Task[] {
  const shown = new Set(tasks.filter((task) => !isTaskDone(task, statuses)).map((t) => t.id));
  // 完了したサブタスクを、親が表示されていれば加える（孫以下のために、増えなくなるまで繰り返す）
  let added = true;
  while (added) {
    added = false;
    for (const task of tasks) {
      if (!shown.has(task.id) && task.parentId !== null && shown.has(task.parentId)) {
        shown.add(task.id);
        added = true;
      }
    }
  }
  return tasks.filter((task) => shown.has(task.id));
}
