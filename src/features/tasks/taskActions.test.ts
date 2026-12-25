import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDexieRepositories, openKinariDB, type KinariDB } from '../../data/dexie';
import type { Repositories } from '../../data/repositories';
import { doneStatusId } from '../../domain/completion';
import { isTaskDone } from '../../domain/task';
import type { StatusDef } from '../../domain/types';
import { createId } from '../../lib/id';
import { toastStore } from '../../state/toastStore';
import { completeTaskWithUndo } from './taskActions';

let db: KinariDB;
let repos: Repositories;
let statuses: StatusDef[];

beforeEach(async () => {
  db = openKinariDB(`kinari-test-${createId()}`);
  await db.open();
  repos = createDexieRepositories(db);
  statuses = await repos.statuses.list();
  toastStore.getState().clear();
});

afterEach(async () => {
  await db.delete();
});

/** 完了になっているタスクの名前 */
async function doneTitles(): Promise<string[]> {
  const tasks = await repos.tasks.list();
  return tasks
    .filter((task) => isTaskDone(task, statuses))
    .map((task) => task.title)
    .sort();
}

describe('completeTaskWithUndo', () => {
  it('サブタスクごと完了にし、戻すと、このとき完了になったものだけが戻る', async () => {
    const parent = await repos.tasks.create({ title: '親' });
    await repos.tasks.create({ title: '子', parentId: parent.id });
    const finished = await repos.tasks.create({ title: '前から完了', parentId: parent.id });
    await repos.tasks.update(finished.id, { statusId: doneStatusId(statuses) });

    await completeTaskWithUndo(repos, parent, statuses);
    expect(await doneTitles()).toEqual(['前から完了', '子', '親'].sort());
    const [toast] = toastStore.getState().toasts;
    expect(toast?.message).toBe(
      '「親」を完了にしました（サブタスク 1 件も含む）。「完了」で見られます',
    );

    await toast?.action?.onAction();
    expect(await doneTitles()).toEqual(['前から完了']);
  });

  it('繰り返しのタスクは、次回分に写した手順の数も知らせ、戻すと手順ごと取り消す', async () => {
    const parent = await repos.tasks.create({
      title: '月末の締め',
      dueDate: '2099-01-31',
      recurrence: { frequency: 'monthly', interval: 1, by: 'day', day: 31 },
    });
    await repos.tasks.create({ title: '仕訳の確認', parentId: parent.id });

    await completeTaskWithUndo(repos, parent, statuses);
    const [toast, next] = toastStore.getState().toasts;
    expect(next?.message).toBe('次回分を作りました（2月28日(土)・手順 1 件）');
    expect(await repos.tasks.list()).toHaveLength(4);

    await toast?.action?.onAction();
    // 取り消した次回分の知らせは、一緒に消す
    expect(toastStore.getState().toasts.map(({ id }) => id)).not.toContain(next?.id);
    expect(await repos.tasks.list()).toHaveLength(2);
    expect(await doneTitles()).toEqual([]);
    expect((await repos.tasks.get(parent.id))?.recurrence).not.toBeNull();
  });

  it('知らせが出ている間に消したものは、戻すときに触らない', async () => {
    const task = await repos.tasks.create({ title: '消すもの' });
    await completeTaskWithUndo(repos, task, statuses);
    await repos.tasks.softDelete(task.id);
    const [toast] = toastStore.getState().toasts;
    expect(toast?.message).toBe('「消すもの」を完了にしました。「完了」で見られます');

    await toast?.action?.onAction();
    const after = await repos.tasks.get(task.id);
    expect(after?.deletedAt).not.toBeNull();
    expect(after?.statusId).toBe(doneStatusId(statuses));
  });
});
