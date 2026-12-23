import { DomainError } from '../../domain/errors';
import { PARENT_CHECK_MESSAGES, checkParent, descendantIds } from '../../domain/hierarchy';
import { nextOrder, sortByOrder } from '../../domain/order';
import { nextDateRuleDate } from '../../domain/dateRule';
import { nextDueDate, shiftStartDate } from '../../domain/recurrence';
import { CALENDAR_SETTINGS_ID, DEFAULT_CALENDAR_SETTINGS } from '../../domain/workdays';
import { applyTaskPatch, buildTask, isTaskDone } from '../../domain/task';
import type { DateOnly, ID, StatusDef, Task } from '../../domain/types';
import { toDateOnly } from '../../lib/date';
import type { TaskRepository } from '../repositories';
import type { KinariDB } from './db';
import { subscribeQuery, timestamp, type RepositoryDeps } from './shared';

function notFound(): DomainError {
  return new DomainError('not-found', 'タスクが見つかりません');
}

/** parentId の下に taskId（新規なら null）を置けるかを確かめ、だめならエラーにする */
function assertValidParent(tasks: readonly Task[], taskId: ID | null, parentId: ID): void {
  const parent = tasks.find((task) => task.id === parentId);
  if (parent?.deletedAt !== null) {
    throw new DomainError('not-found', PARENT_CHECK_MESSAGES['not-found']);
  }
  const result = checkParent(tasks, taskId, parentId);
  if (!result.ok) {
    throw new DomainError('invalid-parent', PARENT_CHECK_MESSAGES[result.reason]);
  }
}

