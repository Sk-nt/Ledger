import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import {
  applyTaskPatch,
  buildTask,
  defaultStatusId,
  isTaskDone,
  resolveCompletedAt,
  type TaskPatch,
} from './task';
import type { StatusDef, Task } from './types';

const statuses: StatusDef[] = [
  { id: 'doing', name: '進行中', color: 'blue', category: 'in_progress', order: 2048 },
  { id: 'todo', name: '未着手', color: 'gray', category: 'todo', order: 1024 },
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 3072 },
  { id: 'archived', name: 'アーカイブ', color: 'brown', category: 'done', order: 4096 },
];

const T1 = '2026-12-01T00:00:00.000Z';
const T2 = '2026-12-02T00:00:00.000Z';
const T3 = '2026-12-03T00:00:00.000Z';

function newTask(overrides: Partial<Parameters<typeof buildTask>[0]> = {}): Task {
  return buildTask(
    { title: '牛乳を買う', ...overrides },
    { id: 'task-1', now: T1, order: 1024, statuses },
  );
}

function patch(task: Task, value: TaskPatch, now = T2): Task {
  return applyTaskPatch(task, value, statuses, now);
}

describe('defaultStatusId', () => {
  it('並び順の先頭の「未着手」カテゴリを選ぶ', () => {
    expect(defaultStatusId(statuses)).toBe('todo');
  });

  it('「未着手」カテゴリがなければ並び順の先頭', () => {
    expect(defaultStatusId(statuses.filter((s) => s.category !== 'todo'))).toBe('doing');
  });

  it('ステータスが 1 つもなければエラー', () => {
    expect(() => defaultStatusId([])).toThrow(DomainError);
  });
});

describe('buildTask', () => {
  it('省略した項目は既定値になる', () => {
    const task = newTask();
    expect(task).toEqual<Task>({
      id: 'task-1',
      title: '牛乳を買う',
      statusId: 'todo',
      dueDate: null,
      dueTime: null,
      startDate: null,
      startTime: null,
      tagIds: [],
      projectId: null,
      parentId: null,
      body: '',
      order: 1024,
      createdAt: T1,
      updatedAt: T1,
      completedAt: null,
      deletedAt: null,
      recurrence: null,
      dateRule: null,
      reminders: null,
      undecidedAt: null,
      askOn: null,
      recurrenceSourceId: null,
      inbox: false,
      color: null,
      colorFollows: true,
      calendarListId: null,
    });
  });

  it('期日を付けると、まだ決めていない印は外れる', () => {
    const task = newTask({ undecidedAt: T1 });
    expect(task.undecidedAt).toBe(T1);
    expect(newTask({ undecidedAt: T1, dueDate: '2026-12-25' }).undecidedAt).toBeNull();
  });

  it('次に聞く日は、まだ決めていない間だけ残る', () => {
    const waiting = newTask({ undecidedAt: T1, askOn: '2027-01-01' });
    expect(waiting.askOn).toBe('2027-01-01');
    expect(newTask({ askOn: '2027-01-01' }).askOn).toBeNull();
    expect(patch(waiting, { dueDate: '2026-12-25' }).askOn).toBeNull();
    expect(patch(waiting, { title: '別の名前' }).askOn).toBe('2027-01-01');
  });

  it('タイトルの前後の空白を除く', () => {
    expect(newTask({ title: '  牛乳を買う \n' }).title).toBe('牛乳を買う');
  });

  it('最初から完了ステータスなら completedAt を入れる', () => {
    expect(newTask({ statusId: 'done' }).completedAt).toBe(T1);
  });

  it('同じタグの重複は 1 つにまとめる', () => {
    expect(newTask({ tagIds: ['a', 'b', 'a'] }).tagIds).toEqual(['a', 'b']);
  });

  it('存在しないステータスはエラー', () => {
    expect(() => newTask({ statusId: 'missing' })).toThrow('ステータスが見つかりません');
  });

  it.each([
    ['存在しない日付', { dueDate: '2026-02-30' }],
    ['形式が違う日付', { dueDate: '2026/12/01' }],
    ['形式が違う時刻', { dueDate: '2026-12-01', dueTime: '9:00' }],
    ['24 時以降の時刻', { dueDate: '2026-12-01', dueTime: '24:00' }],
  ])('不正な値はエラー（%s）', (_label, overrides) => {
    expect(() => newTask(overrides)).toThrow(DomainError);
  });

  it('日付がないのに時刻だけあれば、時刻を消す', () => {
    const task = newTask({ dueDate: null, dueTime: '09:00', startTime: '10:00' });
    expect(task.dueTime).toBeNull();
    expect(task.startTime).toBeNull();
  });

  it('日付と時刻の両方を持てる', () => {
    const task = newTask({ dueDate: '2026-12-24', dueTime: '18:30' });
    expect(task.dueDate).toBe('2026-12-24');
    expect(task.dueTime).toBe('18:30');
  });
});

describe('applyTaskPatch', () => {
  it('指定した項目だけを変え、updatedAt を更新する', () => {
    const task = newTask({ body: 'メモ' });
    const next = patch(task, { title: 'パンを買う' });
    expect(next.title).toBe('パンを買う');
    expect(next.body).toBe('メモ');
    expect(next.createdAt).toBe(T1);
    expect(next.updatedAt).toBe(T2);
  });

  it('null を指定すると値を消す', () => {
    const task = newTask({ dueDate: '2026-12-24', dueTime: '18:30' });
    const next = patch(task, { dueDate: null });
    expect(next.dueDate).toBeNull();
    expect(next.dueTime).toBeNull();
  });

  it('完了にすると completedAt を入れ、未完了に戻すと消す', () => {
    const done = patch(newTask(), { statusId: 'done' }, T2);
    expect(done.completedAt).toBe(T2);
    expect(isTaskDone(done, statuses)).toBe(true);

    const reopened = patch(done, { statusId: 'doing' }, T3);
    expect(reopened.completedAt).toBeNull();
    expect(isTaskDone(reopened, statuses)).toBe(false);
  });

  it('完了から別の完了ステータスに移しても completedAt は変わらない', () => {
    const done = patch(newTask(), { statusId: 'done' }, T2);
    expect(patch(done, { statusId: 'archived' }, T3).completedAt).toBe(T2);
  });

  it('完了に関係ない変更では completedAt は変わらない', () => {
    const done = patch(newTask(), { statusId: 'done' }, T2);
    expect(patch(done, { title: '別のタイトル' }, T3).completedAt).toBe(T2);
  });
});

describe('resolveCompletedAt', () => {
  it.each([
    ['未完了 → 完了', null, 'todo', 'done', T3],
    ['完了 → 完了', T1, 'done', 'done', T1],
    ['完了 → 未完了', T1, 'done', 'in_progress', null],
    ['未完了 → 未完了', null, 'todo', 'on_hold', null],
  ] as const)('%s', (_label, previous, previousCategory, nextCategory, expected) => {
    expect(resolveCompletedAt(previous, previousCategory, nextCategory, T3)).toBe(expected);
  });
});
