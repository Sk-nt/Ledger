import { describe, expect, it } from 'vitest';
import {
  agendaTasks,
  fromMinutes,
  layoutTimed,
  movedEndTime,
  snapMinutes,
  taskTime,
  tasksOnDay,
  toMinutes,
} from './agenda';
import type { StatusDef, Task } from './types';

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

describe('時刻と分', () => {
  it('行き来でき、15 分に丸められる', () => {
    expect(toMinutes('09:45')).toBe(585);
    expect(fromMinutes(585)).toBe('09:45');
    expect(fromMinutes(24 * 60)).toBe('23:59');
    expect(snapMinutes(592)).toBe(585);
    expect(snapMinutes(593)).toBe(600);
  });
});

describe('agendaTasks', () => {
  it('日付のある未完了のタスクだけ', () => {
    const list = [
      task('dated', { dueDate: '2026-12-14' }),
      task('start', { startDate: '2026-12-14' }),
      task('none'),
      task('done', { dueDate: '2026-12-14', statusId: 'done' }),
    ];
    expect(agendaTasks(list, statuses).map((t) => t.id)).toEqual(['dated', 'start']);
  });
});

describe('taskTime と tasksOnDay', () => {
  it('期日の時刻があれば時刻の欄、なければその日（期間ならそのあいだ）のマス', () => {
    const timed = task('timed', { dueDate: '2026-12-14', dueTime: '15:00' });
    const span = task('span', { startDate: '2026-12-12', dueDate: '2026-12-15', dueTime: '09:00' });
    const day = task('day', { dueDate: '2026-12-14' });
    expect(taskTime(timed)).toEqual({ date: '2026-12-14', time: '15:00' });
    expect(taskTime(span)).toBeNull();
    expect(tasksOnDay([timed, span, day], '2026-12-14').map((t) => t.id)).toEqual(['span', 'day']);
    expect(tasksOnDay([timed, span, day], '2026-12-16')).toEqual([]);
  });
});

describe('layoutTimed', () => {
  it('重なる予定は別の列に、重ならない予定は 1 列に', () => {
    const layout = layoutTimed([
      { key: 'a', start: 600, end: 660 },
      { key: 'b', start: 630, end: 690 },
      { key: 'c', start: 700, end: 760 },
    ]);
    expect(layout).toEqual([
      { key: 'a', lane: 0, lanes: 2 },
      { key: 'b', lane: 1, lanes: 2 },
      { key: 'c', lane: 0, lanes: 1 },
    ]);
  });

  it('空いた列は使い回す', () => {
    const layout = layoutTimed([
      { key: 'long', start: 540, end: 720 },
      { key: 'x', start: 540, end: 600 },
      { key: 'y', start: 600, end: 660 },
    ]);
    expect(layout.find((l) => l.key === 'y')).toEqual({ key: 'y', lane: 1, lanes: 2 });
  });
});

describe('movedEndTime', () => {
  it('開始時刻を変えても、予定の長さを保つ', () => {
    expect(movedEndTime('10:00', '11:30', '13:15')).toBe('14:45');
    expect(movedEndTime('10:00', '10:30', '09:00')).toBe('09:30');
  });

  it('日はまたがず 23:59 までにする', () => {
    expect(movedEndTime('10:00', '12:00', '23:00')).toBe('23:59');
  });

  it('終わりが始まり以前になっていたら、既定の 30 分にする', () => {
    expect(movedEndTime('10:00', '09:00', '13:00')).toBe('13:30');
  });
});
