import { describe, expect, it } from 'vitest';
import {
  applyQuery,
  dueBucketOf,
  filterTasks,
  groupTasks,
  matchesCondition,
  parseTaskQuery,
  resolveDateValue,
  sortTasks,
  type QueryContext,
} from './query';
import { buildTask, type NewTaskInput } from './task';
import type { FilterCondition, StatusDef, Tag, Task } from './types';

const statuses: StatusDef[] = [
  { id: 'todo', name: '未着手', color: 'gray', category: 'todo', order: 1000 },
  { id: 'doing', name: '進行中', color: 'blue', category: 'in_progress', order: 2000 },
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 3000 },
];
const tags: Tag[] = [
  { id: 'work', name: 'しごと', color: 'blue' },
  { id: 'home', name: 'いえ', color: 'green' },
];
// 2026 年 12 月 10 日（木）15 時。今週は 12 月 6 日（日）〜 12 日（土）
const ctx: QueryContext = { statuses, tags, projects: [], now: new Date(2026, 11, 10, 15, 0) };

let seq = 0;
function task(input: Partial<NewTaskInput> & { title: string }, order = ++seq): Task {
  return buildTask(input, {
    id: `t${String(order)}`,
    now: '2026-12-01T00:00:00.000Z',
    order,
    statuses,
  });
}

function cond(partial: Omit<FilterCondition, 'id'>): FilterCondition {
  return { id: 'c', ...partial };
}

describe('resolveDateValue', () => {
  it('相対的な日付と、日付の文字列を読む', () => {
    expect(resolveDateValue('@today', ctx.now)).toBe('2026-12-10');
    expect(resolveDateValue('@yesterday', ctx.now)).toBe('2026-12-09');
    expect(resolveDateValue('@in7days', ctx.now)).toBe('2026-12-17');
    expect(resolveDateValue('2026-01-02', ctx.now)).toBe('2026-01-02');
    expect(resolveDateValue('toString', ctx.now)).toBeNull();
    expect(resolveDateValue('', ctx.now)).toBeNull();
  });
});

describe('matchesCondition', () => {
  const t = task({
    title: '請求書を送る',
    statusId: 'doing',
    tagIds: ['work'],
    dueDate: '2026-12-09',
  });
  const blank = task({ title: '' });

  it('タイトル：含む・含まない・空（大文字小文字は区別しない）', () => {
    expect(
      matchesCondition(t, cond({ field: 'title', operator: 'contains', value: '請求' }), ctx),
    ).toBe(true);
    expect(
      matchesCondition(t, cond({ field: 'title', operator: 'notContains', value: '請求' }), ctx),
    ).toBe(false);
    expect(
      matchesCondition(blank, cond({ field: 'title', operator: 'isEmpty', value: null }), ctx),
    ).toBe(true);
  });

  it('ステータス：いずれか・いずれでもない', () => {
    expect(
      matchesCondition(t, cond({ field: 'status', operator: 'is', value: ['todo', 'doing'] }), ctx),
    ).toBe(true);
    expect(
      matchesCondition(t, cond({ field: 'status', operator: 'isNot', value: ['doing'] }), ctx),
    ).toBe(false);
  });

  it('タグ：いずれかを含む・いずれも含まない・なし', () => {
    expect(
      matchesCondition(
        t,
        cond({ field: 'tags', operator: 'contains', value: ['work', 'home'] }),
        ctx,
      ),
    ).toBe(true);
    expect(
      matchesCondition(t, cond({ field: 'tags', operator: 'notContains', value: ['work'] }), ctx),
    ).toBe(false);
    expect(
      matchesCondition(blank, cond({ field: 'tags', operator: 'isEmpty', value: null }), ctx),
    ).toBe(true);
  });

  it('日付：今日より前・以降・同じ日・未設定', () => {
    expect(
      matchesCondition(t, cond({ field: 'dueDate', operator: 'before', value: '@today' }), ctx),
    ).toBe(true);
    expect(
      matchesCondition(t, cond({ field: 'dueDate', operator: 'onOrAfter', value: '@today' }), ctx),
    ).toBe(false);
    expect(
      matchesCondition(t, cond({ field: 'dueDate', operator: 'is', value: '2026-12-09' }), ctx),
    ).toBe(true);
    expect(
      matchesCondition(blank, cond({ field: 'dueDate', operator: 'before', value: '@today' }), ctx),
    ).toBe(false);
    expect(
      matchesCondition(blank, cond({ field: 'dueDate', operator: 'isEmpty', value: null }), ctx),
    ).toBe(true);
  });

  it('値がまだ入っていない条件は、すべてに合う', () => {
    expect(
      matchesCondition(t, cond({ field: 'title', operator: 'contains', value: '' }), ctx),
    ).toBe(true);
    expect(matchesCondition(t, cond({ field: 'status', operator: 'is', value: [] }), ctx)).toBe(
      true,
    );
    expect(
      matchesCondition(t, cond({ field: 'dueDate', operator: 'before', value: null }), ctx),
    ).toBe(true);
  });
});

