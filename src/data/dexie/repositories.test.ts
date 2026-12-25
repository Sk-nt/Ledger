import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainError, type DomainErrorCode } from '../../domain/errors';
import { MAX_SUBTASK_DEPTH } from '../../domain/hierarchy';
import { DAILY_SNAPSHOTS } from '../../domain/snapshots';
import { pagesOf } from '../../domain/notes';
import type { ID, Note, StatusDef, Task } from '../../domain/types';
import { createId, derivedId } from '../../lib/id';
import type { Repositories } from '../repositories';
import { SCHEMA_VERSION, createDexieRepositories, openKinariDB, type KinariDB } from './index';

const DAY = 24 * 60 * 60 * 1000;

let db: KinariDB;
let repos: Repositories;
let clock: number;

beforeEach(async () => {
  clock = Date.UTC(2026, 11, 1, 9, 0, 0);
  db = openKinariDB(`kinari-test-${createId()}`);
  await db.open();
  repos = createDexieRepositories(db, { now: () => new Date(clock), createId });
});

afterEach(async () => {
  await db.delete();
});

function advance(ms: number): void {
  clock += ms;
}

async function expectDomainError(promise: Promise<unknown>, code: DomainErrorCode): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
}

async function statusByName(name: string): Promise<StatusDef> {
  const status = (await repos.statuses.list()).find((s) => s.name === name);
  if (!status) throw new Error(`ステータス「${name}」がありません`);
  return status;
}

describe('データベース', () => {
  it('スキーマのバージョンが SCHEMA_VERSION と一致する', () => {
    expect(db.verno).toBe(SCHEMA_VERSION);
  });

  it('初回は既定のステータスが 4 つ作られる', async () => {
    const statuses = await repos.statuses.list();
    expect(statuses.map((s) => [s.name, s.category])).toEqual([
      ['未着手', 'todo'],
      ['進行中', 'in_progress'],
      ['完了', 'done'],
      ['保留', 'on_hold'],
    ]);
  });

  it('開き直しても既定のステータスは増えない', async () => {
    const name = db.name;
    db.close();
    db = openKinariDB(name);
    await db.open();
    expect(await db.statuses.count()).toBe(4);
  });

  it('v2 のデータベースを開くと、ビューを消し、タスクは仕分け済みにする', async () => {
    const name = `kinari-v2-${createId()}`;
    const old = new Dexie(name);
    old.version(2).stores({
      tasks: 'id, statusId, projectId, parentId, dueDate, deletedAt, *tagIds',
      statuses: 'id',
      tags: 'id',
      projects: 'id',
      views: 'id',
    });
    await old.open();
    await old.table('tasks').add({ id: 't1', title: '古いタスク', tagIds: [] });
    await old.table('views').add({ id: 'v1', name: '古いビュー' });
    old.close();

    const upgraded = openKinariDB(name);
    await upgraded.open();
    expect(upgraded.tables.map((table) => table.name)).not.toContain('views');
    expect((await upgraded.tasks.get('t1'))?.inbox).toBe(false);
    expect(upgraded.tables.map((table) => table.name)).not.toContain('triageStages');
    await upgraded.delete();
  });
});

describe('タスク', () => {
  it('作成すると既定のステータスで、末尾に追加される', async () => {
    const first = await repos.tasks.create({ title: '1 つ目' });
    const second = await repos.tasks.create({ title: '2 つ目' });
    expect(first.statusId).toBe((await statusByName('未着手')).id);
    expect(second.order).toBeGreaterThan(first.order);
    expect((await repos.tasks.list()).map((t) => t.title)).toEqual(['1 つ目', '2 つ目']);
  });

  it('更新は即時に保存され、完了にすると completedAt が入る', async () => {
    const task = await repos.tasks.create({ title: '請求書を送る' });
    advance(DAY);
    const done = await repos.tasks.update(task.id, { statusId: (await statusByName('完了')).id });
    expect(done.completedAt).toBe(new Date(clock).toISOString());
    expect(await repos.tasks.get(task.id)).toEqual(done);
  });

  it('不正な値では保存しない', async () => {
    const task = await repos.tasks.create({ title: 'テスト' });
    await expectDomainError(repos.tasks.update(task.id, { dueDate: '2026-02-30' }), 'validation');
    expect((await repos.tasks.get(task.id))?.dueDate).toBeNull();
  });

  it('存在しないタスクの更新はエラー', async () => {
    await expectDomainError(repos.tasks.update('missing', { title: 'x' }), 'not-found');
  });
});

describe('Inbox（まだ決めていないもの）', () => {
  it('ふつうの一覧には出さず、期日を付けるか「あとで」にすると一覧に出る', async () => {
    const at = new Date(clock).toISOString();
    const paper = await repos.tasks.create({ title: 'コピー用紙', undecidedAt: at });
    const call = await repos.tasks.create({ title: '折り返し', undecidedAt: at });
    expect(await repos.tasks.list()).toEqual([]);
    expect((await repos.tasks.listUndecided()).map((t) => t.id)).toEqual([paper.id, call.id]);

    await repos.tasks.update(paper.id, { dueDate: '2026-12-25' });
    await repos.tasks.update(call.id, { undecidedAt: null });
    expect((await repos.tasks.list()).map((t) => t.id)).toEqual([paper.id, call.id]);
    expect(await repos.tasks.listUndecided()).toEqual([]);
  });

  it('ゴミ箱から戻すと、まだ決めていないものに戻る', async () => {
    const task = await repos.tasks.create({
      title: 'メモ',
      undecidedAt: new Date(clock).toISOString(),
    });
    const ids = await repos.tasks.softDelete(task.id);
    expect(await repos.tasks.listUndecided()).toEqual([]);
    await repos.tasks.restore(ids);
    expect((await repos.tasks.listUndecided()).map((t) => t.id)).toEqual([task.id]);
  });
});

