import { describe, expect, it } from 'vitest';
import { buildTaskTree, subtaskProgressMap } from './taskTree';
import type { StatusDef, Task } from './types';

const statuses: StatusDef[] = [
  { id: 'todo', name: '未着手', color: 'gray', category: 'todo', order: 1 },
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 2 },
];

function task(id: string, parentId: string | null = null, statusId = 'todo'): Task {
  return {
    id,
    title: id,
    statusId,
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    tagIds: [],
    projectId: null,
    parentId,
    body: '',
    order: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    completedAt: null,
    deletedAt: null,
    recurrence: null,
    recurrenceSourceId: null,
    inbox: false,
    color: null,
  };
}

const all = [
  task('旅行'),
  task('宿', '旅行', 'done'),
  task('切符', '旅行'),
  task('窓側の席', '切符'),
  task('請求書'),
];

function shape(rows: ReturnType<typeof buildTaskTree>) {
  return rows.map(
    (row) =>
      `${'  '.repeat(row.depth)}${row.task.id}${row.hasChildren ? (row.collapsed ? ' ▶' : ' ▼') : ''}`,
  );
}

describe('subtaskProgressMap', () => {
  it('直下の子の数と完了の数を数える', () => {
    const map = subtaskProgressMap(all, statuses);
    expect(map.get('旅行')).toEqual({ done: 1, total: 2 });
    expect(map.get('切符')).toEqual({ done: 0, total: 1 });
    expect(map.has('請求書')).toBe(false);
  });
});

describe('buildTaskTree', () => {
  const progress = subtaskProgressMap(all, statuses);

  it('親の下に子を字下げして並べる（兄弟は渡された順）', () => {
    const order = ['請求書', '切符', '旅行', '窓側の席', '宿']
      .map((id) => all.find((t) => t.id === id))
      .filter((t): t is Task => t !== undefined);
    expect(shape(buildTaskTree(order, progress, new Set()))).toEqual([
      '請求書',
      '旅行 ▼',
      '  切符 ▼',
      '    窓側の席',
      '  宿',
    ]);
  });

  it('折りたたんだ親の子孫は出さない', () => {
    expect(shape(buildTaskTree(all, progress, new Set(['旅行'])))).toEqual(['旅行 ▶', '請求書']);
  });

  it('親が一覧にない子は最上位に出す', () => {
    const filtered = all.filter((t) => t.id !== '旅行');
    expect(shape(buildTaskTree(filtered, progress, new Set()))).toEqual([
      '宿',
      '切符 ▼',
      '  窓側の席',
      '請求書',
    ]);
  });

  it('循環していても、すべてのタスクを 1 回ずつ出す', () => {
    const loop = [task('a', 'b'), task('b', 'a')];
    const rows = buildTaskTree(loop, new Map(), new Set());
    expect(rows.map((r) => r.task.id).sort()).toEqual(['a', 'b']);
  });

  it('進み具合を行に付ける', () => {
    const rows = buildTaskTree(all, progress, new Set());
    expect(rows.find((r) => r.task.id === '旅行')?.progress).toEqual({ done: 1, total: 2 });
    expect(rows.find((r) => r.task.id === '請求書')?.progress).toBeNull();
  });
});
