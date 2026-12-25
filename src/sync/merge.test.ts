import { describe, expect, it } from 'vitest';
import { backupDataSchema, taskSchema } from '../data/backup/schema';
import { validateEventRange } from '../domain/events';
import { applyTaskPatch, buildTask } from '../domain/task';
import type {
  CalendarEvent,
  CalendarSettings,
  Note,
  NoteTemplate,
  Recurrence,
  StatusDef,
  Task,
} from '../domain/types';
import { mergeRecords, sameRecord } from './merge';
import type { SyncRecord, SyncTable } from './tables';

const T0 = '2026-12-25T00:00:00.000Z';
const T1 = '2026-12-25T01:00:00.000Z';
const T2 = '2026-12-25T02:00:00.000Z';
const OPTIONS = { copyId: '控え', now: '2026-12-25T03:00:00.000Z' };

const statuses: StatusDef[] = [
  { id: '未着手', name: '未着手', color: 'gray', category: 'todo', order: 1 },
  { id: '進行中', name: '進行中', color: 'blue', category: 'in_progress', order: 2 },
  { id: '完了', name: '完了', color: 'green', category: 'done', order: 3 },
];

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    ...buildTask({ title: '資料を作る' }, { id: 'タスク', now: T0, order: 1, statuses }),
    ...overrides,
  };
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'ノート',
    title: '議事録',
    body: '<p>はじめ</p>',
    folderId: null,
    taskIds: [],
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: '予定',
    title: '打ち合わせ',
    allDay: false,
    startDate: '2026-12-28',
    startTime: '10:00',
    endDate: '2026-12-28',
    endTime: '11:00',
    color: null,
    location: '',
    memo: '',
    recurrence: null,
    recurrenceUntil: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function merge(name: SyncTable, base: SyncRecord, local: SyncRecord, cloud: SyncRecord) {
  return mergeRecords(name, base, local, cloud, OPTIONS);
}

/** 端末とクラウドを入れ替えても同じ結果になることを確かめて、混ぜた結果を返す */
function mergeBothWays(name: SyncTable, base: SyncRecord, a: SyncRecord, b: SyncRecord) {
  const result = merge(name, base, a, b);
  const other = merge(name, base, b, a);
  expect(sameRecord(result.record, other.record)).toBe(true);
  expect(other.copy).toEqual(result.copy);
  return result;
}

/** 混ぜたタスクが、バックアップの形と、画面で保存するときの約束を満たすか */
function expectValidTask(record: SyncRecord): void {
  const task: Task = taskSchema.parse(record);
  const saved = applyTaskPatch(task, {}, statuses, task.updatedAt);
  expect(task).toMatchObject({
    dueTime: saved.dueTime,
    startTime: saved.startTime,
    recurrence: saved.recurrence,
    dateRule: saved.dateRule,
    undecidedAt: saved.undecidedAt,
    askOn: saved.askOn,
    completedAt: saved.completedAt,
  });
}

describe('sameRecord', () => {
  it('キーの順と、undefined の項目を無視する', () => {
    const a = { id: 'x', name: '名前', rule: { kind: 'nthWorkday', n: 1 } };
    const b = { rule: { n: 1, kind: 'nthWorkday' }, updatedAt: undefined, name: '名前', id: 'x' };
    expect(sameRecord(a, b)).toBe(true);
    expect(sameRecord(undefined, undefined)).toBe(true);
  });

  it('入れ子の中まで比べる', () => {
    const daily = makeTask({ recurrence: { frequency: 'daily', interval: 1 } });
    const everyOther = makeTask({ recurrence: { frequency: 'daily', interval: 2 } });
    expect(sameRecord(daily, everyOther)).toBe(false);
    expect(sameRecord(makeTask({ tagIds: ['a'] }), makeTask({ tagIds: ['a', 'b'] }))).toBe(false);
    expect(sameRecord(makeTask(), undefined)).toBe(false);
  });
});

