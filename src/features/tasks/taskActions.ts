import type { Repositories } from '../../data/repositories';
import { isDomainError } from '../../domain/errors';
import { statusIdForCompletion, unfinishedDescendants } from '../../domain/completion';
import { descendantIds } from '../../domain/hierarchy';
import { postponedDueDate } from '../../domain/postpone';
import { shortDateLabel } from '../../domain/recurrence';
import { isTaskDone, type TaskPatch } from '../../domain/task';
import type { DateOnly, StatusDef, Task } from '../../domain/types';
import { takeSnapshotBefore } from '../../state/snapshots';
import type { ID } from '../../lib/id';
import { dismissToast, showToast, showUndoToast } from '../../state/toastStore';

function displayTitle(task: Task): string {
  return task.title === '' ? '無題' : task.title;
}

/** 失敗したら、利用者に伝わる言葉でトーストを出す */
export function reportActionError(error: unknown, fallback: string): void {
  console.error(error);
  showToast({ message: isDomainError(error) ? error.message : fallback, tone: 'error' });
}

/** ゴミ箱に入れて、「元に戻す」トーストを出す */
export async function deleteTaskWithUndo(repositories: Repositories, task: Task): Promise<void> {
  try {
    const ids = await repositories.tasks.softDelete(task.id);
    const suffix = ids.length > 1 ? `（サブタスク ${String(ids.length - 1)} 件も含む）` : '';
    showUndoToast(`「${displayTitle(task)}」を削除しました${suffix}`, async () => {
      await repositories.tasks.restore(ids);
    });
  } catch (error: unknown) {
    reportActionError(error, '削除できませんでした。もう一度お試しください');
  }
}

/** 選んだタスクをまとめてゴミ箱に入れて、「元に戻す」トーストを出す（1 件なら名前を出す） */
export async function deleteTasksWithUndo(
  repositories: Repositories,
  tasks: readonly Task[],
): Promise<void> {
  const [first] = tasks;
  if (first === undefined) return;
  if (tasks.length === 1) {
    await deleteTaskWithUndo(repositories, first);
    return;
  }
  try {
    const ids = await repositories.tasks.softDeleteMany(tasks.map((task) => task.id));
    showUndoToast(`${String(tasks.length)} 件を削除しました`, async () => {
      await repositories.tasks.restore(ids);
    });
  } catch (error: unknown) {
    reportActionError(error, '削除できませんでした。もう一度お試しください');
  }
}

/**
 * 完了したタスクをまとめてゴミ箱に入れ、「元に戻す」トーストを出す（2026-12-21 の依頼）。
 * サブタスクも一緒に入る。1 回の書き込みでまとめて入れる（途中までだけ消えることはない）。
 * 失敗したら例外を投げる（確認の小窓にエラーを出す）
 */
export async function deleteDoneTasksWithUndo(
  repositories: Repositories,
  tasks: readonly Task[],
): Promise<void> {
  await takeSnapshotBefore(repositories, 'beforeDelete');
  const ids = await repositories.tasks.softDeleteMany(tasks.map((task) => task.id));
  if (ids.length === 0) return;
  showUndoToast(`完了したタスク ${String(tasks.length)} 件を削除しました`, async () => {
    await repositories.tasks.restore(ids);
  });
}

/**
 * 繰り返しタスクを完了にして次回分ができたら、その日付と、写した手順（サブタスク）の数を知らせる。
 * 出した知らせの ID を返す（出さなければ null）
 */
export async function announceNextOccurrence(
  repositories: Repositories,
  updated: Task,
): Promise<ID | null> {
  if (updated.completedAt === null) return null;
  const completedAt = updated.completedAt;
  const tasks = await repositories.tasks.list();
  const following = tasks.find(
    (task) => task.recurrenceSourceId === updated.id && task.createdAt >= completedAt,
  );
  if (following?.dueDate == null) return null;
  const steps = descendantIds(following.id, tasks).length;
  const suffix = steps > 0 ? `・手順 ${String(steps)} 件` : '';
  return showToast({
    message: `次回分を作りました（${shortDateLabel(following.dueDate)}${suffix}）`,
  });
}

/**
 * 項目を保存し、終わるまで待つ（2026-12-21）。失敗したら例外を投げる。
 * 編集の小窓で、保存できたら閉じ、できなければ小窓の中にエラーを出して入力を残すために使う
 */
export async function saveTaskPatchOrThrow(
  repositories: Repositories,
  id: Task['id'],
  patch: TaskPatch,
): Promise<void> {
  const updated = await repositories.tasks.update(id, patch);
  if (patch.statusId !== undefined) {
    // 次回分のお知らせは、出せなくても保存はできているので、記録だけ残す
    void announceNextOccurrence(repositories, updated).catch((error: unknown) => {
      console.error(error);
    });
  }
}

