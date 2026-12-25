import { describe, expect, it } from 'vitest';
import {
  calendarWeeks,
  layoutSpans,
  layoutWeek,
  moveTaskDates,
  shiftAnchor,
  taskSpan,
  undatedTasks,
} from './calendar';
import type { Task } from './types';

let order = 0;
function task(id: string, overrides: Partial<Task> = {}): Task {
  order += 1;
  return {
    id,
    title: id,
    statusId: 'todo',
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    tagIds: [],
    projectId: null,
    parentId: null,
    body: '',
    order,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    completedAt: null,
    deletedAt: null,
    recurrence: null,
    recurrenceSourceId: null,
    inbox: false,
    color: null,
    ...overrides,
  };
}

describe('calendarWeeks', () => {
  it('月表示は、その月を含む日曜始まりの週を並べる', () => {
    const weeks = calendarWeeks('2026-12-10', 'month');
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.[0]).toBe('2026-11-29');
    expect(weeks[4]?.[6]).toBe('2027-01-02');
  });

  it('週表示は、その日を含む 1 週', () => {
    expect(calendarWeeks('2026-12-10', 'week')).toEqual([
      [
        '2026-12-06',
        '2026-12-07',
        '2026-12-08',
        '2026-12-09',
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
      ],
    ]);
  });
});

describe('1 日表示', () => {
  it('その日だけを表示し、1 日ずつ動かす', () => {
    expect(calendarWeeks('2026-12-10', 'day')).toEqual([['2026-12-10']]);
    expect(shiftAnchor('2026-12-31', 'day', 1)).toBe('2027-01-01');
    expect(shiftAnchor('2026-12-10', 'day', -1)).toBe('2026-12-09');
  });
});

describe('shiftAnchor', () => {
  it('月は 1 日へ、週は 7 日ずつ動かす', () => {
    expect(shiftAnchor('2026-01-31', 'month', 1)).toBe('2026-02-01');
    expect(shiftAnchor('2026-01-15', 'month', -1)).toBe('2025-12-01');
    expect(shiftAnchor('2026-12-10', 'week', 1)).toBe('2026-12-17');
  });
});

describe('taskSpan', () => {
  it('期日の日に置き、開始日があれば帯にする', () => {
    expect(taskSpan(task('a', { dueDate: '2026-12-10' }))).toEqual({
      start: '2026-12-10',
      end: '2026-12-10',
    });
    expect(taskSpan(task('b', { startDate: '2026-12-08', dueDate: '2026-12-10' }))).toEqual({
      start: '2026-12-08',
      end: '2026-12-10',
    });
  });

  it('開始日が期日より後なら期日だけ、日付がなければ出さない', () => {
    expect(taskSpan(task('c', { startDate: '2026-12-12', dueDate: '2026-12-10' }))).toEqual({
      start: '2026-12-10',
      end: '2026-12-10',
    });
    expect(taskSpan(task('d', { startDate: '2026-12-12' }))).toEqual({
      start: '2026-12-12',
      end: '2026-12-12',
    });
    expect(taskSpan(task('e'))).toBeNull();
    expect(
      undatedTasks([task('e'), task('f', { dueDate: '2026-12-01' })]).map((t) => t.id),
    ).toEqual(['e']);
  });
});

describe('layoutWeek', () => {
  const week = calendarWeeks('2026-12-10', 'week')[0] ?? [];

  it('重ならないように段を分け、週の外へ続く帯は切り取る', () => {
    const tasks = [
      task('長い', { startDate: '2026-12-01', dueDate: '2026-12-08' }),
      task('水曜', { dueDate: '2026-12-09' }),
      task('月〜木', { startDate: '2026-12-07', dueDate: '2026-12-10' }),
      task('来週まで', { startDate: '2026-12-11', dueDate: '2026-12-20' }),
      task('範囲外', { dueDate: '2026-12-30' }),
    ];
    const segments = layoutWeek(week, tasks).map((s) => [
      s.task.id,
      s.startColumn,
      s.endColumn,
      s.lane,
      s.continuesBefore,
      s.continuesAfter,
    ]);
    expect(segments).toEqual([
      ['長い', 0, 2, 0, true, false],
      ['月〜木', 1, 4, 1, false, false],
      ['水曜', 3, 3, 0, false, false],
      ['来週まで', 5, 6, 0, false, true],
    ]);
  });

  it('名前が帯の右にはみ出す分だけ、次の帯を下の段に置く', () => {
    const tasks = [
      task('火曜', { dueDate: '2026-12-08' }),
      task('水曜', { dueDate: '2026-12-09' }),
      task('金曜', { dueDate: '2026-12-11' }),
    ];
    const lanes = (columns: number) =>
      layoutWeek(week, tasks, (t) => (t.id === '火曜' ? columns : 0)).map((s) => s.lane);
    expect(lanes(0)).toEqual([0, 0, 0]);
    // 火曜の名前が水曜・木曜の列をふさぐ。金曜は同じ段のまま
    expect(lanes(2)).toEqual([0, 1, 0]);
  });
});

describe('moveTaskDates', () => {
  it('掴んだ日から落とした日までの差だけ、期日と開始日を動かす', () => {
    const t = task('a', { startDate: '2026-12-08', dueDate: '2026-12-10' });
    expect(moveTaskDates(t, '2026-12-09', '2026-12-12')).toEqual({
      startDate: '2026-12-11',
      dueDate: '2026-12-13',
    });
    expect(moveTaskDates(task('b', { dueDate: '2026-12-31' }), '2026-12-31', '2027-01-02')).toEqual(
      {
        startDate: null,
        dueDate: '2027-01-02',
      },
    );
  });
});

describe('layoutSpans', () => {
  const week = [
    '2027-01-03',
    '2027-01-04',
    '2027-01-05',
    '2027-01-06',
    '2027-01-07',
    '2027-01-08',
    '2027-01-09',
  ];
  const span = (key: string, start: string, end: string) => ({ key, item: key, start, end });

  it('何日かにまたがるものを 1 本にし、重なるものは下の段へ置く', () => {
    const result = layoutSpans(week, [
      span('短い', '2027-01-05', '2027-01-06'),
      span('長い', '2027-01-04', '2027-01-08'),
      span('あと', '2027-01-08', '2027-01-09'),
    ]);
    expect(result.map((s) => [s.key, s.startColumn, s.endColumn, s.lane])).toEqual([
      ['長い', 1, 5, 0],
      ['短い', 2, 3, 1],
      ['あと', 5, 6, 1],
    ]);
  });

  it('週をまたぐものは端で切り、続いていることを返す。重ならないものは出さない', () => {
    const result = layoutSpans(week, [
      span('前から', '2026-12-30', '2027-01-04'),
      span('後ろへ', '2027-01-09', '2027-01-12'),
      span('別の週', '2027-01-20', '2027-01-21'),
    ]);
    expect(result).toEqual([
      expect.objectContaining({
        key: '前から',
        startColumn: 0,
        endColumn: 1,
        continuesBefore: true,
        continuesAfter: false,
      }),
      expect.objectContaining({
        key: '後ろへ',
        startColumn: 6,
        endColumn: 6,
        continuesBefore: false,
        continuesAfter: true,
      }),
    ]);
  });
});
