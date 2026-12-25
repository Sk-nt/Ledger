import { describe, expect, it } from 'vitest';
import { createSnapshotReader, type TableSnapshot } from './snapshots';

type Change = ReturnType<TableSnapshot['docChanges']>[number];

const change = (type: Change['type'], id: string, hasPendingWrites = false): Change => ({
  type,
  doc: { id, data: () => ({ id }), metadata: { hasPendingWrites } },
});

const snapshot = (fromCache: boolean, ids: string[], changes: Change[] = []): TableSnapshot => ({
  metadata: { fromCache },
  docs: ids.map((id) => ({ data: () => ({ id }) })),
  docChanges: () => changes,
});

describe('createSnapshotReader', () => {
  it('クラウドで確かめる前の控えは、空でも、送り残しだけでも伝えない', () => {
    const read = createSnapshotReader();
    expect(read(snapshot(true, []))).toBeNull();
    expect(read(snapshot(true, ['n1'], [change('added', 'n1', true)]))).toBeNull();
    // 確かめた一覧が届いたら、それを最初の全件として伝える
    expect(read(snapshot(false, ['n1', 'n2'], [change('added', 'n2')]))).toEqual({
      initial: true,
      upserts: [{ id: 'n1' }, { id: 'n2' }],
      removedIds: [],
    });
  });

  it('クラウドが本当に空なら、空の全件として伝える', () => {
    expect(createSnapshotReader()(snapshot(false, []))).toEqual({
      initial: true,
      upserts: [],
      removedIds: [],
    });
  });

  it('全件のあとは変わった分だけを伝え、つながり具合の変化や送っている途中のものは伝えない', () => {
    const read = createSnapshotReader();
    read(snapshot(false, ['n1', 'n2']));
    expect(read(snapshot(true, ['n1', 'n2']))).toBeNull();
    expect(read(snapshot(false, ['n1', 'n2'], [change('modified', 'n1', true)]))).toBeNull();
    expect(
      read(snapshot(false, ['n1', 'n3'], [change('removed', 'n2'), change('added', 'n3')])),
    ).toEqual({ initial: false, upserts: [{ id: 'n3' }], removedIds: ['n2'] });
  });
});