describe('繰り返しタスク', () => {
  // 時計は 2026-12-01（火）
  const weekly = { frequency: 'weekly' as const, interval: 1, weekdays: [1 as const] };

  it('期日がないと繰り返しは設定されない', async () => {
    const task = await repos.tasks.create({ title: 'ゴミ出し', recurrence: weekly });
    expect(task.recurrence).toBeNull();
  });

  it('完了にすると、次回分を作ってルールを移す（期日・開始日・メモ・タグを引き継ぐ）', async () => {
    const done = await statusByName('完了');
    const tag = await repos.tags.create({ name: '家', color: 'green' });
    const task = await repos.tasks.create({
      title: '週次の振り返り',
      dueDate: '2026-11-30',
      dueTime: '18:00',
      startDate: '2026-11-28',
      body: 'メモ',
      tagIds: [tag.id],
      recurrence: weekly,
    });
    advance(DAY);
    const completed = await repos.tasks.update(task.id, { statusId: done.id });
    expect(completed.recurrence).toBeNull();
    expect(completed.completedAt).not.toBeNull();

    const following = (await repos.tasks.list()).find((t) => t.recurrenceSourceId === task.id);
    expect(following).toMatchObject({
      title: '週次の振り返り',
      dueDate: '2026-12-07',
      dueTime: '18:00',
      startDate: '2026-12-05',
      body: 'メモ',
      tagIds: [tag.id],
      recurrence: weekly,
      completedAt: null,
    });
    expect(following?.statusId).not.toBe(done.id);
  });

  it('完了を取り消すと、手つかずの次回分は消えてルールが戻る', async () => {
    const done = await statusByName('完了');
    const todo = await statusByName('未着手');
    const task = await repos.tasks.create({
      title: '水やり',
      dueDate: '2026-12-01',
      recurrence: weekly,
    });
    await repos.tasks.update(task.id, { statusId: done.id });
    expect(await repos.tasks.list()).toHaveLength(2);

    advance(1000);
    const undone = await repos.tasks.update(task.id, { statusId: todo.id });
    expect(undone.recurrence).toEqual(weekly);
    expect(await repos.tasks.list()).toHaveLength(1);
  });

  it('次回分を編集したあとなら、完了を取り消しても残す', async () => {
    const done = await statusByName('完了');
    const todo = await statusByName('未着手');
    const task = await repos.tasks.create({
      title: '水やり',
      dueDate: '2026-12-01',
      recurrence: weekly,
    });
    await repos.tasks.update(task.id, { statusId: done.id });
    const following = (await repos.tasks.list()).find((t) => t.recurrenceSourceId === task.id);
    if (!following) throw new Error('次回分がありません');
    advance(1000);
    await repos.tasks.update(following.id, { title: '水やり（多め）' });
    const undone = await repos.tasks.update(task.id, { statusId: todo.id });
    expect(undone.recurrence).toBeNull();
    expect(await repos.tasks.list()).toHaveLength(2);

    // 繰り返しを付け直して、また完了にしても、残した次回分とぶつからない
    advance(1000);
    await repos.tasks.update(task.id, { recurrence: weekly });
    await repos.tasks.update(task.id, { statusId: done.id });
    expect(await repos.tasks.list()).toHaveLength(3);
    expect((await repos.tasks.get(following.id))?.title).toBe('水やり（多め）');
  });

  it('次回分の ID は元のタスクから決まる（2 台で完了にしても、同じ 1 つになるように）', async () => {
    const done = await statusByName('完了');
    const task = await repos.tasks.create({
      title: '水やり',
      dueDate: '2026-12-01',
      recurrence: weekly,
    });
    const step = await repos.tasks.create({ title: '肥料も', parentId: task.id });
    await repos.tasks.update(task.id, { statusId: done.id });
    const nextId = derivedId(task.id);
    expect(await repos.tasks.get(nextId)).toMatchObject({ recurrenceSourceId: task.id });
    expect(await repos.tasks.get(derivedId(nextId, step.id))).toMatchObject({
      recurrenceSourceId: step.id,
      parentId: nextId,
    });
  });
});

describe('繰り返しタスクの手順（サブタスク）', () => {
  const monthly = {
    frequency: 'monthly' as const,
    interval: 1,
    by: 'day' as const,
    day: 31,
  };
  const weekly = { frequency: 'weekly' as const, interval: 1, weekdays: [1 as const] };

  /** 月末の締め（12/31）と、手順（12/28。その中に 12/30）。もう 1 つは期日なしで完了ずみ */
  async function closing() {
    const done = await statusByName('完了');
    const todo = await statusByName('未着手');
    const parent = await repos.tasks.create({
      title: '月末の締め',
      dueDate: '2026-12-31',
      recurrence: monthly,
    });
    const step = await repos.tasks.create({
      title: '請求書の突き合わせ',
      parentId: parent.id,
      dueDate: '2026-12-28',
      body: '共有フォルダの一覧と比べる',
    });
    await repos.tasks.create({ title: '差額を聞く', parentId: step.id, dueDate: '2026-12-30' });
    const checked = await repos.tasks.create({ title: '仕訳の確認', parentId: parent.id });
    await repos.tasks.update(checked.id, { statusId: done.id });
    return { parent, step, done, todo };
  }

  /** 親の下の手順を、並び順に [題名, 期日] で返す */
  async function stepsOf(parentId: ID) {
    return (await repos.tasks.list())
      .filter((task) => task.parentId === parentId)
      .map((task) => [task.title, task.dueDate]);
  }

  async function nextOf(id: ID): Promise<Task> {
    const found = (await repos.tasks.list()).find((task) => task.recurrenceSourceId === id);
    if (!found) throw new Error('次回分がありません');
    return found;
  }

  it('完了にすると、手順も未完了に戻して次回分に写す（期日は親と同じだけずらす。孫も写す）', async () => {
    const { parent, step, done } = await closing();
    await repos.tasks.update(parent.id, { statusId: done.id });

    const following = await nextOf(parent.id);
    expect(following.dueDate).toBe('2027-01-31');
    expect(await stepsOf(following.id)).toEqual([
      ['請求書の突き合わせ', '2027-01-28'],
      ['仕訳の確認', null],
    ]);
    const nextStep = await nextOf(step.id);
    expect(nextStep.body).toBe('共有フォルダの一覧と比べる');
    expect(await stepsOf(nextStep.id)).toEqual([['差額を聞く', '2027-01-30']]);
    const copies = (await repos.tasks.list()).filter((task) => task.dueDate?.startsWith('2027'));
    expect(copies.every((task) => task.completedAt === null)).toBe(true);
  });

  it('ゴミ箱に入れた手順は写さない', async () => {
    const { parent, step, done } = await closing();
    await repos.tasks.softDelete(step.id);
    await repos.tasks.update(parent.id, { statusId: done.id });
    expect(await stepsOf((await nextOf(parent.id)).id)).toEqual([['仕訳の確認', null]]);
  });

  it('完了を取り消すと、写した手順も一緒に消える', async () => {
    const { parent, done, todo } = await closing();
    const before = (await repos.tasks.list()).length;
    await repos.tasks.update(parent.id, { statusId: done.id });
    advance(1000);
    const undone = await repos.tasks.update(parent.id, { statusId: todo.id });
    expect(undone.recurrence).toEqual(monthly);
    expect(await db.tasks.count()).toBe(before);
  });

  it('写した手順に手を付けたか、手順を足していたら、取り消しても残す', async () => {
    const { parent, step, done, todo } = await closing();
    await repos.tasks.update(parent.id, { statusId: done.id });
    const following = await nextOf(parent.id);
    advance(1000);
    await repos.tasks.update((await nextOf(step.id)).id, { statusId: done.id });
    expect((await repos.tasks.update(parent.id, { statusId: todo.id })).recurrence).toBeNull();
    expect(await stepsOf(following.id)).toHaveLength(2);

    const other = await repos.tasks.create({
      title: '水やり',
      dueDate: '2026-12-07',
      recurrence: weekly,
    });
    await repos.tasks.update(other.id, { statusId: done.id });
    const nextOther = await nextOf(other.id);
    await repos.tasks.create({ title: '肥料も', parentId: nextOther.id });
    await repos.tasks.update(other.id, { statusId: todo.id });
    expect(await stepsOf(nextOther.id)).toEqual([['肥料も', null]]);
  });

  it('手順にも繰り返しがあるとき、二重に作らず、取り消すと手順の繰り返しも戻る', async () => {
    const { parent, done, todo } = await closing();
    const daily = await repos.tasks.create({
      title: '入金を見る',
      parentId: parent.id,
      dueDate: '2026-12-21',
      recurrence: weekly,
    });
    // 1 回終えて、親の中に次の回（12/28）ができている
    await repos.tasks.update(daily.id, { statusId: done.id });
    const current = await nextOf(daily.id);
    expect(current).toMatchObject({ parentId: parent.id, dueDate: '2026-12-28' });

    const before = await db.tasks.count();
    advance(1000);
    await repos.tasks.update(parent.id, { statusId: done.id });
    const all = await repos.tasks.list();
    expect(all.filter((task) => task.title === '入金を見る')).toHaveLength(3);
    expect((await repos.tasks.get(current.id))?.recurrence).toBeNull();
    expect((await nextOf(current.id)).recurrence).toEqual(weekly);

    advance(1000);
    await repos.tasks.update(parent.id, { statusId: todo.id });
    expect(await db.tasks.count()).toBe(before);
    expect((await repos.tasks.get(current.id))?.recurrence).toEqual(weekly);

    // 親だけをもう一度完了にしても、繰り返しは次回分の側だけに残る
    advance(1000);
    await repos.tasks.update(parent.id, { statusId: done.id });
    expect((await repos.tasks.get(current.id))?.recurrence).toBeNull();
    expect((await nextOf(current.id)).recurrence).toEqual(weekly);
  });

  it('繰り返しの手順の、いちばん新しい回をゴミ箱に入れていたら、前の回も写さない', async () => {
    const { parent, done } = await closing();
    const step = await repos.tasks.create({
      title: 'やめた手順',
      parentId: parent.id,
      dueDate: '2026-12-21',
      recurrence: weekly,
    });
    await repos.tasks.update(step.id, { statusId: done.id });
    await repos.tasks.softDelete((await nextOf(step.id)).id);
    await repos.tasks.update(parent.id, { statusId: done.id });
    expect(await stepsOf((await nextOf(parent.id)).id)).toHaveLength(2);
  });

  it('前の回の手順だけを未完了に戻しても、次回分の手順は消えない', async () => {
    const { parent, step, done, todo } = await closing();
    await repos.tasks.update(parent.id, { statusId: done.id });
    advance(1000);
    await repos.tasks.update(step.id, { statusId: todo.id });
    expect(await stepsOf((await nextOf(parent.id)).id)).toHaveLength(2);
  });
});