describe('片方だけの変更', () => {
  it('変えた方がそのまま残る', () => {
    const base = makeTask();
    const changed = makeTask({ title: '資料を直す', updatedAt: T1 });
    expect(mergeBothWays('tasks', base, changed, base)).toEqual({ record: changed, copy: null });
  });

  it('どちらも変えていなければ、何も変わらない', () => {
    const base = makeNote();
    expect(merge('notes', base, makeNote(), makeNote())).toEqual({ record: base, copy: null });
  });

  it('両方に同じ直しが入っていれば、控えを作らない', () => {
    const changed = makeNote({ body: '<p>直した</p>', updatedAt: T1 });
    expect(merge('notes', makeNote(), changed, { ...changed })).toEqual({
      record: changed,
      copy: null,
    });
  });
});

describe('両方の変更', () => {
  it('別々の項目なら、どちらも残る', () => {
    const { record } = mergeBothWays(
      'tasks',
      makeTask(),
      makeTask({ title: '資料を直す', updatedAt: T1 }),
      makeTask({ dueDate: '2026-12-28', updatedAt: T2 }),
    );
    expect(record).toEqual(makeTask({ title: '資料を直す', dueDate: '2026-12-28', updatedAt: T2 }));
    expectValidTask(record);
  });

  it('同じ項目なら、新しい方を残す', () => {
    const { record } = mergeBothWays(
      'tasks',
      makeTask(),
      makeTask({ title: '資料を直す', updatedAt: T2 }),
      makeTask({ title: '資料を送る', updatedAt: T1 }),
    );
    expect(record).toEqual(makeTask({ title: '資料を直す', updatedAt: T2 }));
  });

  it('日時が同じか、ないときは、端末の方を残す', () => {
    const base = makeTask();
    const local = makeTask({ title: '端末', updatedAt: T1 });
    const cloud = makeTask({ title: 'クラウド', updatedAt: T1 });
    expect(merge('tasks', base, local, cloud).record).toMatchObject({ title: '端末' });

    const tag = (name: string) => ({ id: 't', name, color: 'red' });
    expect(merge('tags', tag('元'), tag('端末'), tag('クラウド')).record).toEqual(tag('端末'));
  });

  it('id と作った日時は変えない', () => {
    const { record } = mergeBothWays(
      'tasks',
      makeTask(),
      makeTask({ title: 'A', createdAt: T1, updatedAt: T1 }),
      makeTask({ order: 5, updatedAt: T2 }),
    );
    expect(record).toMatchObject({ id: 'タスク', createdAt: T0, updatedAt: T2 });
  });

  it('保存し直して null や false が付いただけの項目は、変えたとみなさない', () => {
    const base = makeEvent();
    const saved = makeEvent({
      title: '定例',
      dateRule: null,
      colorFollows: false,
      url: '',
      updatedAt: T2,
    });
    const moved = makeEvent({ startTime: '10:30', updatedAt: T1 });
    expect(mergeBothWays('events', base, saved, moved).record).toMatchObject({
      title: '定例',
      startTime: '10:30',
    });
  });

  it('この版が知らない項目も、なくさない', () => {
    const base = makeTask();
    const local = makeTask({ title: 'A', updatedAt: T1 });
    const cloud = { ...makeTask({ order: 5, updatedAt: T2 }), 新しい項目: 1 };
    expect(mergeBothWays('tasks', base, local, cloud).record).toMatchObject({
      title: 'A',
      新しい項目: 1,
    });
  });
});

