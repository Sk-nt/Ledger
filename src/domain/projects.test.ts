import { describe, expect, it } from 'vitest';
import {
  activeProjects,
  countOpenTasksByProject,
  nextProjectColor,
  normalizeProjectIcon,
  tasksInProject,
} from './projects';
import type { Project, StatusDef, Task } from './types';

function project(id: string, overrides: Partial<Project> = {}): Project {
  return {
    id,
    name: id,
    color: 'blue',
    icon: '',
    archived: false,
    order: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const statuses: StatusDef[] = [
  { id: 'todo', name: '未着手', color: 'gray', category: 'todo', order: 1 },
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 2 },
];

function task(id: string, projectId: string | null, statusId = 'todo'): Task {
  return {
    id,
    title: id,
    statusId,
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    tagIds: [],
    projectId,
    parentId: null,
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

describe('normalizeProjectIcon', () => {
  it('最初の 1 文字だけ残す（結合した絵文字も 1 文字として扱う）', () => {
    expect(normalizeProjectIcon(' 📦 ')).toBe('📦');
    expect(normalizeProjectIcon('👨‍👩‍👧おうち')).toBe('👨‍👩‍👧');
    expect(normalizeProjectIcon('家族')).toBe('家');
    expect(normalizeProjectIcon('  ')).toBe('');
  });

  it('Lucide のアイコン（lucide:キー）は縮めずに残す', () => {
    expect(normalizeProjectIcon('lucide:house')).toBe('lucide:house');
  });
});

describe('activeProjects', () => {
  it('アーカイブしたものを除き、並び順にする', () => {
    const list = [
      project('b', { order: 2 }),
      project('x', { order: 0, archived: true }),
      project('a', { order: 1 }),
    ];
    expect(activeProjects(list).map((p) => p.id)).toEqual(['a', 'b']);
  });
});

describe('nextProjectColor', () => {
  it('まだ使っていない色を選ぶ', () => {
    expect(nextProjectColor([])).not.toBe('gray');
    const first = nextProjectColor([]);
    expect(nextProjectColor([project('a', { color: first })])).not.toBe(first);
  });
});

describe('countOpenTasksByProject と tasksInProject', () => {
  const tasks = [task('1', 'p'), task('2', 'p', 'done'), task('3', 'q'), task('4', null)];

  it('未完了だけを数える', () => {
    const counts = countOpenTasksByProject(tasks, statuses);
    expect(counts.get('p')).toBe(1);
    expect(counts.get('q')).toBe(1);
  });

  it('プロジェクトで絞り込む', () => {
    expect(tasksInProject(tasks, 'p').map((t) => t.id)).toEqual(['1', '2']);
    expect(tasksInProject(tasks, null)).toHaveLength(4);
  });
});
