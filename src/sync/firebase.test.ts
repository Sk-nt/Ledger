import type { Firestore } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFirestoreRemote } from './firebase';
import { SYNC_TABLES } from './tables';

/** Firestore の部品のうち、呼び方を確かめたいもの */
const firestore = vi.hoisted(() => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  doc: (parent: string, id: string) => `${parent}/${id}`,
  documentId: () => 'ID',
  query: (...parts: unknown[]) => parts,
  where: (...parts: unknown[]) => parts,
  getDocsFromServer:
    vi.fn<(query: unknown) => Promise<{ docs: { id: string; data: () => unknown }[] }>>(),
  runTransaction:
    vi.fn<(db: unknown, run: (transaction: unknown) => Promise<unknown>) => Promise<unknown>>(),
  onSnapshot: vi.fn<(...args: unknown[]) => () => void>(),
}));

vi.mock('firebase/app', () => ({}));
vi.mock('firebase/auth', () => ({}));
vi.mock('firebase/firestore', () => firestore);

/** 部品を差し替えているので、接続先の中身は使われない */
const remote = createFirestoreRemote(null as unknown as Firestore, 'u1');

beforeEach(() => {
  vi.resetAllMocks();
});

describe('createFirestoreRemote', () => {
  it('全部を読むときは、手元の控えで済ませず、クラウドから読む', async () => {
    firestore.getDocsFromServer.mockResolvedValue({
      docs: [{ id: 'a', data: () => ({ id: 'a' }) }],
    });
    const all = await remote.getAll();
    expect(all.tasks).toEqual([{ id: 'a' }]);
    expect(firestore.getDocsFromServer.mock.calls.map(([query]) => query)).toEqual(
      SYNC_TABLES.map((name) => `users/u1/${name}`),
    );
  });

  it('つながらずに読めなかったら、空とみなさず失敗にする', async () => {
    firestore.getDocsFromServer.mockRejectedValue(new Error('unavailable'));
    await expect(remote.getAll()).rejects.toThrow('unavailable');
  });

  it('決まった記録だけを読むときは、30 件ずつクラウドから読む。ないものは入れない', async () => {
    const ids = Array.from({ length: 31 }, (_, i) => String(i));
    firestore.getDocsFromServer.mockResolvedValueOnce({
      docs: [{ id: '0', data: () => ({ id: '0' }) }],
    });
    firestore.getDocsFromServer.mockResolvedValueOnce({ docs: [] });
    expect(await remote.read('tasks', ids)).toEqual(new Map([['0', { id: '0' }]]));
    expect(firestore.getDocsFromServer.mock.calls.map(([query]) => query)).toEqual([
      ['users/u1/tasks', ['ID', 'in', ids.slice(0, 30)]],
      ['users/u1/tasks', ['ID', 'in', ['30']]],
    ]);
  });

  it('読んだときのままの記録だけを控えと一緒に書き、変わっていたものの ID を返す', async () => {
    const cloud = new Map<string, unknown>([
      ['users/u1/notes/a', { title: '前', id: 'a' }],
      ['users/u1/notes/b', { id: 'b', title: 'ほかの端末で変えた' }],
    ]);
    const set = vi.fn<(ref: string, record: unknown) => void>();
    firestore.runTransaction.mockImplementation((_db, run) =>
      run({ get: (ref: string) => Promise.resolve({ data: () => cloud.get(ref) }), set }),
    );
    const write = (id: string) => ({
      expected: { id, title: '前' },
      record: { id, title: '後' },
      copy: { expected: null, record: { id: `${id}-copy` } },
    });
    expect(await remote.writeIfUnchanged('notes', [write('a'), write('b'), write('c')])).toEqual([
      'b',
      'c',
    ]);
    expect(set.mock.calls).toEqual([
      ['users/u1/notes/a', { id: 'a', title: '後' }],
      ['users/u1/notes/a-copy', { id: 'a-copy' }],
    ]);
  });

  it('取り合いで書けなかったら変わっていたとみなし、つながらないときは失敗にする', async () => {
    const write = { expected: { id: 'a' }, record: { id: 'a' }, copy: null };
    firestore.runTransaction.mockRejectedValueOnce({ code: 'aborted' });
    expect(await remote.writeIfUnchanged('notes', [write])).toEqual(['a']);
    firestore.runTransaction.mockRejectedValueOnce({ code: 'unavailable' });
    await expect(remote.writeIfUnchanged('notes', [write])).rejects.toEqual({
      code: 'unavailable',
    });
  });

  it('購読では、クラウドで確かめ終わったことも知らせてもらう', () => {
    remote.subscribe(
      'tasks',
      () => undefined,
      () => undefined,
      () => undefined,
    );
    // これがないと、クラウドが空のときに「確かめた」ことが分からない
    expect(firestore.onSnapshot.mock.calls[0]?.slice(0, 2)).toEqual([
      'users/u1/tasks',
      { includeMetadataChanges: true },
    ]);
  });
});