describe('まとめて選ぶ項目', () => {
  it('タスクの日付は、新しい方の組でそろえる', () => {
    const base = makeTask({ dueDate: '2026-12-28' });
    const noDue = makeTask({ dueDate: null, updatedAt: T2 });
    const timed = makeTask({
      dueDate: '2026-12-28',
      dueTime: '15:00',
      recurrence: { frequency: 'daily', interval: 1 },
      updatedAt: T1,
    });
    const { record } = mergeBothWays('tasks', base, noDue, timed);
    expect(record).toMatchObject({ dueDate: null, dueTime: null, recurrence: null });
    expectValidTask(record);
  });

  it('期日を付けたものに、「あとで聞く」の印は残らない', () => {
    const base = makeTask({ undecidedAt: T0 });
    const decided = makeTask({ dueDate: '2026-12-28', undecidedAt: null, updatedAt: T2 });
    const later = makeTask({ undecidedAt: T0, askOn: '2027-01-01', updatedAt: T1 });
    const { record } = mergeBothWays('tasks', base, decided, later);
    expect(record).toMatchObject({ dueDate: '2026-12-28', undecidedAt: null, askOn: null });
    expectValidTask(record);
  });

  it('ステータスと完了した日時は、同じ端末のものになる', () => {
    const done = makeTask({ statusId: '完了', completedAt: T1, updatedAt: T1 });
    const doing = makeTask({ statusId: '進行中', updatedAt: T2 });
    const { record } = mergeBothWays('tasks', makeTask(), done, doing);
    expect(record).toMatchObject({ statusId: '進行中', completedAt: null });
    expectValidTask(record);
  });

  it('色と、色を合わせる印は、同じ端末のものになる', () => {
    const base = makeTask({ color: 'blue', colorFollows: false });
    const follows = makeTask({ color: null, colorFollows: true, updatedAt: T1 });
    const red = makeTask({ color: 'red', colorFollows: false, updatedAt: T2 });
    expect(mergeBothWays('tasks', base, follows, red).record).toMatchObject({
      color: 'red',
      colorFollows: false,
    });
  });

  it('予定の開始と終了は、混ざって逆にならない', () => {
    const earlier = makeEvent({ startTime: '08:00', endTime: '09:00', updatedAt: T1 });
    const later = makeEvent({ startTime: '13:00', endTime: '14:00', updatedAt: T2 });
    const renamed = { ...earlier, title: '朝会' };
    const { record } = mergeBothWays('events', makeEvent(), renamed, later);
    expect(record).toMatchObject({ title: '朝会', startTime: '13:00', endTime: '14:00' });
    for (const event of backupDataSchema.shape.events.parse([record])) {
      expect(() => {
        validateEventRange(event);
      }).not.toThrow();
    }
  });
});

describe('繰り返しのタスクの完了', () => {
  const rule: Recurrence = { frequency: 'weekly', interval: 1, weekdays: [1] };

  it('片方で完了にし、もう片方で日付を直しても、繰り返しは次回分の側だけに残る', () => {
    const base = makeTask({ dueDate: '2026-12-28', recurrence: rule });
    const done = { ...base, statusId: '完了', completedAt: T1, recurrence: null, updatedAt: T1 };
    const moved = { ...base, dueDate: '2026-12-29', updatedAt: T2 };
    const { record } = mergeBothWays('tasks', base, done, moved);
    expect(record).toMatchObject({
      statusId: '完了',
      completedAt: T1,
      dueDate: '2026-12-29',
      recurrence: null,
    });
    expectValidTask(record);
  });

  it('片方で完了を取り消し、もう片方で日付を直しても、繰り返しはなくならない', () => {
    const base = makeTask({ statusId: '完了', completedAt: T0, dueDate: '2026-12-28' });
    const undone = {
      ...base,
      statusId: '未着手',
      completedAt: null,
      recurrence: rule,
      updatedAt: T1,
    };
    const moved = { ...base, dueDate: '2026-12-29', updatedAt: T2 };
    const { record } = mergeBothWays('tasks', base, undone, moved);
    expect(record).toMatchObject({
      statusId: '未着手',
      dueDate: '2026-12-29',
      recurrence: rule,
    });
    expectValidTask(record);

    const noDue = { ...base, dueDate: null, updatedAt: T2 };
    const cleared = mergeBothWays('tasks', base, undone, noDue).record;
    expect(cleared).toMatchObject({ dueDate: null, recurrence: null });
    expectValidTask(cleared);
  });
});

