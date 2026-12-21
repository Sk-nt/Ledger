import { describe, expect, it } from 'vitest';
import type { EventOccurrence } from './events';
import { dayAgenda, dayEvents, daysWithEvents, daysWithTasks } from './quickCalendar';
import type { CalendarEvent, Task } from './types';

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

describe('dayAgenda', () => {
  it('その日にかかるタスクを、時刻のあるもの（早い順）→ 終日の順に並べる', () => {
    const tasks = [
      task('allday', { dueDate: '2026-12-11' }),
      task('late', { dueDate: '2026-12-11', dueTime: '16:00' }),
      task('early', { dueDate: '2026-12-11', dueTime: '09:00' }),
      task('span', { startDate: '2026-12-10', dueDate: '2026-12-12' }),
      task('starts', { startDate: '2026-12-11', startTime: '13:30', dueDate: '2026-12-14' }),
      task('other', { dueDate: '2026-12-12' }),
      task('trashed', { dueDate: '2026-12-11', deletedAt: '2026-12-02T00:00:00.000Z' }),
    ];
    expect(dayAgenda(tasks, '2026-12-11').map((item) => [item.task.id, item.time])).toEqual([
      ['early', '09:00'],
      ['starts', '13:30'],
      ['late', '16:00'],
      ['allday', null],
      ['span', null],
    ]);
  });

  it('予定のある日だけを返す', () => {
    const tasks = [task('a', { dueDate: '2026-12-11' })];
    expect([...daysWithTasks(tasks, ['2026-12-10', '2026-12-11'])]).toEqual(['2026-12-11']);
  });
});

describe('dayEvents', () => {
  const base: CalendarEvent = {
    id: 'e',
    title: '会議',
    allDay: false,
    startDate: '2026-12-14',
    startTime: '10:00',
    endDate: '2026-12-14',
    endTime: '11:00',
    color: null,
    location: '',
    memo: '',
    recurrence: null,
    recurrenceUntil: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const occurrence = (event: CalendarEvent): EventOccurrence => ({
    event,
    startDate: event.startDate,
    endDate: event.endDate,
  });

  it('その日にかかる予定を、時刻の早い順・終日は後ろに並べる', () => {
    const late = occurrence({ ...base, id: 'late', startTime: '15:00', endTime: '16:00' });
    const early = occurrence({ ...base, id: 'early', startTime: '09:00' });
    const allDay = occurrence({ ...base, id: 'all', allDay: true });
    const other = occurrence({
      ...base,
      id: 'other',
      startDate: '2026-12-15',
      endDate: '2026-12-15',
    });
    const items = dayEvents([late, allDay, other, early], '2026-12-14');
    expect(items.map((item) => [item.occurrence.event.id, item.time])).toEqual([
      ['early', '09:00'],
      ['late', '15:00'],
      ['all', null],
    ]);
  });

  it('前の日から続く予定は、その日は終日として出す', () => {
    const overnight = occurrence({ ...base, endDate: '2026-12-15', endTime: '02:00' });
    expect(dayEvents([overnight], '2026-12-15')[0]?.time).toBeNull();
  });

  it('予定のある日がわかる', () => {
    const trip = occurrence({ ...base, allDay: true, endDate: '2026-12-16' });
    expect([
      ...daysWithEvents([trip], ['2026-12-13', '2026-12-14', '2026-12-16', '2026-12-17']),
    ]).toEqual(['2026-12-14', '2026-12-16']);
  });
});
