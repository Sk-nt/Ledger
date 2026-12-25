import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDexieRepositories, openKinariDB, type KinariDB } from '../../data/dexie';
import type { Repositories } from '../../data/repositories';
import type { ID } from '../../domain/types';
import { createId } from '../../lib/id';
import { runToastAction, toastStore } from '../../state/toastStore';
import { keepAsOrdinaryNote, keepOtherBody, swapWithOriginal } from './noteConflictActions';

let db: KinariDB;
let repos: Repositories;

beforeEach(async () => {
  db = openKinariDB(`kinari-test-${createId()}`);
  await db.open();
  repos = createDexieRepositories(db, { now: () => new Date(), createId });
});

afterEach(async () => {
  toastStore.getState().clear();
  await db.delete();
});

const bodyOf = async (id: ID) => (await repos.notes.get(id))?.body;

async function createPair() {
  const original = await repos.notes.create({ title: '議事録', body: '<p>元</p>' });
  const copy = await repos.notes.create({
    title: '議事録（別の端末の控え）',
    body: '<p>控え</p>',
    conflictOf: original.id,
  });
  return { original, copy };
}

describe('控えの内容を使う', () => {
  it('元のノートと控えの本文を入れ替え、「元に戻す」で戻る', async () => {
    const { original, copy } = await createPair();
    await swapWithOriginal(repos, copy.id, original.id);
    expect(await bodyOf(original.id)).toBe('<p>控え</p>');
    expect(await bodyOf(copy.id)).toBe('<p>元</p>');
    expect(await repos.notes.get(copy.id)).toMatchObject({
      title: '議事録（別の端末の控え）',
      conflictOf: original.id,
    });

    const [toast] = toastStore.getState().toasts;
    if (!toast) throw new Error('知らせがありません');
    runToastAction(toast);
    await expect.poll(() => bodyOf(original.id)).toBe('<p>元</p>');
    expect(await bodyOf(copy.id)).toBe('<p>控え</p>');
  });

  it('元のノートがゴミ箱にあれば、どちらも変えない', async () => {
    const { original, copy } = await createPair();
    await repos.notes.remove(original.id);
    await expect(swapWithOriginal(repos, copy.id, original.id)).rejects.toThrow();
    expect(await bodyOf(copy.id)).toBe('<p>控え</p>');
    expect((await repos.notes.listDeleted())[0]?.body).toBe('<p>元</p>');
  });

  it('ふつうのノートにすると、印と題名の「（別の端末の控え）」が外れる', async () => {
    const { copy } = await createPair();
    await keepAsOrdinaryNote(repos, copy.id);
    expect(await repos.notes.get(copy.id)).toMatchObject({ title: '議事録', conflictOf: null });
  });
});

describe('書いている途中に届いた本文', () => {
  it('控えに残し、続けて届いた分は同じ控えに入れる。控えを消していたら作り直す', async () => {
    const { original } = await createPair();
    const first = await keepOtherBody(repos, original, null, '<p data-task-id="t">1</p>');
    if (first === null) throw new Error('控えがありません');
    expect(await repos.notes.get(first)).toMatchObject({
      title: '議事録（別の端末の控え）',
      body: '<p>1</p>',
      conflictOf: original.id,
    });
    expect(await keepOtherBody(repos, original, first, '<p>2</p>')).toBe(first);
    expect(await bodyOf(first)).toBe('<p>2</p>');

    await repos.notes.remove(first);
    expect(await keepOtherBody(repos, original, first, '<p>3</p>')).not.toBe(first);
  });

  it('空の本文は残さない', async () => {
    const { original } = await createPair();
    expect(await keepOtherBody(repos, original, null, '')).toBeNull();
    expect(await repos.notes.list()).toHaveLength(2);
  });
});
