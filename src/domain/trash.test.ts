import { describe, expect, it } from 'vitest';
import type { Task } from './types';
import { TRASH_RETENTION_DAYS, daysUntilPurge, groupTrash, trashPurgeCutoff } from './trash';

function task(id: string, parentId: string | null = null): Task {
  return {
    id,
    title: id,
    statusId: 's',
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    tagIds: [],
    projectId: null,
    parentId,
    order: 0,
    body: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    completedAt: null,
    deletedAt: '2026-12-01T00:00:00.000Z',
    recurrence: null,
    recurrenceSourceId: null,
    inbox: false,
    color: null,
  };
}

describe('trashPurgeCutoff', () => {
  it(`${String(TRASH_RETENTION_DAYS)} 日前の同じ時刻を返す`, () => {
    const now = new Date('2026-12-31T12:00:00.000Z');
    expect(trashPurgeCutoff(now).toISOString()).toBe('2026-12-01T12:00:00.000Z');
  });
});

describe('daysUntilPurge', () => {
  const deletedAt = '2026-12-01T12:00:00.000Z';

  it('残り日数を切り上げで返す', () => {
    expect(daysUntilPurge(deletedAt, new Date('2026-12-01T12:00:00.000Z'))).toBe(30);
    expect(daysUntilPurge(deletedAt, new Date('2026-12-30T13:00:00.000Z'))).toBe(1);
  });

  it('時計が削除時刻より遅れていても、保存期間より長くは返さない', () => {
    expect(daysUntilPurge(deletedAt, new Date('2026-12-01T11:59:30.000Z'))).toBe(30);
  });

  it('過ぎていれば 0', () => {
    expect(daysUntilPurge(deletedAt, new Date('2027-01-05T00:00:00.000Z'))).toBe(0);
  });
});

describe('groupTrash', () => {
  it('親もゴミ箱にあるサブタスクは親の項目にまとめる', () => {
    const entries = groupTrash([task('a'), task('b', 'a'), task('c', 'b'), task('d', 'gone')]);
    expect(entries.map((e) => [e.task.id, [...e.descendantIds].sort()])).toEqual([
      ['a', ['b', 'c']],
      ['d', []],
    ]);
  });
});