describe('サブタスク', () => {
  it(`${String(MAX_SUBTASK_DEPTH)} 階層までは作れ、それより深くは作れない`, async () => {
    let parentId: ID | null = null;
    for (let depth = 0; depth <= MAX_SUBTASK_DEPTH; depth += 1) {
      const task: Task = await repos.tasks.create({ title: `深さ ${String(depth)}`, parentId });
      parentId = task.id;
    }
    await expectDomainError(repos.tasks.create({ title: '深すぎる', parentId }), 'invalid-parent');
  });

  it('自分の子孫の下には移動できない', async () => {
    const parent = await repos.tasks.create({ title: '親' });
    const child = await repos.tasks.create({ title: '子', parentId: parent.id });
    await expectDomainError(
      repos.tasks.update(parent.id, { parentId: child.id }),
      'invalid-parent',
    );
  });

  it('親を完了にすると、まだ終わっていないサブタスク（孫も）が完了になる', async () => {
    const done = await statusByName('完了');
    const doing = await statusByName('進行中');
    const parent = await repos.tasks.create({ title: '親' });
    const child = await repos.tasks.create({ title: '子', parentId: parent.id });
    const grandchild = await repos.tasks.create({ title: '孫', parentId: child.id });
    const other = await repos.tasks.create({ title: '関係ない' });
    await repos.tasks.update(child.id, { statusId: doing.id });

    await repos.tasks.update(parent.id, { statusId: done.id });
    expect((await repos.tasks.get(child.id))?.statusId).toBe(done.id);
    expect((await repos.tasks.get(child.id))?.completedAt).not.toBeNull();
    expect((await repos.tasks.get(grandchild.id))?.statusId).toBe(done.id);
    expect((await repos.tasks.get(other.id))?.statusId).not.toBe(done.id);

    // 親の完了を取り消しても、サブタスクは完了のまま
    await repos.tasks.update(parent.id, { statusId: doing.id });
    expect((await repos.tasks.get(child.id))?.statusId).toBe(done.id);
  });

  it('ゴミ箱にある親の下には作れない', async () => {
    const parent = await repos.tasks.create({ title: '親' });
    await repos.tasks.softDelete(parent.id);
    await expectDomainError(repos.tasks.create({ title: '子', parentId: parent.id }), 'not-found');
  });
});

describe('削除とゴミ箱', () => {
  it('削除するとサブタスクも一緒にゴミ箱に入り、元に戻せる', async () => {
    const parent = await repos.tasks.create({ title: '親' });
    const child = await repos.tasks.create({ title: '子', parentId: parent.id });
    const grandchild = await repos.tasks.create({ title: '孫', parentId: child.id });
    const other = await repos.tasks.create({ title: '別' });

    const deleted = await repos.tasks.softDelete(parent.id);
    expect(deleted.sort()).toEqual([parent.id, child.id, grandchild.id].sort());
    expect((await repos.tasks.list()).map((t) => t.id)).toEqual([other.id]);
    expect(await repos.tasks.listDeleted()).toHaveLength(3);

    await repos.tasks.restore(deleted);
    expect(await repos.tasks.list()).toHaveLength(4);
    expect(await repos.tasks.listDeleted()).toHaveLength(0);
  });

  it('まとめてゴミ箱に入れると、サブタスクも入り、重なりは 1 回だけ数えて、元に戻せる', async () => {
    const parent = await repos.tasks.create({ title: '親' });
    const child = await repos.tasks.create({ title: '子', parentId: parent.id });
    const single = await repos.tasks.create({ title: '一つ' });
    const keep = await repos.tasks.create({ title: '残す' });

    // 子は親と一緒に入るので、並べて渡しても 1 回だけ
    const deleted = await repos.tasks.softDeleteMany([parent.id, child.id, single.id]);
    expect([...deleted].sort()).toEqual([parent.id, child.id, single.id].sort());
    expect((await repos.tasks.list()).map((t) => t.id)).toEqual([keep.id]);
    // もうゴミ箱にあるものは飛ばす
    expect(await repos.tasks.softDeleteMany([single.id])).toEqual([]);

    await repos.tasks.restore(deleted);
    expect(await repos.tasks.list()).toHaveLength(4);
  });

  it('サブタスクだけを戻すと、ゴミ箱にある親もたどって戻す', async () => {
    const parent = await repos.tasks.create({ title: '親' });
    const child = await repos.tasks.create({ title: '子', parentId: parent.id });
    const sibling = await repos.tasks.create({ title: '兄弟', parentId: parent.id });
    await repos.tasks.softDelete(parent.id);

    const restored = await repos.tasks.restore([child.id]);
    expect(restored.sort()).toEqual([parent.id, child.id].sort());
    expect((await repos.tasks.listDeleted()).map((t) => t.id)).toEqual([sibling.id]);
  });

  it('ゴミ箱のタスクは更新できない', async () => {
    const task = await repos.tasks.create({ title: '消す' });
    await repos.tasks.softDelete(task.id);
    await expectDomainError(repos.tasks.update(task.id, { title: 'x' }), 'not-found');
  });

  it('指定日時より前にゴミ箱に入れたものだけを完全に削除する', async () => {
    const old = await repos.tasks.create({ title: '古い' });
    await repos.tasks.softDelete(old.id);
    advance(31 * DAY);
    const recent = await repos.tasks.create({ title: '新しい' });
    await repos.tasks.softDelete(recent.id);
    const active = await repos.tasks.create({ title: '残す' });

    const purged = await repos.tasks.purgeDeleted(new Date(clock - 30 * DAY));
    expect(purged).toBe(1);
    expect(await repos.tasks.get(old.id)).toBeUndefined();
    expect((await repos.tasks.listDeleted()).map((t) => t.id)).toEqual([recent.id]);
    expect((await repos.tasks.list()).map((t) => t.id)).toEqual([active.id]);
  });

  it('purge はゴミ箱のタスクとそのサブタスクだけを完全に削除する', async () => {
    const parent = await repos.tasks.create({ title: '親' });
    const child = await repos.tasks.create({ title: '子', parentId: parent.id });
    const active = await repos.tasks.create({ title: '残す' });
    const other = await repos.tasks.create({ title: '別のゴミ' });
    await repos.tasks.softDelete(parent.id);
    await repos.tasks.softDelete(other.id);

    expect(await repos.tasks.purge([parent.id, active.id])).toBe(2);
    expect(await repos.tasks.get(child.id)).toBeUndefined();
    expect(await repos.tasks.get(active.id)).toBeDefined();
    expect((await repos.tasks.listDeleted()).map((t) => t.id)).toEqual([other.id]);
  });

  it('ゴミ箱の変化を購読できる', async () => {
    const task = await repos.tasks.create({ title: '消す' });
    const seen: number[] = [];
    const unsubscribe = repos.tasks.subscribeDeleted((tasks) => {
      seen.push(tasks.length);
    });
    await vi.waitFor(() => {
      expect(seen).toContain(0);
    });
    await repos.tasks.softDelete(task.id);
    await vi.waitFor(() => {
      expect(seen.at(-1)).toBe(1);
    });
    unsubscribe();
  });
});

