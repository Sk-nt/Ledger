import { describe, expect, it } from 'vitest';
import {
  highlightParts,
  matchesTerms,
  normalizeForSearch,
  searchTasks,
  searchTerms,
} from './search';
import type { Task } from './types';

function task(id: string, title: string, body = '', updatedAt = '2026-12-01T00:00:00.000Z'): Task {
  return {
    id,
    title,
    statusId: 'todo',
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    tagIds: [],
    projectId: null,
    parentId: null,
    body,
    order: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt,
    completedAt: null,
    deletedAt: null,
    recurrence: null,
    recurrenceSourceId: null,
    inbox: false,
    color: null,
  };
}

describe('normalizeForSearch', () => {
  it('全角・半角、大文字・小文字、カタカナ・ひらがなをそろえる', () => {
    expect(normalizeForSearch('ｶｲｷﾞ')).toBe('かいぎ');
    expect(normalizeForSearch('カイギ')).toBe('かいぎ');
    expect(normalizeForSearch('ＡＢＣ abc')).toBe('abc abc');
  });

  it('空白で語に分け、すべての語を含むかを調べる', () => {
    expect(searchTerms('  資料　作る ')).toEqual(['資料', '作る']);
    expect(matchesTerms('会議の資料を作る', ['資料', '作る'])).toBe(true);
    expect(matchesTerms('会議の資料', ['資料', '作る'])).toBe(false);
  });
});

describe('searchTasks', () => {
  const tasks = [
    task('1', '請求書を送る', '', '2026-12-02T00:00:00.000Z'),
    task('2', '旅行の準備', '## 持ち物\n- [ ] 請求書の控え\n- [ ] パスポート'),
    task('3', '請求書の確認', '', '2026-12-05T00:00:00.000Z'),
    task('4', 'ゴミ出し'),
  ];

  it('タイトルで見つかるものを先に、更新の新しい順に並べる', () => {
    expect(searchTasks(tasks, ['請求書']).map((h) => h.task.id)).toEqual(['3', '1', '2']);
  });

  it('メモで見つかったときは、前後の文を添える（Markdown の記号は落とす）', () => {
    const hit = searchTasks(tasks, ['ぱすぽーと'])[0];
    expect(hit?.task.id).toBe('2');
    expect(hit?.snippet).toContain('パスポート');
    expect(hit?.snippet).not.toContain('[ ]');
  });

  it('語はタイトルとメモにまたがってもよい。語がなければ、更新の新しい順にすべて返す', () => {
    expect(searchTasks(tasks, ['旅行', '控え']).map((h) => h.task.id)).toEqual(['2']);
    expect(searchTasks(tasks, []).map((h) => h.task.id)).toEqual(['3', '1', '2', '4']);
  });

  it('件数を絞れる', () => {
    expect(searchTasks(tasks, ['請求書'], 1)).toHaveLength(1);
  });
});

describe('highlightParts', () => {
  it('当たった所を、元の文字のまま分ける', () => {
    expect(highlightParts('明日のカイギの資料', ['かいぎ'])).toEqual([
      { text: '明日の', hit: false },
      { text: 'カイギ', hit: true },
      { text: 'の資料', hit: false },
    ]);
    expect(highlightParts('㈱見積もり', ['見積'])).toEqual([
      { text: '㈱', hit: false },
      { text: '見積', hit: true },
      { text: 'もり', hit: false },
    ]);
    expect(highlightParts('資料', [])).toEqual([{ text: '資料', hit: false }]);
  });
});
