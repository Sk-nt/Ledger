import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createId } from '../lib/id';
import {
  createBaseStore,
  createMemoryBaseStore,
  openBaseStore,
  type BaseRow,
  type BaseRows,
  type BaseStore,
} from './baseStore';
import { SYNC_TABLES, type SyncRecord, type SyncSnapshot } from './tables';

const record = (id: string, updatedAt: string): SyncRecord => ({ id, updatedAt });
const plain = (item: SyncRecord) => ({ record: item, from: item });

const snapshot = (patch: Partial<SyncSnapshot>): SyncSnapshot => ({
  ...(Object.fromEntries(SYNC_TABLES.map((name) => [name, []])) as unknown as SyncSnapshot),
  ...patch,
});

const names: string[] = [];

function openTestStore(): BaseStore {
  const name = `sync-base-test-${createId()}`;
  names.push(name);
  return openBaseStore(name);
}

afterEach(async () => {
  for (const name of names.splice(0)) await Dexie.delete(name);
  vi.restoreAllMocks();
});

describe.each([
  ['端末', openTestStore],
  ['メモリ', createMemoryBaseStore],
])('比べる元の控え（%s）', (_name, open) => {
  let store: BaseStore;
  beforeEach(() => {
    store = open();
  });

  it('そろった中身を覚え、消えた記録の分は消す', async () => {
    await store.settle('tasks', [record('a', '1'), record('b', '1')]);
    await store.settle('tasks', [record('a', '2')]);
    await store.remove('tasks', ['b']);
    expect(await store.get('tasks', ['a', 'b'])).toEqual(
      new Map([['a', { base: record('a', '2'), sending: [] }]]),
    );
    // 同じ ID でも、テーブルが違えば別のもの
    expect((await store.get('notes', ['a'])).size).toBe(0);
  });

  it('送っている中身は、それがクラウドにあると分かったら、前のものごと外す', async () => {
    await store.settle('tasks', [record('a', '0')]);
    for (const time of ['1', '2', '3']) {
      await store.addSending('tasks', [plain(record('a', time))]);
    }
    await store.settle('tasks', [record('a', '2')]);
    expect((await store.get('tasks', ['a'])).get('a')).toEqual({
      base: record('a', '2'),
      sending: [plain(record('a', '3'))],
    });
    // ほかの端末の中身とそろったら、送っていたものはもう関係ない
    await store.settle('tasks', [record('a', '9')]);
    expect((await store.get('tasks', ['a'])).get('a')?.sending).toEqual([]);
  });

  it('比べている間にほかのタブが先に進めていたら、戻さずに、送ったものの側に加える', async () => {
    await store.settle('tasks', [record('a', '1')]);
    await store.settle('tasks', [record('a', '3')], new Map([['a', record('a', '1')]]));
    await store.settle('tasks', [record('a', '2')], new Map([['a', record('a', '1')]]));
    expect((await store.get('tasks', ['a'])).get('a')).toEqual({
      base: record('a', '3'),
      sending: [plain(record('a', '2'))],
    });
  });

  it('同じものを送り直しても増えず、たくさんは残さない', async () => {
    await store.addSending('tasks', [plain(record('a', '1'))]);
    await store.addSending('tasks', [plain(record('a', '1'))]);
    expect((await store.get('tasks', ['a'])).get('a')).toEqual({
      base: null,
      sending: [plain(record('a', '1'))],
    });
    for (const time of ['2', '3', '4', '5', '6', '7']) {
      await store.addSending('tasks', [plain(record('a', time))]);
    }
    const sending = (await store.get('tasks', ['a'])).get('a')?.sending ?? [];
    expect(sending.map((item) => item.record.updatedAt)).toEqual(['3', '4', '5', '6', '7']);
  });

  it('つないだ最初はクラウドの全件で作り直し、写真は覚えない。空にもできる', async () => {
    await store.settle('tasks', [record('old', '1')]);
    await store.replaceAll(snapshot({ tasks: [record('a', '1')], noteFiles: [record('f', '1')] }));
    expect([...(await store.get('tasks', ['old', 'a'])).keys()]).toEqual(['a']);
    await store.settle('noteFiles', [record('f', '1')]);
    expect((await store.get('noteFiles', ['f'])).size).toBe(0);
    await store.clear();
    expect((await store.get('tasks', ['a'])).size).toBe(0);
  });
});

describe('控えを読み書きできないとき', () => {
  /** 決めた処理だけが失敗する置き場所 */
  function flaky(failing: Set<keyof BaseRows>): BaseRows {
    const map = new Map<string, BaseRow>();
    const run = <T>(name: keyof BaseRows, work: () => T): Promise<T> =>
      failing.has(name) ? Promise.reject(new Error('秘密の中身')) : Promise.resolve(work());
    const put = (rows: readonly BaseRow[]) => {
      for (const row of rows) map.set(row.key, row);
    };
    return {
      get: (keys) => run('get', () => keys.map((key) => map.get(key))),
      update: (keys, change) =>
        run('update', () => {
          put(change(keys.map((key) => map.get(key))));
        }),
      remove: (keys) =>
        run('remove', () => {
          for (const key of keys) map.delete(key);
        }),
      replace: (rows) =>
        run('replace', () => {
          map.clear();
          put(rows);
        }),
    };
  }

  it('例外は投げず、古い控えを残さない。記録の中身はログに出さない', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = new Set<keyof BaseRows>();
    const store = createBaseStore(flaky(failing));
    await store.settle('tasks', [record('a', '1'), record('b', '1')]);

    failing.add('update');
    await store.settle('tasks', [record('a', '2')]);
    expect([...(await store.get('tasks', ['a', 'b'])).keys()]).toEqual(['b']);

    // 消すこともできなければ、控えはないものとする
    failing.add('remove');
    await store.settle('tasks', [record('b', '2')]);
    expect((await store.get('tasks', ['b'])).size).toBe(0);

    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('秘密');
  });

  it('送る前の印を書けなくても、そろっていた中身は残す', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = new Set<keyof BaseRows>();
    const store = createBaseStore(flaky(failing));
    await store.settle('tasks', [record('a', '1')]);
    failing.add('update');
    await store.addSending('tasks', [plain(record('a', '2'))]);
    expect((await store.get('tasks', ['a'])).get('a')?.base).toEqual(record('a', '1'));
  });

  it('読めなければ、控えはないものとする', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = createBaseStore(flaky(new Set<keyof BaseRows>(['get'])));
    expect((await store.get('tasks', ['a'])).size).toBe(0);
  });
});