describe('ステータス', () => {
  it('追加・名前変更・色変更ができる', async () => {
    const created = await repos.statuses.create({
      name: 'レビュー待ち',
      color: 'purple',
      category: 'in_progress',
    });
    const updated = await repos.statuses.update(created.id, { name: '確認待ち', color: 'pink' });
    expect(updated).toMatchObject({ name: '確認待ち', color: 'pink', category: 'in_progress' });
    expect((await repos.statuses.list()).at(-1)?.id).toBe(created.id);
  });

  it('同じ名前は使えない', async () => {
    await expectDomainError(
      repos.statuses.create({ name: ' 完了 ', color: 'red', category: 'done' }),
      'duplicate-name',
    );
  });

  it('削除すると、そのステータスのタスクは移し先に移り、completedAt も合わせる', async () => {
    await repos.statuses.create({ name: 'アーカイブ', color: 'gray', category: 'done' });
    const done = await statusByName('完了');
    const todo = await statusByName('未着手');
    const task = await repos.tasks.create({ title: '終わった', statusId: done.id });
    expect(task.completedAt).not.toBeNull();

    await repos.statuses.remove(done.id, todo.id);
    const moved = await repos.tasks.get(task.id);
    expect(moved?.statusId).toBe(todo.id);
    expect(moved?.completedAt).toBeNull();
    expect(await repos.statuses.list()).toHaveLength(4);
  });

  it('種類が「完了」の最後の 1 つは、削除も種類の変更もできない', async () => {
    const done = await statusByName('完了');
    const todo = await statusByName('未着手');
    await expectDomainError(repos.statuses.remove(done.id, todo.id), 'last-done-status');
    await expectDomainError(
      repos.statuses.update(done.id, { category: 'todo' }),
      'last-done-status',
    );
    await repos.statuses.create({ name: '終了', color: 'gray', category: 'done' });
    await repos.statuses.update(done.id, { category: 'todo' });
    expect((await statusByName('完了')).category).toBe('todo');
  });

  it('カテゴリを完了に変えると、そのステータスのタスクに completedAt が入る', async () => {
    const onHold = await statusByName('保留');
    const task = await repos.tasks.create({ title: '保留中', statusId: onHold.id });
    await repos.statuses.update(onHold.id, { category: 'done' });
    expect((await repos.tasks.get(task.id))?.completedAt).not.toBeNull();
  });

  it('移し先が不正なら削除しない', async () => {
    const done = await statusByName('完了');
    await expectDomainError(repos.statuses.remove(done.id, done.id), 'invalid-replacement');
    await expectDomainError(repos.statuses.remove(done.id, 'missing'), 'invalid-replacement');
  });

  it('最後の 1 つは削除できない', async () => {
    const statuses = await repos.statuses.list();
    const keep = await statusByName('完了');
    const rest = statuses.filter((status) => status.id !== keep.id);
    for (const status of rest) {
      await repos.statuses.remove(status.id, keep.id);
    }
    await expectDomainError(repos.statuses.remove(keep.id, keep.id), 'last-status');
  });
});

describe('タグ', () => {
  it('名前順に並び、削除するとタスクからも外れる', async () => {
    const work = await repos.tags.create({ name: '仕事', color: 'blue' });
    const home = await repos.tags.create({ name: 'いえ', color: 'green' });
    expect((await repos.tags.list()).map((t) => t.name)).toEqual(['いえ', '仕事']);

    const task = await repos.tasks.create({ title: '資料', tagIds: [work.id, home.id] });
    await repos.tags.remove(work.id);
    expect((await repos.tasks.get(task.id))?.tagIds).toEqual([home.id]);
  });

  it('同じ名前は使えない（大文字・小文字は区別しない）', async () => {
    await repos.tags.create({ name: 'Work', color: 'blue' });
    await expectDomainError(repos.tags.create({ name: 'work', color: 'red' }), 'duplicate-name');
  });
});

describe('プロジェクト', () => {
  it('プロジェクトを削除しても、タスクは残り、指定だけ外れる', async () => {
    const project = await repos.projects.create({ name: '引っ越し', color: 'orange', icon: '📦' });
    const task = await repos.tasks.create({ title: '段ボール', projectId: project.id });

    await repos.projects.remove(project.id);
    expect((await repos.tasks.get(task.id))?.projectId).toBeNull();
    expect(await repos.projects.list()).toHaveLength(0);
  });

  it('アイコンは 1 文字に整え、アーカイブできる', async () => {
    const project = await repos.projects.create({ name: '旅行', color: 'blue', icon: ' 🧳と' });
    expect(project.icon).toBe('🧳');
    const archived = await repos.projects.update(project.id, { archived: true, icon: '' });
    expect(archived.archived).toBe(true);
    expect(archived.icon).toBe('');
  });
});

describe('Inbox', () => {
  it('Inbox に入れて作り、仕分けると外れる', async () => {
    const task = await repos.tasks.create({ title: '思いつき', inbox: true });
    expect(task.inbox).toBe(true);
    const sorted = await repos.tasks.update(task.id, { inbox: false });
    expect(sorted.inbox).toBe(false);
    expect((await repos.tasks.create({ title: 'ふつう' })).inbox).toBe(false);
  });

  it('ほかの項目を変えても Inbox からは外れない', async () => {
    const task = await repos.tasks.create({ title: 'メモ', inbox: true });
    expect((await repos.tasks.update(task.id, { title: 'メモ 2' })).inbox).toBe(true);
  });
});