/** 項目を保存する。失敗したらトーストで知らせる */
export function saveTaskPatch(
  repositories: Repositories,
  id: Task['id'],
  patch: TaskPatch,
  fallback = '保存できませんでした。もう一度お試しください',
): void {
  repositories.tasks
    .update(id, patch)
    .then(async (updated) => {
      if (patch.statusId !== undefined) await announceNextOccurrence(repositories, updated);
    })
    .catch((error: unknown) => {
      reportActionError(error, fallback);
    });
}

/**
 * 親のタスクを完了にし、「元に戻す」トーストを出す（2026-12-25）。サブタスクも一緒に完了になるので、
 * 戻すときは、このとき完了になったものだけを元のステータスへ戻す（前から完了だったものはそのまま）。
 * 繰り返しの次回分は、手を付けていなければ取り消される
 */
export async function completeTaskWithUndo(
  repositories: Repositories,
  task: Task,
  statuses: readonly StatusDef[],
): Promise<void> {
  try {
    const together = unfinishedDescendants(task.id, await repositories.tasks.list(), statuses);
    const updated = await repositories.tasks.update(task.id, {
      statusId: statusIdForCompletion(statuses, true),
    });
    // 次回分のお知らせは、出せなくても完了はできているので、記録だけ残す
    const announced = announceNextOccurrence(repositories, updated).catch((error: unknown) => {
      console.error(error);
      return null;
    });
    const suffix = together.length > 0 ? `（サブタスク ${String(together.length)} 件も含む）` : '';
    showUndoToast(
      `「${displayTitle(task)}」を完了にしました${suffix}。「完了」で見られます`,
      async () => {
        const next = await announced;
        if (next !== null) dismissToast(next);
        for (const before of [task, ...together]) {
          // 知らせが出ている間に、消したり自分で戻したりしたものには触らない
          const current = await repositories.tasks.get(before.id);
          if (current?.deletedAt !== null || !isTaskDone(current, statuses)) continue;
          await repositories.tasks.update(before.id, { statusId: before.statusId });
        }
      },
    );
    await announced;
  } catch (error: unknown) {
    reportActionError(error, '更新できませんでした。もう一度お試しください');
  }
}

/**
 * 完了・未完了を切り替えて保存する。親のタスクを完了にしたときは、「すべてのタスク」などから消えるので
 * どこへ行ったかを知らせる（サブタスクは親の中に残るので知らせない）
 */
export function setTaskDone(
  repositories: Repositories,
  task: Task,
  statuses: readonly StatusDef[],
  done: boolean,
): void {
  if (done && task.parentId === null) {
    void completeTaskWithUndo(repositories, task, statuses);
    return;
  }
  try {
    saveTaskPatch(
      repositories,
      task.id,
      { statusId: statusIdForCompletion(statuses, done) },
      '更新できませんでした。もう一度お試しください',
    );
  } catch (error: unknown) {
    reportActionError(error, '更新できませんでした。もう一度お試しください');
  }
}

/** 期日をその日に変え（何件でも）、「元に戻す」トーストを出す（Inbox の「今日やること」。2026-12-25） */
export async function moveTasksDueWithUndo(
  repositories: Repositories,
  tasks: readonly Task[],
  dueDate: DateOnly,
): Promise<void> {
  const [first] = tasks;
  if (first === undefined) return;
  const name = tasks.length === 1 ? `「${displayTitle(first)}」` : `${String(tasks.length)} 件`;
  try {
    for (const task of tasks) await repositories.tasks.update(task.id, { dueDate });
    showUndoToast(`${name}の期日を${shortDateLabel(dueDate)}にしました`, async () => {
      for (const task of tasks) {
        await repositories.tasks.update(task.id, { dueDate: task.dueDate });
      }
    });
  } catch (error: unknown) {
    reportActionError(error, '期日を変えられませんでした。もう一度お試しください');
  }
}

/** 「+1」：期日を 1 日延ばし、「元に戻す」トーストを出す */
export function postponeTask(repositories: Repositories, task: Task, now: Date): void {
  const previous = task.dueDate;
  const dueDate = postponedDueDate(previous, now);
  repositories.tasks
    .update(task.id, { dueDate })
    .then(() => {
      showUndoToast(
        `「${displayTitle(task)}」の期日を${shortDateLabel(dueDate)}にしました`,
        async () => {
          await repositories.tasks.update(
            task.id,
            previous === null ? { dueDate: null, dueTime: null } : { dueDate: previous },
          );
        },
      );
    })
    .catch((error: unknown) => {
      reportActionError(error, '期日を変えられませんでした。もう一度お試しください');
    });
}