describe('集まり', () => {
  it('タグは、足したものと外したものが両方とも効く', () => {
    const base = makeTask({ tagIds: ['a', 'b'] });
    const local = makeTask({ tagIds: ['a', 'b', 'c'], updatedAt: T2 });
    const cloud = makeTask({ tagIds: ['b', 'd'], updatedAt: T1 });
    expect(mergeBothWays('tasks', base, local, cloud).record).toMatchObject({
      tagIds: ['b', 'c', 'd'],
    });
  });

  it('ノートに紐づけたタスクも同じ', () => {
    const base = makeNote({ taskIds: ['a'] });
    const local = makeNote({ taskIds: [], updatedAt: T1 });
    const cloud = makeNote({ taskIds: ['a', 'b'], updatedAt: T2 });
    expect(mergeBothWays('notes', base, local, cloud).record).toMatchObject({ taskIds: ['b'] });
  });

  it('会社の休みは日付ごとに混ぜ、早い順に並べる', () => {
    const settings = (overrides: Partial<CalendarSettings>): CalendarSettings => ({
      id: 'calendar',
      offWeekdays: [0, 6],
      useNationalHolidays: true,
      holidays: [{ date: '2026-12-29', name: '休み' }],
      workdays: [],
      updatedAt: T0,
      ...overrides,
    });
    const local = settings({
      holidays: [
        { date: '2026-12-29', name: '年末休み' },
        { date: '2027-01-04', name: '年始休み' },
      ],
      offWeekdays: [0, 3, 6],
      updatedAt: T2,
    });
    const cloud = settings({
      holidays: [
        { date: '2026-12-29', name: '休み' },
        { date: '2026-12-30', name: '創立記念日' },
      ],
      offWeekdays: [0],
      updatedAt: T1,
    });
    expect(mergeBothWays('calendarSettings', settings({}), local, cloud).record).toEqual(
      settings({
        holidays: [
          { date: '2026-12-29', name: '年末休み' },
          { date: '2026-12-30', name: '創立記念日' },
          { date: '2027-01-04', name: '年始休み' },
        ],
        offWeekdays: [0, 3],
        updatedAt: T2,
      }),
    );
  });
});

describe('消す・戻す', () => {
  it('片方で消し、もう片方で直したら、直した内容ごとゴミ箱に入る', () => {
    const base = makeTask();
    // 消す操作は updatedAt を変えない
    const deleted = makeTask({ deletedAt: T1 });
    const edited = makeTask({ title: '資料を直す', body: 'メモ', updatedAt: T2 });
    expect(mergeBothWays('tasks', base, deleted, edited).record).toEqual({
      ...edited,
      deletedAt: T1,
    });
  });

  it('片方で戻し、もう片方で直したら、戻って直した内容になる', () => {
    const base = makeNote({ deletedAt: T0 });
    const restored = makeNote({ deletedAt: null });
    const edited = makeNote({ title: '議事録 2', deletedAt: T0, updatedAt: T1 });
    expect(mergeBothWays('notes', base, restored, edited)).toEqual({
      record: { ...edited, deletedAt: null },
      copy: null,
    });
  });
});

describe('メモ', () => {
  const mergeBody = (base: string, newer: string, older: string) =>
    mergeBothWays(
      'tasks',
      makeTask({ body: base }),
      makeTask({ body: newer, updatedAt: T2 }),
      makeTask({ body: older, updatedAt: T1 }),
    ).record;

  it('両方で変えたら、新しい方を上にして両方残す', () => {
    expect(mergeBody('', '10 時に電話', '見積もりを送る')).toMatchObject({
      body: '10 時に電話\n\n―― 別の端末で書いた分 ――\n\n見積もりを送る',
    });
  });

  it('片方がもう片方を含むなら、長い方だけにする', () => {
    expect(mergeBody('', '電話', '電話\n見積もり')).toMatchObject({ body: '電話\n見積もり' });
    expect(mergeBody('', '電話\n見積もり', '電話\n')).toMatchObject({ body: '電話\n見積もり' });
  });

  it('片方で消し、もう片方で書き足したら、書いた方を残す', () => {
    expect(mergeBody('電話', '', '電話\n見積もり')).toMatchObject({ body: '電話\n見積もり' });
  });

  it('予定のメモも同じ', () => {
    const { record } = mergeBothWays(
      'events',
      makeEvent(),
      makeEvent({ memo: '資料を持参', updatedAt: T1 }),
      makeEvent({ memo: '3 階の会議室', updatedAt: T2 }),
    );
    expect(record).toMatchObject({
      memo: '3 階の会議室\n\n―― 別の端末で書いた分 ――\n\n資料を持参',
    });
  });
});