describe('バックアップ', () => {
  it('全データを取り出し、そのまま置き換えられる（ゴミ箱のタスクも含む）', async () => {
    const tag = await repos.tags.create({ name: '仕事', color: 'blue' });
    const kept = await repos.tasks.create({ title: '残す', tagIds: [tag.id] });
    const trashed = await repos.tasks.create({ title: '消した' });
    await repos.tasks.softDelete(trashed.id);
    const snapshot = await repos.backup.exportAll();
    expect(snapshot.tasks).toHaveLength(2);

    await repos.tasks.create({ title: 'あとで足した' });
    await repos.tags.create({ name: '家', color: 'green' });
    await repos.backup.replaceAll(snapshot);

    expect((await repos.tasks.list()).map((t) => t.id)).toEqual([kept.id]);
    expect((await repos.tasks.listDeleted()).map((t) => t.id)).toEqual([trashed.id]);
    expect((await repos.tags.list()).map((t) => t.name)).toEqual(['仕事']);
  });

  it('途中で失敗したら、元のデータのまま残す', async () => {
    const task = await repos.tasks.create({ title: '元のデータ' });
    const snapshot = await repos.backup.exportAll();
    // 同じ ID のタグが 2 つあると、追加の途中で失敗する
    const duplicate = { id: 'dup', name: '重複', color: 'gray' as const };
    await expect(
      repos.backup.replaceAll({ ...snapshot, tasks: [], tags: [duplicate, duplicate] }),
    ).rejects.toThrow();
    expect((await repos.tasks.list()).map((t) => t.id)).toEqual([task.id]);
  });
});

describe('変更の購読', () => {
  it('タスクが変わるたびに最新の一覧が届く', async () => {
    const received: Task[][] = [];
    const unsubscribe = repos.tasks.subscribe((tasks) => {
      received.push(tasks);
    });
    try {
      await vi.waitFor(() => {
        expect(received.at(-1)).toEqual([]);
      });
      await repos.tasks.create({ title: '届くか' });
      await vi.waitFor(() => {
        expect(received.at(-1)?.map((t) => t.title)).toEqual(['届くか']);
      });
    } finally {
      unsubscribe();
    }
  });
});

describe('ノートとフォルダ', () => {
  it('フォルダの中にフォルダを作れ、消すと中のノートは親のフォルダへ移る', async () => {
    const work = await repos.noteFolders.create({ name: '仕事', parentId: null });
    const meeting = await repos.noteFolders.create({ name: '会議', parentId: work.id });
    const weekly = await repos.noteFolders.create({ name: '週次', parentId: meeting.id });
    const note = await repos.notes.create({ title: '議事録', folderId: weekly.id });

    await repos.noteFolders.remove(meeting.id);

    expect((await repos.noteFolders.list()).map((f) => f.name)).toEqual(['仕事']);
    expect((await repos.notes.get(note.id))?.folderId).toBe(work.id);
  });

  it('ない親のフォルダには作れない', async () => {
    await expectDomainError(
      repos.noteFolders.create({ name: '迷子', parentId: 'none' }),
      'not-found',
    );
  });

  it('ノートを更新すると、紐づけたタスクの重複を除き、更新日時が進む', async () => {
    const task = await repos.tasks.create({ title: '見積もり' });
    const note = await repos.notes.create({ title: 'メモ' });
    advance(1000);
    const updated = await repos.notes.update(note.id, {
      body: '# 見出し',
      taskIds: [task.id, task.id],
    });
    expect(updated.taskIds).toEqual([task.id]);
    expect(updated.updatedAt > note.updatedAt).toBe(true);
    expect(await db.notes.where('taskIds').equals(task.id).count()).toBe(1);
  });

  it('バックアップにノートとフォルダが含まれ、そのまま戻せる', async () => {
    const folder = await repos.noteFolders.create({ name: '資料', parentId: null });
    await repos.notes.create({ title: '残す', folderId: folder.id });
    const snapshot = await repos.backup.exportAll();
    expect(snapshot.notes).toHaveLength(1);
    expect(snapshot.noteFolders).toHaveLength(1);

    await repos.notes.create({ title: 'あとで足した' });
    await repos.backup.replaceAll(snapshot);
    expect((await repos.notes.list()).map((n) => n.title)).toEqual(['残す']);
  });
});

describe('予定', () => {
  it('作る・変える・消す・戻す。終わりが始まりより前なら作れない', async () => {
    const created = await repos.events.create({
      title: ' 定例 ',
      startDate: '2026-12-14',
      startTime: '10:00',
      endTime: '11:00',
      recurrence: { frequency: 'weekly', interval: 1, weekdays: [1] },
    });
    expect(created.title).toBe('定例');
    expect(created.endDate).toBe('2026-12-14');
    expect(created.recurrence).toEqual({ frequency: 'weekly', interval: 1, weekdays: [1] });

    const moved = await repos.events.update(created.id, { startTime: '13:00', endTime: '14:00' });
    expect(moved.startTime).toBe('13:00');
    await expect(repos.events.update(created.id, { endTime: '12:00' })).rejects.toThrow('終了時刻');
    await expect(
      repos.events.create({ startDate: '2026-12-14', endDate: '2026-12-13' }),
    ).rejects.toThrow('終了日');

    await repos.events.softDelete([created.id]);
    expect(await repos.events.list()).toHaveLength(0);
    await expectDomainError(repos.events.update(created.id, { title: '変える' }), 'not-found');
    await repos.events.restore([created.id]);
    expect((await repos.events.list()).map((e) => e.startTime)).toEqual(['13:00']);

    const snapshot = await repos.backup.exportAll();
    expect(snapshot.events).toHaveLength(1);
  });

  it('消すとゴミ箱に入り、30 日の整理か「完全に削除」で消える', async () => {
    const [old, recent, live] = await Promise.all(
      ['古い', '新しい', '残す'].map((title) =>
        repos.events.create({ title, startDate: '2026-12-14' }),
      ),
    );
    if (!old || !recent || !live) throw new Error('予定がありません');
    await repos.events.softDelete([old.id]);
    advance(31 * DAY);
    await repos.events.softDelete([recent.id]);
    expect((await repos.events.listDeleted()).map((e) => e.title)).toEqual(['新しい', '古い']);
    // バックアップには、ゴミ箱の予定も入る
    expect((await repos.backup.exportAll()).events).toHaveLength(3);

    expect(await repos.events.purgeDeleted(new Date(clock - 30 * DAY))).toBe(1);
    // ゴミ箱に入っていないものは、完全に削除しない
    expect(await repos.events.purge([recent.id, live.id])).toBe(1);
    expect((await repos.events.list()).map((e) => e.title)).toEqual(['残す']);
    expect(await repos.events.listDeleted()).toEqual([]);
  });
});

describe('カレンダーのリスト', () => {
  it('はじめからメインがあり、新しいリストは後ろに並ぶ', async () => {
    expect((await repos.calendarLists.list()).map((list) => list.name)).toEqual(['メイン']);
    await repos.calendarLists.create({ name: '仕事', color: 'green' });
    expect((await repos.calendarLists.list()).map((list) => list.name)).toEqual(['メイン', '仕事']);
  });

  it('メインの名前・色を変えられ、消せない', async () => {
    await repos.calendarLists.update('main', { name: 'ふだん', color: 'red' });
    const [main] = await repos.calendarLists.list();
    expect(main).toMatchObject({ id: 'main', name: 'ふだん', color: 'red' });
    await expectDomainError(repos.calendarLists.remove('main'), 'validation');
  });

  it('同じ名前のリストは作れない', async () => {
    await repos.calendarLists.create({ name: '仕事', color: 'green' });
    await expectDomainError(
      repos.calendarLists.create({ name: ' 仕事 ', color: 'blue' }),
      'duplicate-name',
    );
  });

  it('リストを消すと、その予定とタスクはメインに戻る', async () => {
    const work = await repos.calendarLists.create({ name: '仕事', color: 'green' });
    const event = await repos.events.create({ startDate: '2026-12-02', listId: work.id });
    const task = await repos.tasks.create({ title: '報告書', calendarListId: work.id });
    expect(event.listId).toBe(work.id);
    await repos.calendarLists.remove(work.id);
    expect((await repos.events.list())[0]?.listId).toBeNull();
    expect((await repos.tasks.get(task.id))?.calendarListId).toBeNull();
  });
});

