import type { Firestore } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFirestoreRemote } from './firebase';
import { SYNC_TABLES } from './tables';

/** Firestore の部品のうち、呼び方を確かめたいもの */
const firestore = vi.hoisted(() => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  getDocsFromServer: vi.fn<(query: unknown) => Promise<{ docs: { data: () => unknown }[] }>>(),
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
    firestore.getDocsFromServer.mockResolvedValue({ docs: [{ data: () => ({ id: 'a' }) }] });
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
