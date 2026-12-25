import { describe, expect, it } from 'vitest';
import type { EventOccurrence } from './events';
import { todayEvents, todayPlan, todayTodos, type TimedEntry } from './todayList';
import type { CalendarEvent, StatusDef, Task } from './types';

const TODAY = '2026-12-25';
const statuses: StatusDef[] = [
  { id: 'todo', name: '未着手', color: 'gray', category: 'todo', order: 1 },
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 2 },
];

function task(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    statusId: 'todo',
    dueDate: null,
    dueTime: null,
    order: 1,
    completedAt: null,
    ...overrides,
  } as Task;
}

describe('todayTodos', () => {
  it('過ぎたものは古い順、今日のものは時刻の早い順に分け、ほかの日と完了は出さない', () => {
    const { late, due, finishedSome } = todayTodos(
      [
        task('時刻なし', { dueDate: TODAY }),
        task('15 時', { dueDate: TODAY, dueTime: '15:00' }),
        task('9 時', { dueDate: TODAY, dueTime: '09:00' }),
        task('昨日', { dueDate: '2026-12-24' }),
        task('先月', { dueDate: '2026-11-30' }),
        task('明日', { dueDate: '2026-12-26' }),
        task('期日なし'),
        task('完了', { dueDate: TODAY, statusId: 'done' }),
      ],
      statuses,
      TODAY,
    );
    expect(late.map((t) => t.id)).toEqual(['先月', '昨日']);
    expect(due.map((t) => t.id)).toEqual(['9 時', '15 時', '時刻なし']);
    expect(finishedSome).toBe(false);
  });

  it('今日、完了にしたものがあるかが分かる', () => {
    const at = (day: number) => new Date(2026, 11, day, 10).toISOString();
    const done = (completedAt: string) => [task('完了', { statusId: 'done', completedAt })];
    expect(todayTodos(done(at(25)), statuses, TODAY).finishedSome).toBe(true);
    expect(todayTodos(done(at(24)), statuses, TODAY).finishedSome).toBe(false);
  });
});

function occurrence(
  title: string,
  event: Partial<CalendarEvent> = {},
  days: { startDate?: string; endDate?: string } = {},
): EventOccurrence {
  return {
    event: { title, allDay: false, startTime: '09:00', endTime: '09:15', ...event },
    startDate: TODAY,
    endDate: TODAY,
    ...days,
  } as EventOccurrence;
}

describe('todayEvents', () => {
  it('終わった予定に印を付ける（終日と、明日まで続くものには付けない）', () => {
    const rows = todayEvents(
      [
        occurrence('終日', { allDay: true }),
        occurrence('来客', { startTime: '13:00', endTime: '14:00' }),
        occurrence('朝礼'),
        occurrence('夜勤', { startTime: '08:00', endTime: '05:00' }, { endDate: '2026-12-26' }),
      ],
      TODAY,
      '10:25',
    );
    expect(rows.map((row) => [row.occurrence.event.title, row.time, row.past])).toEqual([
      ['夜勤', '08:00', false],
      ['朝礼', '09:00', true],
      ['来客', '13:00', false],
      ['終日', null, false],
    ]);
  });
});

describe('todayPlan', () => {
  const nameOf = (entry: TimedEntry) =>
    entry.kind === 'task' ? entry.task.title : entry.row.occurrence.event.title;
  const due = [
    task('9 時半まで', { dueDate: TODAY, dueTime: '09:30' }),
    task('13 時まで', { dueDate: TODAY, dueTime: '13:00' }),
    task('時刻なし', { dueDate: TODAY }),
  ];
  const planAt = (now: string) =>
    todayPlan(
      due,
      todayEvents(
        [
          occurrence('終日', { allDay: true }),
          occurrence('来客', { startTime: '13:00', endTime: '14:00' }),
          occurrence('朝礼'),
          occurrence('夜勤明け', { endTime: '08:00' }, { startDate: '2026-12-24' }),
        ],
        TODAY,
        now,
      ),
      now,
    );

  it('タスクと予定を時刻の順に混ぜ、「いま」の前後に分ける。同じ時刻なら予定が先', () => {
    const plan = planAt('11:20');
    expect(plan.before.map(nameOf)).toEqual(['朝礼', '9 時半まで']);
    expect(plan.after.map(nameOf)).toEqual(['来客', '13 時まで']);
    expect(plan.next?.occurrence.event.title).toBe('来客');
    expect(plan.anytime.map((t) => t.title)).toEqual(['時刻なし']);
    expect(plan.wholeDay.map((row) => row.occurrence.event.title).sort()).toEqual(
      ['終日', '夜勤明け'].sort(),
    );
  });

  it('ちょうど始まった予定は「次」にせず、残りがなければ「次」はない', () => {
    const plan = planAt('13:00');
    expect(plan.after).toEqual([]);
    expect(plan.next).toBeNull();
  });
});