describe('ノートのページと写真・PDF', () => {
  const photo = {
    name: 'photo.png',
    mime: 'image/png',
    size: 10,
    width: 1,
    height: 1,
    dataUrl: 'data:image/png;base64,AAAA',
  };

  it('ノートの中にページを作れ、ページの中には作れない', async () => {
    const root = await repos.notes.create({ title: '旅行' });
    const page = await repos.notes.create({ title: '持ち物', parentId: root.id });
    expect(page.parentId).toBe(root.id);
    expect(root.parentId).toBeNull();
    await expectDomainError(repos.notes.create({ parentId: page.id }), 'validation');
    await expectDomainError(repos.notes.create({ parentId: 'gone' }), 'not-found');
  });

  it('写真は同期する表、大きな PDF はこの端末だけの表に入り、どちらからも読める', async () => {
    const note = await repos.notes.create({ title: 'メモ' });
    const synced = await repos.noteFiles.add(note.id, photo, false);
    const local = await repos.noteFiles.add(
      note.id,
      {
        ...photo,
        name: 'big.pdf',
        mime: 'application/pdf',
        dataUrl: 'data:application/pdf;base64,AA',
      },
      true,
    );
    expect(await repos.noteFiles.get(synced.id)).toMatchObject({
      local: false,
      file: { name: 'photo.png' },
    });
    expect(await repos.noteFiles.get(local.id)).toMatchObject({
      local: true,
      file: { name: 'big.pdf' },
    });
    expect(await repos.noteFiles.get('gone')).toBeUndefined();
    // バックアップにも両方入る
    const snapshot = await repos.backup.exportAll();
    expect(snapshot.noteFiles).toHaveLength(1);
    expect(snapshot.localNoteFiles).toHaveLength(1);
  });

  it('ノートを消すとページと一緒にゴミ箱に入り、すぐの「元に戻す」で戻る', async () => {
    const root = await repos.notes.create({ title: '旅行' });
    const page = await repos.notes.create({ title: '持ち物', parentId: root.id });
    const file = await repos.noteFiles.add(page.id, photo, false);
    const removed = await repos.notes.remove(root.id);
    expect(removed.notes.map((n) => n.id).sort()).toEqual([root.id, page.id].sort());
    expect(await repos.notes.list()).toEqual([]);
    expect(await repos.notes.get(root.id)).toBeUndefined();
    expect((await repos.notes.listDeleted()).map((n) => n.id).sort()).toEqual(
      [root.id, page.id].sort(),
    );
    // 写真・PDF は、完全に削除するまで残る
    expect((await repos.noteFiles.get(file.id))?.file.id).toBe(file.id);

    await repos.notes.restore(removed);
    expect((await repos.notes.list()).map((n) => n.id).sort()).toEqual([root.id, page.id].sort());
    expect(await repos.notes.listDeleted()).toEqual([]);
  });

  it('まとめてゴミ箱に入れ、まとめて戻せる（ページと親を両方選んでも 1 回ずつ）', async () => {
    const root = await repos.notes.create({ title: '旅行' });
    const page = await repos.notes.create({ title: '持ち物', parentId: root.id });
    const other = await repos.notes.create({ title: 'メモ' });
    const removed = await repos.notes.removeMany([page.id, root.id, other.id, 'gone']);
    expect(removed.notes.map((n) => n.id).sort()).toEqual([root.id, page.id, other.id].sort());
    expect(await repos.notes.list()).toEqual([]);

    await repos.notes.restore(removed);
    expect((await repos.notes.list()).map((n) => n.id).sort()).toEqual(
      [root.id, page.id, other.id].sort(),
    );
  });

  it('まとめて変えるとき、1 件でも失敗したら何も変えない', async () => {
    const folder = await repos.noteFolders.create({ name: '仕事', parentId: null });
    const note = await repos.notes.create({ title: 'メモ' });
    await expectDomainError(
      repos.notes.updateMany([
        { id: note.id, patch: { folderId: folder.id } },
        { id: 'gone', patch: { folderId: folder.id } },
      ]),
      'not-found',
    );
    expect((await repos.notes.get(note.id))?.folderId).toBeNull();

    const moved = await repos.notes.updateMany([{ id: note.id, patch: { folderId: folder.id } }]);
    expect(moved.map((n) => n.folderId)).toEqual([folder.id]);
  });

  it('まとめて作るとき、1 件でも失敗したら何も作らない', async () => {
    await expectDomainError(
      repos.notes.createMany([{ title: '残らない' }, { parentId: 'gone' }]),
      'not-found',
    );
    expect(await repos.notes.list()).toEqual([]);
    const created = await repos.notes.createMany([{ title: 'A' }, { title: 'B' }]);
    expect(created.map((n) => n.title)).toEqual(['A', 'B']);
  });

  it('ゴミ箱から戻すと、一緒に入ったページも戻る。完全に削除すると写真・PDF も消える', async () => {
    const root = await repos.notes.create({ title: '旅行' });
    const page = await repos.notes.create({ title: '持ち物', parentId: root.id });
    const file = await repos.noteFiles.add(page.id, photo, false);
    await repos.notes.remove(root.id);
    await repos.notes.restoreDeleted([root.id]);
    expect((await repos.notes.list()).map((n) => n.id).sort()).toEqual([root.id, page.id].sort());

    await repos.notes.remove(root.id);
    expect(await repos.notes.purge([root.id])).toBe(2);
    expect(await repos.notes.listDeleted()).toEqual([]);
    expect(await repos.noteFiles.get(file.id)).toBeUndefined();
  });

  it('複製したノートでも使っている写真・PDF は、元を完全に削除しても残り、最後の 1 つを消すと消える', async () => {
    const original = await repos.notes.create({ title: '元' });
    const file = await repos.noteFiles.add(original.id, photo, false);
    const local = await repos.noteFiles.add(original.id, photo, true);
    const unused = await repos.noteFiles.add(original.id, photo, false);
    const body = [file, local]
      .map(({ id }) => `<figure data-note-file="${id}" data-kind="image"></figure>`)
      .join('');
    await repos.notes.update(original.id, { body });
    const [copy] = await repos.notes.createMany([{ title: '元（コピー）', body }]);
    if (!copy) throw new Error('複製できませんでした');

    await repos.notes.remove(original.id);
    await repos.notes.purge([original.id]);
    expect((await repos.noteFiles.get(file.id))?.file.noteId).toBe(copy.id);
    expect(await repos.noteFiles.get(local.id)).toMatchObject({
      local: true,
      file: { noteId: copy.id },
    });
    expect(await repos.noteFiles.get(unused.id)).toBeUndefined();

    await repos.notes.remove(copy.id);
    await repos.notes.purge([copy.id]);
    expect(await repos.noteFiles.get(file.id)).toBeUndefined();
    expect(await repos.noteFiles.get(local.id)).toBeUndefined();
  });

  it('テンプレートで使っている写真は、元のノートを完全に削除しても残る', async () => {
    const note = await repos.notes.create({ title: '元' });
    const file = await repos.noteFiles.add(note.id, photo, false);
    const body = `<figure data-note-file="${file.id}" data-kind="image"></figure>`;
    await repos.notes.update(note.id, { body });
    await repos.noteTemplates.create({ name: '写真つき', body });
    await repos.notes.remove(note.id);
    await repos.notes.purge([note.id]);
    expect((await repos.noteFiles.get(file.id))?.file.id).toBe(file.id);
  });

  it('ページだけを戻すと、ゴミ箱にある親のノートも戻る', async () => {
    const root = await repos.notes.create({ title: '旅行' });
    const page = await repos.notes.create({ title: '持ち物', parentId: root.id });
    await repos.notes.remove(page.id);
    await repos.notes.remove(root.id);
    await repos.notes.restoreDeleted([page.id]);
    expect((await repos.notes.list()).map((n) => n.id).sort()).toEqual([root.id, page.id].sort());
  });

  it('30 日より前にゴミ箱に入れたノートは、整理で完全に削除する', async () => {
    const note = await repos.notes.create({ title: '古いメモ' });
    await repos.notes.remove(note.id);
    expect(await repos.notes.purgeDeleted(new Date(clock - 60_000))).toBe(0);
    expect(await repos.notes.purgeDeleted(new Date(clock + DAY))).toBe(1);
    expect(await repos.notes.listDeleted()).toEqual([]);
  });

  it('ページは別のノートへ移せ、ページの中やページを持つノートへは移せない', async () => {
    const a = await repos.notes.create({ title: 'A' });
    const b = await repos.notes.create({ title: 'B' });
    const page = await repos.notes.create({ title: '持ち物', parentId: a.id });
    expect((await repos.notes.update(page.id, { parentId: b.id })).parentId).toBe(b.id);
    await expectDomainError(repos.notes.update(a.id, { parentId: page.id }), 'validation');
    await expectDomainError(repos.notes.update(b.id, { parentId: a.id }), 'validation');
    await expectDomainError(repos.notes.update(page.id, { parentId: 'gone' }), 'not-found');
  });

  describe('ページの並び替え', () => {
    async function threePages() {
      const folder = await repos.noteFolders.create({ name: '仕事', parentId: null });
      const root = await repos.notes.create({ title: '親', folderId: folder.id });
      await repos.notes.update(root.id, { pinned: true });
      const pages: Note[] = [];
      for (const title of ['甲', '乙', '丙']) {
        advance(1000);
        pages.push(await repos.notes.create({ title, parentId: root.id }));
      }
      const [first, second, third] = pages;
      if (!first || !second || !third) throw new Error('ページがありません');
      advance(1000);
      return { folder, root, first, second, third };
    }
    const titlesOf = async (rootId: ID) =>
      pagesOf(rootId, await repos.notes.list()).map((page) => page.title);

    it('この順に並び、更新日時は変わらない。あとから作ったページは後ろに付く', async () => {
      const { root, first, second, third } = await threePages();
      await repos.notes.arrangePages([root.id, third.id, first.id, second.id]);
      expect(await titlesOf(root.id)).toEqual(['丙', '甲', '乙']);
      expect((await repos.notes.get(third.id))?.updatedAt).toBe(third.updatedAt);
      await repos.notes.create({ title: '丁', parentId: root.id });
      expect(await titlesOf(root.id)).toEqual(['丙', '甲', '乙', '丁']);
    });

    it('先頭に置いたページがメインページになり、フォルダとピン留めを引き継ぐ。元の順で戻せる', async () => {
      const { folder, root, first, second, third } = await threePages();
      await repos.notes.arrangePages([second.id, root.id, first.id, third.id]);
      expect(await repos.notes.get(second.id)).toMatchObject({
        parentId: null,
        folderId: folder.id,
        pinned: true,
      });
      expect(await repos.notes.get(root.id)).toMatchObject({
        parentId: second.id,
        folderId: null,
        pinned: false,
      });
      expect(await titlesOf(second.id)).toEqual(['親', '甲', '丙']);

      await repos.notes.arrangePages([root.id, first.id, second.id, third.id]);
      expect(await repos.notes.get(root.id)).toMatchObject({
        parentId: null,
        folderId: folder.id,
        pinned: true,
      });
      expect(await titlesOf(root.id)).toEqual(['甲', '乙', '丙']);
    });

    it('入れ替える前にゴミ箱に入れたページは、戻すと新しいメインページの中に出る', async () => {
      const { root, first, second, third } = await threePages();
      const removed = await repos.notes.remove(third.id);
      await repos.notes.arrangePages([first.id, root.id, second.id]);
      await repos.notes.restoreDeleted([third.id]);
      expect(await titlesOf(first.id)).toContain('丙');
      // すぐの「元に戻す」は消す前の中身で戻すが、それでも同じノートの中に出る
      await repos.notes.restore(removed);
      expect(await titlesOf(first.id)).toContain('丙');
    });

    it('別のノートのページが混ざっているか、なくなったページがあれば、何も変えない', async () => {
      const { root, first, second, third } = await threePages();
      const other = await repos.notes.create({ title: '別' });
      const page = await repos.notes.create({ title: '別のページ', parentId: other.id });
      await expectDomainError(repos.notes.arrangePages([first.id, root.id, page.id]), 'validation');
      await expectDomainError(repos.notes.arrangePages([first.id, 'gone']), 'not-found');
      expect(await titlesOf(root.id)).toEqual([first.title, second.title, third.title]);
    });

    it('別のノートへ移したページは、移した先の後ろに付く', async () => {
      const { root, first, second, third } = await threePages();
      await repos.notes.arrangePages([root.id, third.id, first.id, second.id]);
      const other = await repos.notes.create({ title: '別' });
      await repos.notes.create({ title: '前からある', parentId: other.id });
      advance(1000);
      const late = await repos.notes.create({ title: '戊', parentId: root.id });
      await repos.notes.arrangePages([root.id, late.id, third.id, first.id, second.id]);
      await repos.notes.update(late.id, { parentId: other.id });
      expect(await titlesOf(other.id)).toEqual(['前からある', '戊']);
    });
  });

  it('何も書いていないノートだけを、ゴミ箱に入れずに消す', async () => {
    const empty = await repos.notes.create({});
    const titled = await repos.notes.create({ title: '題名' });
    const written = await repos.notes.create({ body: '<p>本文</p>' });
    const parent = await repos.notes.create({});
    const page = await repos.notes.create({ parentId: parent.id });
    expect(await repos.notes.removeIfEmpty(empty.id)).toBe(true);
    for (const note of [titled, written, parent]) {
      expect(await repos.notes.removeIfEmpty(note.id)).toBe(false);
    }
    expect(await repos.notes.removeIfEmpty('gone')).toBe(false);
    expect((await repos.notes.list()).map((n) => n.id).sort()).toEqual(
      [titled.id, written.id, parent.id, page.id].sort(),
    );
    expect(await repos.notes.listDeleted()).toEqual([]);
  });

  it('ページだけを消すと、親のノートは残る', async () => {
    const root = await repos.notes.create({ title: '旅行' });
    const page = await repos.notes.create({ title: '持ち物', parentId: root.id });
    await repos.notes.remove(page.id);
    expect((await repos.notes.list()).map((n) => n.id)).toEqual([root.id]);
  });
});

