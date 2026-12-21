import { describe, expect, it } from 'vitest';
import { daysBetween, resizeTaskDates, scrollSpan, shiftTimeline, timelineDays } from './timeline';
import type { Task } from './types';

function task(overrides: Partial<Task>): Task {
  return {
    id: 't',
    title: 't',
    statusId: 'todo',
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    tagIds: [],
    projectId: null,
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
    ...overrides,
  };
}

describe('timelineDays', () => {
  it('2 週は週の始まり（日曜）から 14 日', () => {
    const days = timelineDays('2026-12-11', 'twoWeeks');
    expect(days).toHaveLength(14);
    expect(days[0]).toBe('2026-12-06');
    expect(days[13]).toBe('2026-12-19');
  });

  it('1 か月はその月、1 日はその日だけ', () => {
    const month = timelineDays('2026-12-11', 'month');
    expect([month[0], month.at(-1), month.length]).toEqual(['2026-12-01', '2026-12-31', 31]);
    expect(timelineDays('2026-12-11', 'day')).toEqual(['2026-12-11']);
  });
});

describe('shiftTimeline', () => {
  it('表示している期間の長さだけ動かし、期間の始まりを返す', () => {
    expect(shiftTimeline('2026-12-11', 'day', 1)).toBe('2026-12-12');
    expect(shiftTimeline('2026-12-11', 'twoWeeks', 1)).toBe('2026-12-20');
    expect(shiftTimeline('2026-12-11', 'month', -1)).toBe('2026-11-01');
  });
});

describe('scrollSpan', () => {
  it('前に 2 期間、後ろに 3 期間分を先に用意する', () => {
    expect(scrollSpan('2026-12-11', 'month')).toEqual({ start: '2026-10-01', end: '2027-03-31' });
    expect(scrollSpan('2026-12-11', 'twoWeeks')).toEqual({
      start: '2026-11-08',
      end: '2027-01-30',
    });
  });

  it('daysBetween は両端を含む', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });
});

describe('resizeTaskDates', () => {
  it('期日だけの帯を左へ伸ばすと開始日が入り、右へ伸ばすと元の期日が開始日になる', () => {
    const single = task({ dueDate: '2026-12-10' });
    expect(resizeTaskDates(single, 'start', '2026-12-07')).toEqual({
      startDate: '2026-12-07',
      dueDate: '2026-12-10',
    });
    expect(resizeTaskDates(single, 'end', '2026-12-12')).toEqual({
      startDate: '2026-12-10',
      dueDate: '2026-12-12',
    });
  });

  it('開始日は期日を越えず、期日は開始日より前にならない', () => {
    const span = task({ startDate: '2026-12-05', dueDate: '2026-12-10' });
    expect(resizeTaskDates(span, 'start', '2026-12-20')).toEqual({
      startDate: '2026-12-10',
      dueDate: '2026-12-10',
    });
    expect(resizeTaskDates(span, 'end', '2026-12-01')).toEqual({
      startDate: '2026-12-05',
      dueDate: '2026-12-05',
    });
  });

  it('日付のないタスクは動かさない', () => {
    expect(resizeTaskDates(task({}), 'end', '2026-12-01')).toBeNull();
  });
});
