import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REMINDER_SETTINGS,
  normalizeReminders,
  reminderLabel,
  remindersBetween,
  remindersSummary,
} from './reminders';
import type { CalendarEvent, StatusDef, Task } from './types';

const T = '2026-12-01T00:00:00.000Z';
const statuses: StatusDef[] = [
  { id: 'todo', name: '未着手', color: 'gray', category: 'todo', order: 0 },
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 1 },
];

function task(id: string, overrides: Partial<Task> = {}): Task {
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
    order: 0,
    createdAt: T,
    updatedAt: T,
    completedAt: null,
    deletedAt: null,
    recurrence: null,
    recurrenceSourceId: null,
    inbox: false,
    color: null,
    ...overrides,
  };
}

function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'e1',
    title: '会議',
    allDay: false,
    startDate: '2026-12-14',
    startTime: '10:00',
    endDate: '2026-12-14',
    endTime: '11:00',
    color: 'blue',
    location: '',
    memo: '',
    recurrence: null,
    recurrenceUntil: null,
    createdAt: T,
    updatedAt: T,
    ...overrides,
  };
}

/** 2026-12-14 の h 時 m 分（この端末の時刻） */
function at(h: number, m = 0, day = 14): Date {
  return new Date(2026, 11, day, h, m);
}

describe('remindersBetween', () => {
  it('時刻のある予定は、設定の分だけ前に知らせる', () => {
    const list = remindersBetween(
      { events: [event()], tasks: [], statuses },
      DEFAULT_REMINDER_SETTINGS,
      at(9, 45),
      at(9, 55),
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      kind: 'event',
      title: '会議',
      body: '10:00 からの予定（10 分前）',
      path: '/calendar',
    });
    expect(list[0]?.at).toEqual(at(9, 50));
    // 範囲の外なら出さない（from ちょうどは前の確認で出し済み）
    expect(
      remindersBetween(
        { events: [event()], tasks: [], statuses },
        DEFAULT_REMINDER_SETTINGS,
        at(9, 50),
        at(9, 59),
      ),
    ).toEqual([]);
  });

  it('終日の予定と時刻のない期限は、その日の決めた時刻に知らせる', () => {
    const list = remindersBetween(
      {
        events: [event({ allDay: true, title: '出張' })],
        tasks: [task('請求書', { dueDate: '2026-12-14', reminders: [0] })],
        statuses,
      },
      DEFAULT_REMINDER_SETTINGS,
      at(8, 59),
      at(9, 0),
    );
    expect(list.map((r) => [r.kind, r.title, r.body])).toEqual([
      ['event', '出張', '今日の予定（終日）'],
      ['task', '請求書', '今日が期限のタスク'],
    ]);
    expect(list[1]?.path).toBe('/?task=請求書');
  });

  it('繰り返しの予定は、その日の回を知らせ、鍵は回ごとに違う', () => {
    const daily = event({ recurrence: { frequency: 'daily', interval: 1 } });
    const first = remindersBetween(
      { events: [daily], tasks: [], statuses },
      { ...DEFAULT_REMINDER_SETTINGS, leadMinutes: 0 },
      at(9, 59, 15),
      at(10, 0, 15),
    );
    expect(first).toHaveLength(1);
    expect(first[0]?.key).toContain('2026-12-15');
  });

  it('時刻のある期限は前に知らせ、終わった・消したタスクは知らせない', () => {
    const tasks = [
      task('提出', { dueDate: '2026-12-14', dueTime: '17:00', reminders: [60] }),
      task('済み', { dueDate: '2026-12-14', dueTime: '17:00', statusId: 'done', reminders: [60] }),
      task('消した', { dueDate: '2026-12-14', dueTime: '17:00', deletedAt: T, reminders: [60] }),
      // リマインドを選んでいないタスクは知らせない（2026-12-21）
      task('未設定', { dueDate: '2026-12-14', dueTime: '17:00' }),
    ];
    const list = remindersBetween(
      { events: [], tasks, statuses },
      { ...DEFAULT_REMINDER_SETTINGS, leadMinutes: 60 },
      at(15, 59),
      at(16, 0),
    );
    expect(list.map((r) => r.title)).toEqual(['提出']);
    expect(list[0]?.body).toBe('17:00 が期限のタスク（1 時間前）');
  });

  it('予定の既定を切ると予定は知らせず、タスクは選んだリマインドだけ知らせる', () => {
    const input = {
      events: [event({ startTime: '09:00' })],
      tasks: [
        task('請求書', { dueDate: '2026-12-14', reminders: [0] }),
        task('未設定', { dueDate: '2026-12-14' }),
      ],
      statuses,
    };
    const onlyTasks = remindersBetween(
      input,
      { ...DEFAULT_REMINDER_SETTINGS, events: false, leadMinutes: 0 },
      at(8, 59),
      at(9, 0),
    );
    expect(onlyTasks.map((r) => [r.kind, r.title])).toEqual([['task', '請求書']]);
  });
});

describe('タスク・予定ごとのリマインド（2026-12-21）', () => {
  it('決めた分だけ前に、いくつでも知らせる。既定の設定や切り替えより優先する', () => {
    const list = remindersBetween(
      { events: [event({ reminders: [60, 1440] })], tasks: [], statuses },
      { ...DEFAULT_REMINDER_SETTINGS, events: false },
      at(8, 0, 13),
      at(9, 0),
    );
    expect(list.map((r) => [r.at, r.body])).toEqual([
      [at(10, 0, 13), '10:00 からの予定（1 日前）'],
      [at(9, 0), '10:00 からの予定（1 時間前）'],
    ]);
  });

  it('[] は知らせない。終日の前日は、前の日の決めた時刻に知らせる', () => {
    const none = remindersBetween(
      { events: [event({ reminders: [] })], tasks: [], statuses },
      DEFAULT_REMINDER_SETTINGS,
      at(0, 0),
      at(23, 0),
    );
    expect(none).toEqual([]);
    const list = remindersBetween(
      {
        events: [],
        tasks: [task('請求書', { dueDate: '2026-12-14', reminders: [1440] })],
        statuses,
      },
      DEFAULT_REMINDER_SETTINGS,
      at(8, 59, 13),
      at(9, 0, 13),
    );
    expect(list.map((r) => r.body)).toEqual(['明日が期限のタスク']);
  });

  it('並びを整え、呼び名を作る', () => {
    expect(normalizeReminders([30, 10, 30, -1, 1.5])).toEqual([10, 30]);
    expect(normalizeReminders(null)).toBeNull();
    expect(reminderLabel(0, false, '09:00')).toBe('開始時刻');
    expect(reminderLabel(90, false, '09:00')).toBe('90 分前');
    expect(reminderLabel(1440, true, '09:00')).toBe('前日 09:00');
    expect(remindersSummary(null, false, DEFAULT_REMINDER_SETTINGS)).toBe('既定（10 分前）');
    expect(remindersSummary([], true, DEFAULT_REMINDER_SETTINGS)).toBe('しない');
    expect(remindersSummary([0, 60], false, DEFAULT_REMINDER_SETTINGS)).toBe('開始時刻、1 時間前');
  });
});