describe('ノートのテンプレート', () => {
  it('名前順に並び、名前を変えられ、消しても元に戻せる', async () => {
    const minutes = await repos.noteTemplates.create({ name: ' 議事録 ', body: '<p>議題</p>' });
    await repos.noteTemplates.create({ name: 'あいさつ', body: '<p>お世話になります</p>' });
    expect((await repos.noteTemplates.list()).map((t) => t.name)).toEqual(['あいさつ', '議事録']);

    await repos.noteTemplates.rename(minutes.id, '会議のメモ');
    const [, renamed] = await repos.noteTemplates.list();
    expect(renamed).toMatchObject({ name: '会議のメモ', body: '<p>議題</p>' });
    await expectDomainError(repos.noteTemplates.create({ name: ' ', body: '' }), 'validation');

    if (!renamed) throw new Error('テンプレートがありません');
    await repos.noteTemplates.remove(renamed.id);
    expect(await repos.noteTemplates.list()).toHaveLength(1);
    await repos.noteTemplates.restore(renamed);
    expect(await repos.noteTemplates.list()).toContainEqual(renamed);
  });
});

describe('自動の控え', () => {
  const photo = {
    name: '写真.png',
    mime: 'image/png',
    size: 3,
    width: 1,
    height: 1,
    dataUrl: 'data:image/png;base64,AAAA',
  };

  it('1 日 1 回だけ取り、何も書いていないうちは取らない', async () => {
    expect(await repos.snapshots.takeDaily()).toBe(false);
    await repos.tasks.create({ title: '一つ目' });
    expect(await repos.snapshots.takeDaily()).toBe(true);
    expect(await repos.snapshots.takeDaily()).toBe(false);
    advance(DAY);
    expect(await repos.snapshots.takeDaily()).toBe(true);
    const list = await repos.snapshots.list();
    expect(list.map((info) => [info.reason, info.counts.tasks])).toEqual([
      ['daily', 1],
      ['daily', 1],
    ]);
  });

  it('取った時点のデータに戻せる（完全に消した写真も戻る）', async () => {
    const task = await repos.tasks.create({ title: '戻したいタスク' });
    const note = await repos.notes.create({ title: '写真つき' });
    const file = await repos.noteFiles.add(note.id, photo, false);
    const local = await repos.noteFiles.add(note.id, { ...photo, name: '大きい.pdf' }, true);
    await repos.notes.update(note.id, {
      body: `<figure data-note-file="${file.id}"></figure><figure data-note-file="${local.id}"></figure>`,
    });
    await repos.snapshots.take('beforeDelete');
    const [info] = await repos.snapshots.list();
    if (!info) throw new Error('控えがありません');
    expect(info.counts).toEqual({ tasks: 1, notes: 1, events: 0 });

    await repos.tasks.softDelete(task.id);
    await repos.tasks.purge([task.id]);
    await repos.notes.remove(note.id);
    await repos.notes.purge([note.id]);
    expect(await repos.noteFiles.get(file.id)).toBeUndefined();

    const { data, lostFiles } = await repos.snapshots.load(info.id);
    expect(lostFiles).toBe(0);
    await repos.backup.replaceAll(data);
    expect((await repos.tasks.list()).map((t) => t.title)).toEqual(['戻したいタスク']);
    expect(await repos.noteFiles.get(file.id)).toEqual({ file, local: false });
    expect(await repos.noteFiles.get(local.id)).toEqual({ file: local, local: true });
  });

  it('残す数を超えた控えは消え、なくなった控えは読めない', async () => {
    await repos.tasks.create({ title: '一つ目' });
    await repos.snapshots.takeDaily();
    const [first] = await repos.snapshots.list();
    for (let day = 0; day < DAILY_SNAPSHOTS; day += 1) {
      advance(DAY);
      await repos.snapshots.takeDaily();
    }
    expect(await repos.snapshots.list()).toHaveLength(DAILY_SNAPSHOTS);
    await expectDomainError(repos.snapshots.load(first?.id ?? ''), 'not-found');
  });

  it('渡したデータ（クラウドにあったものなど）も控えとして残せる', async () => {
    await repos.tasks.create({ title: 'クラウドのタスク' });
    const cloud = await repos.backup.exportAll();
    await repos.snapshots.keep('syncCloud', cloud);
    const [info] = await repos.snapshots.list();
    expect(info?.reason).toBe('syncCloud');
    expect((await repos.snapshots.load(info?.id ?? '')).data.tasks).toEqual(cloud.tasks);
  });

  it('初めての同期の控えにも、この端末だけの PDF と、タスクのないデータが入る', async () => {
    const note = await repos.notes.create({ title: '大きい資料' });
    const local = await repos.noteFiles.add(note.id, photo, true);
    await repos.snapshots.keep('syncDevice', await repos.backup.exportAll());
    const [info] = await repos.snapshots.list();
    const { data } = await repos.snapshots.load(info?.id ?? '');
    expect(data.localNoteFiles).toEqual([local]);

    await repos.backup.replaceAll({ ...data, tasks: [], notes: [], localNoteFiles: [] });
    await repos.projects.create({ name: '経理', color: 'blue', icon: '' });
    advance(1000);
    await repos.snapshots.take('beforeImport');
    expect((await repos.snapshots.list())[0]?.reason).toBe('beforeImport');
  });

  it('途中で失敗した控えは何も残さず、前の控えを押し出さない', async () => {
    const note = await repos.notes.create({ title: '写真つき' });
    await repos.snapshots.take('beforeImport');
    await repos.noteFiles.add(note.id, photo, false);
    const failing = vi.spyOn(db.noteFiles, 'get').mockRejectedValue(new Error('読めません'));
    advance(1000);
    await expect(repos.snapshots.take('beforeRestore')).rejects.toThrow('読めません');
    expect((await repos.snapshots.list()).map((info) => info.reason)).toEqual(['beforeImport']);

    // 毎日の控えは、写真を残せなくても文字のデータだけで取る
    expect(await repos.snapshots.takeDaily()).toBe(true);
    failing.mockRestore();
    const [daily] = await repos.snapshots.list();
    expect((await repos.snapshots.load(daily?.id ?? '')).data.notes).toHaveLength(1);
  });
});

