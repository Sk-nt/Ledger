import { describe, expect, it } from 'vitest';
import {
  doneStatusId,
  isOverdue,
  statusIdForCompletion,
  unfinishedDescendants,
  withoutDoneTasks,
} from './completion';
import { DomainError } from './errors';
import { buildTask, type NewTaskInput } from './task';
import type { StatusDef, Task } from './types';

const statuses: StatusDef[] = [
  { id: 'archived', name: 'アーカイブ', color: 'brown', category: 'done', order: 5000 },
  { id: 'todo', name: '未着手', color: 'gray', category: 'todo', order: 1000 },
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 3000 },
];

function task(input: Partial<NewTaskInput> = {}): Task {
  return buildTask(
    { title: 'テスト', ...input },
    { id: 't', now: '2026-12-01T00:00:00.000Z', order: 1, statuses },
  );
}

describe('doneStatusId / statusIdForCompletion', () => {
  it('完了にするときは、カテゴリ「完了」の並び順の先頭', () => {
    expect(doneStatusId(statuses)).toBe('done');
    expect(statusIdForCompletion(statuses, true)).toBe('done');
  });

  it('未完了に戻すときは、既定のステータス', () => {
    expect(statusIdForCompletion(statuses, false)).toBe('todo');
  });

  it('カテゴリ「完了」のステータスがなければエラー', () => {
    expect(() => doneStatusId(statuses.filter((s) => s.category !== 'done'))).toThrow(DomainError);
  });
});

describe('unfinishedDescendants', () => {
  it('孫までたどり、前から完了していたものとほかのタスクは含めない', () => {
    const tasks = [
      { ...task(), id: 'parent' },
      { ...task({ parentId: 'parent' }), id: 'child' },
      { ...task({ parentId: 'parent', statusId: 'done' }), id: 'done-child' },
      { ...task({ parentId: 'done-child' }), id: 'grandchild' },
      { ...task(), id: 'other' },
    ];
    const ids = unfinishedDescendants('parent', tasks, statuses).map((t) => t.id);
    expect(ids).toEqual(['child', 'grandchild']);
  });
});

describe('isOverdue', () => {
  // その土地の時刻で 2026 年 12 月 10 日の 15 時
  const now = new Date(2026, 11, 10, 15, 0);

  it('期日がなければ期限切れにならない', () => {
    expect(isOverdue(task(), statuses, now)).toBe(false);
  });

  it('日付だけなら、その日のうちは期限切れにならない', () => {
    expect(isOverdue(task({ dueDate: '2026-12-10' }), statuses, now)).toBe(false);
    expect(isOverdue(task({ dueDate: '2026-12-09' }), statuses, now)).toBe(true);
  });

  it('時刻があれば、その時刻を過ぎたら期限切れ', () => {
    expect(isOverdue(task({ dueDate: '2026-12-10', dueTime: '14:59' }), statuses, now)).toBe(true);
    expect(isOverdue(task({ dueDate: '2026-12-10', dueTime: '15:01' }), statuses, now)).toBe(false);
  });

  it('完了したタスクは期限切れにならない', () => {
    expect(isOverdue(task({ dueDate: '2026-12-01', statusId: 'done' }), statuses, now)).toBe(false);
  });
});

describe('withoutDoneTasks', () => {
  function item(id: string, statusId: string, parentId: string | null = null): Task {
    return { ...task({ statusId }), id, title: id, parentId };
  }

  it('完了したタスクを除き、表示している親の完了したサブタスクは残す', () => {
    const tasks = [
      item('親', 'todo'),
      item('済んだ子', 'done', '親'),
      item('済んだ孫', 'done', '済んだ子'),
      item('完了した親', 'done'),
      item('その子', 'todo', '完了した親'),
      item('その完了した子', 'done', '完了した親'),
      item('ひとつだけ完了', 'archived'),
    ];
    expect(withoutDoneTasks(tasks, statuses).map((t) => t.id)).toEqual([
      '親',
      '済んだ子',
      '済んだ孫',
      'その子',
    ]);
  });
});
