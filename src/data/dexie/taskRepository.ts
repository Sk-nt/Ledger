import { DomainError } from '../../domain/errors';
import { PARENT_CHECK_MESSAGES, checkParent, descendantIds } from '../../domain/hierarchy';
import { ORDER_STEP, nextOrder, sortByOrder } from '../../domain/order';
import { nextDateRuleDate } from '../../domain/dateRule';
import { nextDueDate, shiftStartDate } from '../../domain/recurrence';
import { CALENDAR_SETTINGS_ID, DEFAULT_CALENDAR_SETTINGS } from '../../domain/workdays';
import { applyTaskPatch, buildTask, isTaskDone } from '../../domain/task';
import type { DateOnly, ID, StatusDef, Task } from '../../domain/types';
import { toDateOnly } from '../../lib/date';
import { derivedId } from '../../lib/id';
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
    // Inbox で「まだ決めていないもの」は、ここで外す（画面ごとに外すと漏れるため）
    return sortByOrder(tasks.filter((task) => task.deletedAt === null && task.undecidedAt == null));
  }

  async function listUndecided(): Promise<Task[]> {
    const tasks = await db.tasks.toArray();
    return sortByOrder(tasks.filter((task) => task.deletedAt === null && task.undecidedAt != null));
  }

  async function listDeleted(): Promise<Task[]> {
    const tasks = await db.tasks.toArray();
    return tasks
      .filter((task) => task.deletedAt !== null)
      .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  }

  /**
   * 繰り返しタスクを完了にしたとき：次回分を新しく作り、繰り返しのルールをそちらへ移す
   * （完了したタスクは履歴として残る）。サブタスクは手順として次回分にも写す（2026-12-25）。
   * 次回分の ID は、元の ID から決める。2 台で別々に完了にしても、同期したときに 1 つになるように。
   * copied には写した元の ID を入れる。写した手順の繰り返しは次回分の側にあるので、重ねて作らない。
   * 完了したタスクを返す
   */
  async function createNextOccurrence(
    done: Task,
    statuses: readonly StatusDef[],
    copied: Set<ID>,
  ): Promise<Task> {
    const finished: Task = { ...done, recurrence: null, dateRule: null };
    if (copied.has(done.id)) return finished;
    if ((done.recurrence === null && done.dateRule == null) || done.dueDate === null) return done;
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
    const nextDue = dueDate;
    const previousDue = done.dueDate;
    const tasks = await db.tasks.toArray();
    const now = timestamp(deps);
    let order = nextOrder(tasks);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    /** 元から決まる ID。前に作った次回分が残っているとき（完了を取り消して、また完了にした）は、新しい ID */
    const nextId = (...sources: ID[]): ID => {
      const id = derivedId(...sources);
      return byId.has(id) ? deps.createId() : id;
    };
    /** 日付を同じだけずらした、未完了の写し */
    const carryOver = (task: Task, id: ID, parentId: ID | null): Task => {
      const next = buildTask(
        {
          title: task.title,
          dueDate: shiftStartDate(task.dueDate, previousDue, nextDue),
          dueTime: task.dueTime,
          startDate: shiftStartDate(task.startDate, previousDue, nextDue),
          startTime: task.startTime,
          tagIds: task.tagIds,
          projectId: task.projectId,
          parentId,
          body: task.body,
          recurrence: task.recurrence,
          dateRule: task.dateRule ?? null,
          recurrenceSourceId: task.id,
          color: task.color,
          calendarListId: task.calendarListId ?? null,
          reminders: task.reminders ?? null,
        },
        { id, now, order, statuses },
      );
      order += ORDER_STEP;
      return next;
    };

    const following = carryOver(done, nextId(done.id), done.parentId);
    const active = sortByOrder(tasks.filter((task) => task.deletedAt === null));
    // 手順そのものにも繰り返しがあり、もう次の回ができているものは、新しい方だけを写す。
    // 新しい方をゴミ箱に入れていたら（やめた手順なので）、前の回も写さない
    const replaced = new Set(
      tasks
        .filter(
          (task) =>
            task.recurrenceSourceId !== null &&
            byId.get(task.recurrenceSourceId)?.parentId === task.parentId,
        )
        .map((task) => task.recurrenceSourceId),
    );
    const newIds = new Map([[done.id, following.id]]);
    const steps: Task[] = [];
    // 親が先に来る順なので、写した親の ID がいつも先に決まっている（写さない手順の下も写さない）
    for (const id of descendantIds(done.id, active)) {
      const step = byId.get(id);
      const parentId = step?.parentId == null ? undefined : newIds.get(step.parentId);
      if (!step || parentId === undefined || replaced.has(id)) continue;
      const next = carryOver(step, nextId(following.id, id), parentId);
      newIds.set(id, next.id);
      copied.add(id);
      steps.push(next);
    }
    await db.tasks.bulkAdd([following, ...steps]);
    return finished;
  }

  /**
   * 完了を取り消したとき：作った次回分がまだ手つかずなら、写した手順ごと消して、ルールを戻す。
   * 次回分か手順のどれかを編集・完了・削除していたり、手順を足していたりしたら、そちらを残す
   */
  async function withdrawNextOccurrence(
    undone: Task,
    statuses: readonly StatusDef[],
  ): Promise<Task> {
    if (undone.recurrence !== null || undone.dateRule != null) return undone;
    const tasks = await db.tasks.toArray();
    // 親と一緒に写した手順も、元の ID を recurrenceSourceId に持つ。そちらは親が違うので外れる
    const following = tasks.find(
      (task) => task.recurrenceSourceId === undone.id && task.parentId === undone.parentId,
    );
    if (!following) return undone;
    const ids = new Set(descendantIds(following.id, tasks));
    const steps = tasks.filter((task) => ids.has(task.id));
    const untouched = (task: Task) =>
      task.deletedAt === null &&
      task.createdAt === task.updatedAt &&
      task.recurrenceSourceId !== null &&
      !isTaskDone(task, statuses);
    if (![following, ...steps].every(untouched)) return undone;
    await db.tasks.bulkDelete([following.id, ...ids]);
    // 手順の繰り返しも、写した方から元へ戻す
    for (const { recurrenceSourceId, recurrence, dateRule = null } of steps) {
      if (recurrenceSourceId === null || (recurrence === null && dateRule === null)) continue;
      await db.tasks.update(recurrenceSourceId, { recurrence, dateRule });
    }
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
  async function completeDescendants(
    parent: Task,
    statuses: readonly StatusDef[],
    copied: Set<ID>,
  ): Promise<void> {
    const tasks = await db.tasks.toArray();
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const now = timestamp(deps);
    for (const childId of descendantIds(parent.id, tasks)) {
      const child = byId.get(childId);
      if (child?.deletedAt !== null) continue;
      if (isTaskDone(child, statuses)) {
        // 前に取り消したときに戻した繰り返しが残っていれば外す（次回分の側に写したので、重ならないように）
        if (copied.has(childId) && (child.recurrence !== null || child.dateRule != null)) {
          await db.tasks.put({ ...child, recurrence: null, dateRule: null });
        }
        continue;
      }
      const done = applyTaskPatch(child, { statusId: parent.statusId }, statuses, now);
      await db.tasks.put(await createNextOccurrence(done, statuses, copied));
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
          const copied = new Set<ID>();
          next = await createNextOccurrence(next, statuses, copied);
          await completeDescendants(next, statuses, copied);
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