export function createTaskRepository(db: KinariDB, deps: RepositoryDeps): TaskRepository {
  async function listActive(): Promise<Task[]> {
    const tasks = await db.tasks.toArray();
    // 書き出しで「まだ決めていないもの」は、ここで外す（画面ごとに外すと漏れるため）
    return sortByOrder(
      tasks.filter((task) => task.deletedAt === null && task.undecidedAt == null),
    );
  }

  async function listUndecided(): Promise<Task[]> {
    const tasks = await db.tasks.toArray();
    return sortByOrder(
      tasks.filter((task) => task.deletedAt === null && task.undecidedAt != null),
    );
  }

  async function listDeleted(): Promise<Task[]> {
    const tasks = await db.tasks.toArray();
    return tasks
      .filter((task) => task.deletedAt !== null)
      .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  }

  /**
   * 繰り返しタスクを完了にしたとき：次回分を新しく作り、繰り返しのルールをそちらへ移す
   * （完了したタスクは履歴として残る）。完了したタスクを返す
   */
  async function createNextOccurrence(done: Task, statuses: readonly StatusDef[]): Promise<Task> {
    if ((done.recurrence === null && done.dateRule == null) || done.dueDate === null) return done;
    const tasks = await db.tasks.toArray();
    const today = toDateOnly(deps.now());
    let dueDate: DateOnly | null;
    if (done.dateRule != null) {
      // 日付のルール（式など）は、営業日・休みの設定を使って次の日を探す
      const settings =
        (await db.calendarSettings.get(CALENDAR_SETTINGS_ID)) ?? DEFAULT_CALENDAR_SETTINGS;
      dueDate = nextDateRuleDate(done.dateRule, done.dueDate, today, settings);
    } else if (done.recurrence !== null) {
      dueDate = nextDueDate(done.recurrence, done.dueDate, today);
    } else {
      dueDate = null;
    }
    if (dueDate === null) return done;
    const following = buildTask(
      {
        title: done.title,
        dueDate,
        dueTime: done.dueTime,
        startDate: shiftStartDate(done.startDate, done.dueDate, dueDate),
        startTime: done.startTime,
        tagIds: done.tagIds,
        projectId: done.projectId,
        parentId: done.parentId,
        body: done.body,
        recurrence: done.recurrence,
        dateRule: done.dateRule ?? null,
        recurrenceSourceId: done.id,
        color: done.color,
        calendarListId: done.calendarListId ?? null,
        reminders: done.reminders ?? null,
      },
      { id: deps.createId(), now: timestamp(deps), order: nextOrder(tasks), statuses },
    );
    await db.tasks.add(following);
    return { ...done, recurrence: null, dateRule: null };
  }

  /**
   * 完了を取り消したとき：作った次回分がまだ手つかずなら消して、ルールを戻す
   * （次回分を編集・完了していたら、そちらを残す）
   */
  async function withdrawNextOccurrence(
    undone: Task,
    statuses: readonly StatusDef[],
  ): Promise<Task> {
    if (undone.recurrence !== null || undone.dateRule != null) return undone;
    const following = await db.tasks.filter((t) => t.recurrenceSourceId === undone.id).first();
    if (
      following?.deletedAt !== null ||
      following.createdAt !== following.updatedAt ||
      isTaskDone(following, statuses)
    ) {
      return undone;
    }
    await db.tasks.delete(following.id);
    return {
      ...undone,
      recurrence: following.recurrence,
      dateRule: following.dateRule ?? null,
    };
  }

  /**
   * 親を完了にしたとき：まだ終わっていないサブタスク（孫以下も）を、親と同じ完了のステータスにする。
   * 完了を取り消しても、サブタスクは完了のまま残す（どれを戻すか決められないため）
   */
  async function completeDescendants(parent: Task, statuses: readonly StatusDef[]): Promise<void> {
    const tasks = await db.tasks.toArray();
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const now = timestamp(deps);
    for (const childId of descendantIds(parent.id, tasks)) {
      const child = byId.get(childId);
      if (child?.deletedAt !== null || isTaskDone(child, statuses)) continue;
      const done = applyTaskPatch(child, { statusId: parent.statusId }, statuses, now);
      await db.tasks.put(await createNextOccurrence(done, statuses));
    }
  }

  return {
    list: listActive,

    listUndecided,

    listDeleted,

    get(id) {
      return db.tasks.get(id);
    },

    create(input) {
      return db.transaction('rw', db.tasks, db.statuses, async () => {
        const [tasks, statuses] = await Promise.all([db.tasks.toArray(), db.statuses.toArray()]);
        if (input.parentId != null) {
          assertValidParent(tasks, null, input.parentId);
        }
        const task = buildTask(input, {
          id: deps.createId(),
          now: timestamp(deps),
          order: nextOrder(tasks),
          statuses,
        });
        await db.tasks.add(task);
        return task;
      });
    },

    update(id, patch) {
      // 完了で次回を作るとき、日付のルールなら営業日・休みの設定も読む
      return db.transaction('rw', db.tasks, db.statuses, db.calendarSettings, async () => {
        const task = await db.tasks.get(id);
        if (task?.deletedAt !== null) throw notFound();
        if (patch.parentId != null && patch.parentId !== task.parentId) {
          assertValidParent(await db.tasks.toArray(), id, patch.parentId);
        }
        const statuses = await db.statuses.toArray();
        let next = applyTaskPatch(task, patch, statuses, timestamp(deps));
        const wasDone = isTaskDone(task, statuses);
        const isDone = isTaskDone(next, statuses);
        if (!wasDone && isDone) {
          next = await createNextOccurrence(next, statuses);
          await completeDescendants(next, statuses);
        } else if (wasDone && !isDone) {
          next = await withdrawNextOccurrence(next, statuses);
        }
        await db.tasks.put(next);
        return next;
      });
    },

    softDelete(id) {
      return db.transaction('rw', db.tasks, async () => {
        const tasks = await db.tasks.toArray();
        const byId = new Map(tasks.map((task) => [task.id, task]));
        const target = byId.get(id);
        if (target?.deletedAt !== null) throw notFound();
        const ids = [id, ...descendantIds(id, tasks)].filter(
          (taskId) => byId.get(taskId)?.deletedAt === null,
        );
        await db.tasks
          .where('id')
          .anyOf(ids)
          .modify({ deletedAt: timestamp(deps) });
        return ids;
      });
    },

    softDeleteMany(ids) {
      // 全部のタスクを読むのは 1 回だけにして、1 回の書き込みでまとめて入れる
      return db.transaction('rw', db.tasks, async () => {
        const tasks = await db.tasks.toArray();
        const byId = new Map(tasks.map((task) => [task.id, task]));
        const removed = new Set<ID>();
        for (const id of ids) {
          if (removed.has(id) || byId.get(id)?.deletedAt !== null) continue;
          for (const taskId of [id, ...descendantIds(id, tasks)]) {
            if (byId.get(taskId)?.deletedAt === null) removed.add(taskId);
          }
        }
        const all = [...removed];
        if (all.length > 0) {
          await db.tasks
            .where('id')
            .anyOf(all)
            .modify({ deletedAt: timestamp(deps) });
        }
        return all;
      });
    },

    restore(ids) {
      return db.transaction('rw', db.tasks, async () => {
        const tasks = await db.tasks.toArray();
        const byId = new Map(tasks.map((task) => [task.id, task]));
        const toRestore = new Set<ID>();
        for (const id of ids) {
          // ゴミ箱にある祖先もたどって戻す（親がゴミ箱のままだとサブタスクが迷子になるため）
          let current = byId.get(id);
          while (current?.deletedAt != null && !toRestore.has(current.id)) {
            toRestore.add(current.id);
            current = current.parentId === null ? undefined : byId.get(current.parentId);
          }
        }
        const restored = [...toRestore];
        await db.tasks.where('id').anyOf(restored).modify({ deletedAt: null });
        return restored;
      });
    },

    purgeDeleted(deletedBefore) {
      // deletedAt が null のタスクは索引に入らないので、ゴミ箱のタスクだけが対象になる
      return db.tasks.where('deletedAt').below(deletedBefore.toISOString()).delete();
    },

    purge(ids) {
      return db.transaction('rw', db.tasks, async () => {
        const tasks = await db.tasks.toArray();
        const byId = new Map(tasks.map((task) => [task.id, task]));
        const targets = new Set<ID>();
        for (const id of ids) {
          if (byId.get(id)?.deletedAt == null) continue;
          targets.add(id);
          for (const childId of descendantIds(id, tasks)) {
            if (byId.get(childId)?.deletedAt != null) targets.add(childId);
          }
        }
        await db.tasks.bulkDelete([...targets]);
        return targets.size;
      });
    },

    subscribe(listener, onError) {
      return subscribeQuery(listActive, listener, onError);
    },

    subscribeUndecided(listener, onError) {
      return subscribeQuery(listUndecided, listener, onError);
    },

    subscribeDeleted(listener, onError) {
      return subscribeQuery(listDeleted, listener, onError);
    },
  };
}