describe('filterTasks', () => {
  it('すべての条件に合うものだけ（AND）', () => {
    const a = task({ title: 'A', statusId: 'todo', tagIds: ['work'] });
    const b = task({ title: 'B', statusId: 'todo' });
    const c = task({ title: 'C', statusId: 'done', tagIds: ['work'] });
    const result = filterTasks(
      [a, b, c],
      [
        cond({ field: 'status', operator: 'isNot', value: ['done'] }),
        cond({ field: 'tags', operator: 'contains', value: ['work'] }),
      ],
      ctx,
    );
    expect(result.map((x) => x.title)).toEqual(['A']);
  });
});

describe('sortTasks', () => {
  const a = task({ title: 'あ', dueDate: '2026-12-12' }, 1);
  const b = task({ title: 'い', dueDate: '2026-12-12', dueTime: '09:00' }, 2);
  const c = task({ title: 'う', dueDate: null }, 3);

  it('期日順：同じ日なら時刻あり（日付だけはその日の終わり）が先', () => {
    expect(
      sortTasks([c, a, b], [{ field: 'dueDate', direction: 'asc' }], ctx).map((t) => t.title),
    ).toEqual(['い', 'あ', 'う']);
  });

  it('並び替えがなければ order 順。同じ値なら order 順', () => {
    expect(sortTasks([c, b, a], [], ctx).map((t) => t.title)).toEqual(['あ', 'い', 'う']);
    const d = task({ title: 'え', dueDate: '2026-12-12' }, 0);
    expect(
      sortTasks([a, d], [{ field: 'dueDate', direction: 'asc' }], ctx).map((t) => t.title),
    ).toEqual(['え', 'あ']);
  });

  it('タイトルは日本語の読み順で並ぶ', () => {
    expect(
      sortTasks([c, a, b], [{ field: 'title', direction: 'desc' }], ctx).map((t) => t.title),
    ).toEqual(['う', 'い', 'あ']);
  });
});

describe('groupTasks', () => {
  it('ステータスごと（タスクのないステータスは出さない）', () => {
    const groups = groupTasks(
      [task({ title: 'A', statusId: 'done' }), task({ title: 'B', statusId: 'todo' })],
      'status',
      ctx,
    );
    expect(groups.map((g) => [g.label, g.tasks.map((t) => t.title)])).toEqual([
      ['未着手', ['B']],
      ['完了', ['A']],
    ]);
  });

  it('タグごと：複数のタグが付いたタスクはそれぞれに出る。タグなしは最後', () => {
    const groups = groupTasks(
      [task({ title: 'A', tagIds: ['work', 'home'] }), task({ title: 'B' })],
      'tag',
      ctx,
    );
    expect(groups.map((g) => [g.label, g.tasks.map((t) => t.title)])).toEqual([
      ['いえ', ['A']],
      ['しごと', ['A']],
      ['タグなし', ['B']],
    ]);
  });
});

describe('dueBucketOf', () => {
  it.each([
    ['2026-12-09', 'todo', 'overdue'],
    ['2026-12-09', 'done', 'past'],
    ['2026-12-10', 'todo', 'today'],
    ['2026-12-11', 'todo', 'tomorrow'],
    ['2026-12-12', 'todo', 'thisWeek'],
    ['2026-12-13', 'todo', 'later'],
  ])('%s（%s）→ %s', (dueDate, statusId, expected) => {
    expect(dueBucketOf(task({ title: 'x', dueDate, statusId }), statuses, ctx.now)).toBe(expected);
  });

  it('期日なし', () => {
    expect(dueBucketOf(task({ title: 'x' }), statuses, ctx.now)).toBe('none');
  });
});

describe('applyQuery', () => {
  it('絞り込み → 並び替え → グループ化の順に行う', () => {
    const result = applyQuery(
      [
        task({ title: 'B' }),
        task({ title: 'A' }),
        task({ title: 'C', statusId: 'done' }),
      ],
      {
        filters: [cond({ field: 'status', operator: 'isNot', value: ['done'] })],
        sorts: [{ field: 'title', direction: 'asc' }],
        groupBy: 'status',
      },
      ctx,
    );
    expect(result.tasks.map((t) => t.title)).toEqual(['A', 'B']);
    expect(result.groups?.map((g) => g.tasks.map((t) => t.title))).toEqual([['A', 'B']]);
  });
});

describe('parseTaskQuery', () => {
  it('形の合わない条件・重複した並び替え・知らないグループを捨てる', () => {
    expect(
      parseTaskQuery({
        filters: [
          { id: 'a', field: 'status', operator: 'is', value: ['todo', 1] },
          { id: 'b', field: 'status', operator: 'contains', value: 'x' },
          { id: 'c', field: 'unknown', operator: 'is', value: null },
          'broken',
        ],
        sorts: [
          { field: 'dueDate', direction: 'asc' },
          { field: 'dueDate', direction: 'desc' },
          { field: 'title', direction: 'up' },
        ],
        groupBy: 'color',
      }),
    ).toEqual({
      filters: [{ id: 'a', field: 'status', operator: 'is', value: ['todo'] }],
      sorts: [{ field: 'dueDate', direction: 'asc' }],
      groupBy: null,
    });
  });

  it('壊れた値は空の条件', () => {
    expect(parseTaskQuery(null)).toEqual({ filters: [], sorts: [], groupBy: null });
  });
});