describe('色をそろえる', () => {
  it('新しいものは、色を選ばなければ置き場所の色に合わせる', async () => {
    const plain = await repos.tasks.create({ title: '選ばない' });
    expect(plain).toMatchObject({ color: null, colorFollows: true });
    const picked = await repos.tasks.create({ title: '選ぶ', color: 'pink' });
    expect(picked).toMatchObject({ color: 'pink', colorFollows: false });
    // 選んだ色をやめると、また合わせる
    expect(await repos.tasks.update(picked.id, { color: null })).toMatchObject({
      color: null,
      colorFollows: true,
    });
    expect(await repos.events.create({ title: '予定', startDate: '2026-12-14' })).toMatchObject({
      color: null,
      colorFollows: true,
    });
  });

  it('前の自動の色も選んだ色もそろえ、直した日は変えない。元に戻せる', async () => {
    const old = await repos.tasks.create({ title: '前のもの' });
    // 2026-12-25 より前のものには、合わせる印がない
    await db.tasks.update(old.id, { colorFollows: undefined });
    const picked = await repos.tasks.create({ title: '選んだもの', color: 'pink' });
    const event = await repos.events.create({
      title: '予定',
      startDate: '2026-12-14',
      color: 'red',
    });
    advance(DAY);

    const before = await repos.colors.followAll();
    expect(before).toHaveLength(3);
    expect(await repos.tasks.get(picked.id)).toMatchObject({
      color: null,
      colorFollows: true,
      updatedAt: picked.updatedAt,
    });
    // もうそろっているので、2 回目は何も変えない
    expect(await repos.colors.followAll()).toEqual([]);

    // そろえたあとに選んだ色は、元に戻しても残る
    await repos.events.update(event.id, { color: 'green' });
    await repos.colors.restore(before);
    expect((await repos.tasks.get(old.id))?.colorFollows).toBe(false);
    expect((await repos.tasks.get(picked.id))?.color).toBe('pink');
    expect((await repos.events.get(event.id))?.color).toBe('green');
  });
});