describe('ノートの本文の控え', () => {
  const newer = makeNote({ body: '<p>新しい</p>', updatedAt: T2 });
  const older = makeNote({
    body: '<ul data-type="taskList"><li data-task-id="タスク">宿題</li></ul>',
    updatedAt: T1,
  });

  it('負けた本文を、別のノートとして残す', () => {
    const base = makeNote({ taskIds: ['タスク'], pinned: true });
    const local = { ...older, taskIds: ['タスク'], pinned: true, folderId: '仕事' };
    const cloud = { ...newer, taskIds: ['タスク'], pinned: true };
    const { record, copy } = mergeBothWays('notes', base, local, cloud);
    expect(record).toEqual({ ...cloud, folderId: '仕事' });
    expect(copy).toEqual({
      id: '控え',
      title: '議事録（別の端末の控え）',
      body: '<ul data-type="taskList"><li>宿題</li></ul>',
      folderId: '仕事',
      taskIds: [],
      createdAt: OPTIONS.now,
      updatedAt: OPTIONS.now,
      parentId: null,
      pinned: false,
      deletedAt: null,
      conflictOf: 'ノート',
    });
  });

  it('題名も両方で変えていたら、控えには負けた方の題名を使う', () => {
    const { record, copy } = mergeBothWays(
      'notes',
      makeNote(),
      makeNote({ ...newer, title: '新しい題名' }),
      makeNote({ ...older, title: '古い題名' }),
    );
    expect(record).toMatchObject({ title: '新しい題名' });
    expect(copy?.title).toBe('古い題名（別の端末の控え）');
  });

  it('題名を変えたのが勝った方だけなら、控えもその題名にする', () => {
    const renamed = makeNote({ ...newer, title: '新しい題名' });
    const { copy } = mergeBothWays('notes', makeNote(), renamed, older);
    expect(copy?.title).toBe('新しい題名（別の端末の控え）');
  });

  it('ページの控えは同じ親のページにする。ゴミ箱に入るときは、ふつうのノートにして見えるようにする', () => {
    const base = makeNote({ parentId: '親' });
    const a = { ...newer, parentId: '親' };
    const b = { ...older, parentId: '親' };
    expect(mergeBothWays('notes', base, a, b).copy?.parentId).toBe('親');

    const removed = { ...b, deletedAt: T1 };
    const { record, copy } = mergeBothWays('notes', base, a, removed);
    expect(record).toMatchObject({ body: '<p>新しい</p>', deletedAt: T1 });
    expect(copy).toMatchObject({ parentId: null, deletedAt: null });
  });

  it.each([
    ['負けた本文が空', ''],
    ['負けた本文が空の段落だけ', '<p></p><p><br></p>'],
    ['空白だけの違い', '<p>新 しい</p>\n'],
    ['タスクにした印だけの違い', '<p data-task-id="タスク">新しい</p>'],
  ])('%sなら、控えを作らない', (_name, body) => {
    const loser = { ...older, body };
    const { record, copy } = mergeBothWays('notes', makeNote(), newer, loser);
    expect(record).toEqual(newer);
    expect(copy).toBeNull();
  });

  it('本文を変えたのが片方だけなら、控えを作らない', () => {
    const renamed = makeNote({ title: '議事録 2', updatedAt: T2 });
    expect(mergeBothWays('notes', makeNote(), older, renamed)).toEqual({
      record: { ...older, title: '議事録 2', updatedAt: T2 },
      copy: null,
    });
  });

  it('テンプレートの本文は、新しい方だけを残す', () => {
    const template = (body: string, updatedAt: string): NoteTemplate => ({
      id: 't',
      name: '日報',
      body,
      createdAt: T0,
      updatedAt,
    });
    expect(
      mergeBothWays('noteTemplates', template('元', T0), template('A', T1), template('B', T2)),
    ).toEqual({ record: template('B', T2), copy: null });
  });
});
