import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDexieRepositories, openKinariDB, type KinariDB } from '../../data/dexie';
import type { Repositories } from '../../data/repositories';
import { createId } from '../../lib/id';
import { dropUnsaved, keepUnsaved, restoreUnsaved } from './unsavedNotes';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => {
      map.clear();
    },
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

let db: KinariDB;
let repos: Repositories;
let storage: Storage;
let clock: number;

beforeEach(async () => {
  clock = Date.UTC(2026, 11, 25, 9, 0, 0);
  db = openKinariDB(`kinari-test-${createId()}`);
  await db.open();
  repos = createDexieRepositories(db, { now: () => new Date(clock), createId });
  storage = memoryStorage();
});

afterEach(async () => {
  await db.delete();
});

describe('unsavedNotes', () => {
  it('保存が間に合わなかったタイトルと本文を、まとめて戻して控えを消す', async () => {
    const note = await repos.notes.create({ title: '前' });
    clock += 60_000;
    keepUnsaved(note.id, 'title', '書きかけ', storage, new Date(clock));
    keepUnsaved(note.id, 'body', '<p>最後の 1 行</p>', storage, new Date(clock));
    // 次に開いたのは、しばらくたってから
    clock += 60 * 60_000;

    await restoreUnsaved(repos.notes, false, storage, new Date(clock));
    expect(await repos.notes.get(note.id)).toMatchObject({
      title: '書きかけ',
      body: '<p>最後の 1 行</p>',
    });
    expect(storage.length).toBe(0);
  });

  it('控えたあとに書いた新しい中身は上書きしない', async () => {
    const note = await repos.notes.create({ title: 'メモ' });
    keepUnsaved(note.id, 'body', '<p>古い</p>', storage, new Date(clock));
    clock += 60_000;
    await repos.notes.update(note.id, { body: '<p>新しい</p>' });

    await restoreUnsaved(repos.notes, false, storage, new Date(clock));
    expect((await repos.notes.get(note.id))?.body).toBe('<p>新しい</p>');
    expect(storage.length).toBe(0);
  });

  it('同期している端末でしばらくたっていたら、ノートは変えずに別のノートとして残す', async () => {
    const note = await repos.notes.create({ title: 'メモ', body: '<p>前</p>' });
    keepUnsaved(note.id, 'body', '<p>書きかけ</p>', storage, new Date(clock));
    clock += 60 * 60_000;

    const names = await restoreUnsaved(repos.notes, true, storage, new Date(clock));
    expect(names).toEqual(['メモ（書きかけ）']);
    expect(await repos.notes.get(note.id)).toEqual(note);
    const other = (await repos.notes.list()).find((n) => n.id !== note.id);
    expect(other).toMatchObject({ title: 'メモ（書きかけ）', body: '<p>書きかけ</p>' });
    expect(storage.length).toBe(0);
  });

  it('同期している端末でも、すぐに開き直したときはそのまま戻す', async () => {
    const note = await repos.notes.create({ title: 'メモ' });
    keepUnsaved(note.id, 'body', '<p>書きかけ</p>', storage, new Date(clock));
    clock += 2_000;

    expect(await restoreUnsaved(repos.notes, true, storage, new Date(clock))).toEqual([]);
    expect((await repos.notes.get(note.id))?.body).toBe('<p>書きかけ</p>');
    expect(await repos.notes.list()).toHaveLength(1);
  });

  it('なくなったノートと、読めない控えは捨てる', async () => {
    const note = await repos.notes.create({ title: 'メモ' });
    keepUnsaved('no-such-note', 'body', '<p>行き先なし</p>', storage, new Date(clock));
    storage.setItem(`ledger:unsaved-note:body:${note.id}`, '{');
    storage.setItem('ほかの記録', '残す');

    await restoreUnsaved(repos.notes, false, storage, new Date(clock));
    expect((await repos.notes.get(note.id))?.body).toBe('');
    expect(storage.length).toBe(1);
  });

  it('保存できた中身の控えだけを消す', () => {
    keepUnsaved('a', 'body', '2 回目', storage);
    dropUnsaved('a', 'body', '1 回目', storage);
    expect(storage.length).toBe(1);
    dropUnsaved('a', 'body', '2 回目', storage);
    expect(storage.length).toBe(0);
  });
});
