import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDexieRepositories, openKinariDB, type KinariDB } from '../data/dexie';
import { buildTask } from '../domain/task';
import {
  COLOR_TOKENS,
  type CalendarSettings,
  type Note,
  type Project,
  type StatusDef,
  type Tag,
  type Task,
} from '../domain/types';
import { CALENDAR_SETTINGS_ID } from '../domain/workdays';
import { createId, derivedId } from '../lib/id';
import { createMemoryBaseStore, type BaseStore } from './baseStore';
import { SyncEngine, hasUserData, readLocal, type InitialChoice, type SyncPhase } from './engine';
import { sameRecord } from './merge';
import { createSyncMiddleware } from './middleware';
import { createOutbox, type Outbox } from './outbox';
import { UnsentError } from './problems';
import type { RemoteStore, RemoteTableEvent } from './remote';
import { createSnapshotReader, type TableSnapshot } from './snapshots';
import { SYNC_TABLES, type SyncRecord, type SyncSnapshot, type SyncTable } from './tables';

/** メモリの中のクラウド。subscribe した相手に、書き込みを知らせる */
function memoryRemote() {
  const data = new Map<SyncTable, Map<string, SyncRecord>>(
    SYNC_TABLES.map((name) => [name, new Map()]),
  );
  const listeners = new Map<SyncTable, ((event: RemoteTableEvent) => void)[]>();
  const tableOf = (name: SyncTable) => data.get(name) ?? new Map<string, SyncRecord>();
  /** 決まった記録だけを読んだときの ID（読んだ回ごと） */
  const reads: string[][] = [];
  const remote: RemoteStore = {
    getAll: () =>
      Promise.resolve(
        Object.fromEntries(
          SYNC_TABLES.map((name) => [name, [...tableOf(name).values()]]),
        ) as SyncSnapshot,
      ),
    read(name, ids) {
      reads.push([...ids]);
      const found = ids.map((id) => tableOf(name).get(id)).filter((record) => record !== undefined);
      return Promise.resolve(new Map(found.map((record) => [record.id, structuredClone(record)])));
    },
    writeIfUnchanged(name, writes) {
      const changed: string[] = [];
      for (const { expected, record, copy } of writes) {
        const kept = [expected, copy?.expected ?? null].every(
          (item) => item === null || sameRecord(item, tableOf(name).get(item.id)),
        );
        if (!kept) changed.push(expected.id);
        for (const item of kept ? [record, copy?.record] : []) {
          if (item) tableOf(name).set(item.id, structuredClone(item));
        }
      }
      return Promise.resolve(changed);
    },
    write(name, records, removeIds) {
      for (const record of records) tableOf(name).set(record.id, structuredClone(record));
      for (const id of removeIds) tableOf(name).delete(id);
      return Promise.resolve();
    },
    subscribe(name, listener) {
      listeners.set(name, [...(listeners.get(name) ?? []), listener]);
      listener({ initial: true, upserts: [...tableOf(name).values()], removedIds: [] });
      return () => {
        listeners.set(
          name,
          (listeners.get(name) ?? []).filter((item) => item !== listener),
        );
      };
    },
  };
  /** 購読している相手にだけ届ける（クラウドの中身は変えない） */
  function deliver(name: SyncTable, event: RemoteTableEvent) {
    for (const listener of listeners.get(name) ?? []) listener(event);
  }
  /** ほかの端末が書いたことにする */
  function external(name: SyncTable, upserts: SyncRecord[], removedIds: string[] = []) {
    for (const record of upserts) tableOf(name).set(record.id, record);
    for (const id of removedIds) tableOf(name).delete(id);
    deliver(name, { initial: false, upserts, removedIds });
  }
  return { remote, data: tableOf, external, deliver, reads };
}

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

const project = (id: string, name: string): Project => ({
  id,
  name,
  color: COLOR_TOKENS[0],
  icon: '',
  archived: false,
  order: 0,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

/** クラウドの記録をプロジェクトとして名前を読む */
const projectName = (record: SyncRecord | undefined) => (record as Project | undefined)?.name;

/** 書き込みが落ち着く（liveQuery やイベントが回る）まで待つ */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

let db: KinariDB;
let outbox: Outbox;
let bases: BaseStore;
let engine: SyncEngine | null;
/** 画面へ伝えた様子（古い順） */
let phases: { phase: SyncPhase; error: unknown }[];
/** 控えのノートを作った知らせ */
let conflicts: { id: string; title: string; copyId: string }[];

function createEngine(
  remote: RemoteStore,
  choice: InitialChoice | (() => Promise<InitialChoice>) = 'useCloud',
) {
  return new SyncEngine({
    db,
    remote,
    outbox,
    bases,
    onNoteConflict: (original, copyId) => {
      conflicts.push({ ...original, copyId });
    },
    chooseInitial: typeof choice === 'function' ? choice : () => Promise.resolve(choice),
    onPhase: (phase, error) => {
      phases.push({ phase, error });
    },
    flushDelayMs: 0,
    offlineAfterMs: 20,
  });
}

function setup(remote: RemoteStore, choice?: Parameters<typeof createEngine>[1]) {
  engine = createEngine(remote, choice);
  return engine;
}

/** つなぎ込んで受け取り始め、送り終わるまで待つ */
async function linkAndStart(sync: SyncEngine) {
  expect(await sync.link()).toBe(true);
  sync.start();
  await settle();
  await sync.flushNow();
}

const calendarSettings = (name: string): CalendarSettings => ({
  id: CALENDAR_SETTINGS_ID,
  offWeekdays: [0, 6],
  useNationalHolidays: true,
  holidays: [{ date: '2026-12-29', name }],
  workdays: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
});

beforeEach(async () => {
  outbox = createOutbox(memoryStorage(), 'outbox');
  bases = createMemoryBaseStore();
  engine = null;
  phases = [];
  conflicts = [];
  db = openKinariDB(`sync-test-${createId()}`);
  db.use(
    createSyncMiddleware((change) => {
      engine?.noteLocalChange(change.table, change.ids);
    }),
  );
  await db.open();
});

afterEach(async () => {
  engine?.stop();
  await db.delete();
});

describe('初めてつなぐとき', () => {
  it('クラウドが空なら、この端末のデータを上げる', async () => {
    await db.projects.add(project('p1', '仕事'));
    const { remote, data } = memoryRemote();
    await linkAndStart(setup(remote));
    expect(projectName(data('projects').get('p1'))).toBe('仕事');
    // 既定のステータスも上がる
    expect(data('statuses').size).toBeGreaterThan(0);
  });

  it('この端末を使っていなければ、クラウドのデータを受け取る（既定のステータスも置き換わる）', async () => {
    const { remote, external } = memoryRemote();
    external('projects', [project('p9', '家')]);
    external('statuses', [{ id: 's9' }]);
    await setup(remote).link();
    const local = await readLocal(db);
    expect(local.projects.map((p) => p.id)).toEqual(['p9']);
    expect(local.statuses.map((s) => s.id)).toEqual(['s9']);
  });

  it('両方にデータがあれば聞き、「この端末」を選ぶとクラウドを置き換える', async () => {
    await db.projects.add(project('mine', '端末'));
    const { remote, external, data } = memoryRemote();
    external('projects', [project('theirs', 'クラウド')]);
    await linkAndStart(setup(remote, 'useDevice'));
    expect([...data('projects').keys()]).toEqual(['mine']);
  });

  it('残さなかった方を、置き換える前に渡す（自動の控えに残すため）', async () => {
    await db.projects.add(project('mine', '端末'));
    const { remote, external } = memoryRemote();
    external('projects', [project('theirs', 'クラウド')]);
    const kept: string[] = [];
    const options = {
      db,
      remote,
      outbox,
      bases,
      onPhase: () => undefined,
      keepReplaced: async (side: string, data: SyncSnapshot) => {
        const local = (await readLocal(db)).projects.map((p) => p.id);
        kept.push(`${side}:${data.projects.map((p) => p.id).join()}（端末は ${local.join()}）`);
      },
    };
    await new SyncEngine({ ...options, chooseInitial: () => Promise.resolve('useDevice') }).link();
    await new SyncEngine({ ...options, chooseInitial: () => Promise.resolve('useCloud') }).link();
    expect(kept).toEqual(['cloud:theirs（端末は mine）', 'device:mine（端末は mine）']);
    expect((await readLocal(db)).projects.map((p) => p.id)).toEqual(['theirs']);
  });

  it('やめるを選ぶと、どちらも変えない', async () => {
    await db.projects.add(project('mine', '端末'));
    const { remote, external, data } = memoryRemote();
    external('projects', [project('theirs', 'クラウド')]);
    expect(await setup(remote, 'cancel').link()).toBe(false);
    expect([...data('projects').keys()]).toEqual(['theirs']);
    expect((await readLocal(db)).projects.map((p) => p.id)).toEqual(['mine']);
  });
});

describe('初めてつなぐ途中に書いたもの', () => {
  /** クラウドを読んでいる間に、端末で何かを書く */
  const whileReading = (remote: RemoteStore, write: () => Promise<unknown>): RemoteStore => ({
    ...remote,
    async getAll() {
      const cloud = await remote.getAll();
      await write();
      return cloud;
    },
  });

  const projectNames = async () =>
    (await readLocal(db)).projects.map((record) => projectName(record)).sort();

  it('クラウドが空のとき、足したもの・直したもの・消したものがそのまま残り、クラウドへも送られる', async () => {
    await db.projects.bulkAdd([project('p1', '前の名前'), project('p2', '消すもの')]);
    const { remote, data } = memoryRemote();
    const slow = whileReading(remote, async () => {
      await db.projects.add(project('p3', '足したもの'));
      await db.projects.update('p1', { name: '直した名前' });
      await db.projects.delete('p2');
    });
    await linkAndStart(setup(slow));
    expect(await projectNames()).toEqual(['直した名前', '足したもの'].sort());
    expect([...data('projects').values()].map(projectName).sort()).toEqual(
      ['直した名前', '足したもの'].sort(),
    );
    expect(outbox.pending()).toEqual([]);
  });

  it('端末が空でクラウドを受け取るとき、足したタスクは残り、ステータスはクラウドの同じ種類に付け替わる', async () => {
    const status = (id: string, category: StatusDef['category'], order: number): StatusDef => ({
      id,
      name: id,
      color: COLOR_TOKENS[0],
      category,
      order,
    });
    const { remote, data, external } = memoryRemote();
    external('projects', [project('p9', '家')]);
    external('statuses', [status('cloud-done', 'done', 1), status('cloud-todo', 'todo', 2)]);
    let taskId = '';
    const slow = whileReading(remote, async () => {
      const statuses = await db.statuses.toArray();
      const task = buildTask(
        { title: '途中で足したタスク' },
        { id: createId(), now: new Date().toISOString(), order: 1, statuses },
      );
      taskId = task.id;
      await db.tasks.add(task);
    });
    await linkAndStart(setup(slow));
    expect(await projectNames()).toEqual(['家']);
    expect((await db.tasks.get(taskId))?.statusId).toBe('cloud-todo');
    expect(data('tasks').get(taskId)).toMatchObject({ statusId: 'cloud-todo' });
    expect((await db.statuses.toArray()).map((s) => s.id).sort()).toEqual([
      'cloud-done',
      'cloud-todo',
    ]);
  });

  it('どの端末でも同じ ID の設定は、途中で変えてもクラウドの内容を残す', async () => {
    const { remote, data, external } = memoryRemote();
    external('calendarSettings', [calendarSettings('クラウドの休み')]);
    const slow = whileReading(remote, () =>
      db.calendarSettings.put(calendarSettings('途中の休み')),
    );
    await linkAndStart(setup(slow));
    const kept = { holidays: [{ name: 'クラウドの休み' }] };
    expect(await db.calendarSettings.get(CALENDAR_SETTINGS_ID)).toMatchObject(kept);
    expect(data('calendarSettings').get(CALENDAR_SETTINGS_ID)).toMatchObject(kept);
    expect(outbox.pending()).toEqual([]);
  });

  it('途中でログアウトしたら、端末にもクラウドにも書かない', async () => {
    const { remote, data, external } = memoryRemote();
    external('projects', [project('p9', '家')]);
    let current = true;
    const slow = whileReading(remote, async () => {
      await db.projects.add(project('mine', '途中で書いたもの'));
      current = false;
    });
    expect(await setup(slow).link(() => current)).toBe(false);
    expect(await projectNames()).toEqual(['途中で書いたもの']);
    expect([...data('projects').keys()]).toEqual(['p9']);
  });

  it('どちらを残すか答える前に書いたものは、「この端末」を選べば残り、「クラウド」を選べば消える', async () => {
    for (const choice of ['useDevice', 'useCloud'] as const) {
      await db.projects.clear();
      await db.projects.add(project('mine', '端末'));
      const { remote, external, data } = memoryRemote();
      external('projects', [project('theirs', 'クラウド')]);
      await linkAndStart(
        setup(remote, async () => {
          await db.projects.add(project('late', '答える前'));
          return choice;
        }),
      );
      const expected = choice === 'useDevice' ? ['late', 'mine'] : ['theirs'];
      expect((await readLocal(db)).projects.map((p) => p.id).sort()).toEqual(expected);
      expect([...data('projects').keys()].sort()).toEqual(expected);
      engine?.stop();
    }
  });
});

describe('つないだあと', () => {
  it('端末の追加・変更・削除をクラウドへ送る', async () => {
    const { remote, data } = memoryRemote();
    const sync = setup(remote);
    await sync.link();
    sync.start();

    await db.projects.add(project('p1', '仕事'));
    await settle();
    await sync.flushNow();
    expect(projectName(data('projects').get('p1'))).toBe('仕事');

    await db.projects.update('p1', { name: '仕事（新）' });
    await settle();
    await sync.flushNow();
    expect(projectName(data('projects').get('p1'))).toBe('仕事（新）');

    await db.projects.delete('p1');
    await settle();
    await sync.flushNow();
    expect(data('projects').has('p1')).toBe(false);
    expect(outbox.pending()).toEqual([]);
  });

  it('ほかの端末の変更を受け取り、それをクラウドへ送り返さない', async () => {
    const { remote, external } = memoryRemote();
    const sync = setup(remote);
    await sync.link();
    sync.start();

    external('projects', [project('p2', '家')]);
    await settle();
    expect((await db.projects.get('p2'))?.name).toBe('家');
    expect(outbox.pending()).toEqual([]);

    external('projects', [], ['p2']);
    await settle();
    expect(await db.projects.get('p2')).toBeUndefined();
  });

  it('まだ送っていない記録は、受け取った古い内容で上書きしない', async () => {
    const { remote, external } = memoryRemote();
    const sync = setup(remote);
    await sync.link();
    // start しないので、変更は送られずに控えに残る
    await db.projects.add(project('p3', '端末の名前'));
    await settle();
    expect(outbox.has('projects', 'p3')).toBe(true);

    sync.start();
    external('projects', [project('p3', '古い名前')]);
    await settle();
    expect((await db.projects.get('p3'))?.name).toBe('端末の名前');
  });

  it('つないでいない間にほかの端末で消された記録は、つないだときに消える', async () => {
    const { remote, external } = memoryRemote();
    external('projects', [project('gone', '消える')]);
    const sync = setup(remote);
    await sync.link();
    external('projects', [], ['gone']);
    sync.stop();
    sync.start();
    await settle();
    expect(await db.projects.get('gone')).toBeUndefined();
  });

  it('クラウドで確かめる前の空の控えが届いても、端末の記録を消さない', async () => {
    const { remote } = memoryRemote();
    let deliver: (snapshot: TableSnapshot) => void = () => undefined;
    const slow: RemoteStore = {
      ...remote,
      subscribe(name, listener, onError, onFresh) {
        if (name !== 'projects') return remote.subscribe(name, listener, onError, onFresh);
        const read = createSnapshotReader();
        deliver = (snapshot) => {
          const event = read(snapshot);
          if (event) listener(event);
        };
        return () => undefined;
      },
    };
    const arrived = (fromCache: boolean, records: SyncRecord[]): TableSnapshot => ({
      metadata: { fromCache },
      docs: records.map((record) => ({ data: () => record })),
      docChanges: () => [],
    });
    await db.projects.bulkAdd([project('p1', '仕事'), project('p2', '家')]);
    const sync = setup(slow);
    await sync.link();
    sync.start();

    // つながらないと、Firestore は空の控えを先に届ける
    deliver(arrived(true, []));
    await settle();
    await sync.flushNow();
    expect(await db.projects.count()).toBe(2);

    // つながって本当の一覧が届いたら、ほかの端末で消されたものだけが消える
    deliver(arrived(false, [project('p1', '仕事')]));
    await settle();
    expect((await readLocal(db)).projects.map((p) => p.id)).toEqual(['p1']);
  });
});

describe('うまく送れないとき', () => {
  it('上げている途中で閉じても、次は聞かずに続きから上げ、端末の記録は減らない', async () => {
    await db.tags.add({ id: 't1', name: '急ぎ', color: COLOR_TOKENS[0] });
    await db.projects.add(project('p1', '仕事'));
    const { remote, data } = memoryRemote();
    const closing: RemoteStore = {
      ...remote,
      // プロジェクトを送っているところで閉じる
      write: (name, records, removeIds) =>
        name === 'projects' ? new Promise(() => undefined) : remote.write(name, records, removeIds),
    };
    const first = setup(closing);
    expect(await first.link()).toBe(true);
    first.start();
    await settle();
    first.stop();
    expect([data('tags').size, data('projects').size]).toEqual([1, 0]);

    // 開き直す。前につないだことは覚えているので、link はしない
    const second = setup(remote);
    second.start();
    await settle();
    await second.flushNow();
    expect((await db.projects.get('p1'))?.name).toBe('仕事');
    expect(projectName(data('projects').get('p1'))).toBe('仕事');
    expect(outbox.pending()).toEqual([]);
  });

  it('クラウドに断られた 1 件があっても、ほかの記録は送り、その題名を伝える', async () => {
    await db.projects.bulkAdd([project('big', '大きすぎるもの'), project('p1', '仕事')]);
    await db.calendarSettings.put(calendarSettings('会社の休み'));
    const { remote, data } = memoryRemote();
    const strict: RemoteStore = {
      ...remote,
      write: (name, records, removeIds) =>
        records.some((record) => record.id === 'big')
          ? Promise.reject(new Error('too large'))
          : remote.write(name, records, removeIds),
    };
    await linkAndStart(setup(strict));
    expect([...data('projects').keys()]).toEqual(['p1']);
    // 送る順番が後ろのものも止まらない
    expect(data('calendarSettings').size).toBe(1);
    expect(outbox.pending().map((item) => item.id)).toEqual(['big']);
    const problem = phases.at(-1)?.error;
    expect(problem instanceof UnsentError ? [problem.count, problem.title] : problem).toEqual([
      1,
      '大きすぎるもの',
    ]);

    // その記録がなくなれば、同期済みに戻る
    await db.projects.delete('big');
    await settle();
    await engine?.flushNow();
    expect(outbox.pending()).toEqual([]);
    expect(phases.at(-1)?.phase).toBe('synced');
  });

  it('全部のテーブルを確かめるまで同期済みと言わず、返事がなければつながっていないと伝える', async () => {
    const { remote } = memoryRemote();
    let arrive: () => void = () => undefined;
    let lose: () => void = () => undefined;
    const silent: RemoteStore = {
      ...remote,
      subscribe(name, listener, onError, onFresh) {
        if (name !== 'notes') return remote.subscribe(name, listener, onError, onFresh);
        arrive = () => {
          listener({ initial: true, upserts: [], removedIds: [] });
        };
        lose = () => {
          onFresh(false);
        };
        return () => undefined;
      },
    };
    await linkAndStart(setup(silent));
    await settle();
    expect(phases.map((item) => item.phase)).not.toContain('synced');
    expect(phases.at(-1)?.phase).toBe('offline');

    arrive();
    await settle();
    expect(phases.at(-1)?.phase).toBe('synced');

    // あとで通信が切れたとき。すぐには言わず、続いたら伝える
    lose();
    expect(phases.at(-1)?.phase).toBe('connecting');
    await settle();
    expect(phases.at(-1)?.phase).toBe('offline');
  });

  it('届いた一覧を書き込む間に送り終えた記録を、クラウドにないものとして消さない', async () => {
    await db.projects.add(project('p1', '仕事'));
    const { remote } = memoryRemote();
    let arrive: () => void = () => undefined;
    const slow: RemoteStore = {
      ...remote,
      write: () => new Promise(() => undefined),
      subscribe(name, listener, onError, onFresh) {
        if (name !== 'projects') return remote.subscribe(name, listener, onError, onFresh);
        arrive = () => {
          listener({ initial: true, upserts: [], removedIds: [] });
        };
        return () => undefined;
      },
    };
    const sync = setup(slow);
    await sync.link();
    sync.start();
    arrive();
    outbox.doneAll(outbox.pending());
    await settle();
    expect(await db.projects.count()).toBe(1);
  });
});

describe('2 台で同じ記録を直したとき', () => {
  const at = (time: string) => `2026-12-25T${time}:00.000Z`;

  const note = (id: string, body: string, time = '08:00'): Note => ({
    id,
    title: '引き継ぎ',
    body,
    folderId: null,
    taskIds: [],
    createdAt: at('08:00'),
    updatedAt: at(time),
  });

  /** 初めは project('p1', '仕事') と note('n1', 'はじめ') が、端末とクラウドの両方にある。電波はまだない */
  async function linked(change: (remote: RemoteStore) => RemoteStore = (remote) => remote) {
    const cloud = memoryRemote();
    cloud.external('projects', [project('p1', '仕事')]);
    cloud.external('notes', [note('n1', 'はじめ')]);
    const sync = setup(change(cloud.remote));
    await linkAndStart(sync);
    sync.stop();
    return {
      ...cloud,
      sync,
      /** ほかの端末が、今のクラウドの中身を直す */
      elsewhere: (name: 'projects' | 'notes', patch: Partial<Project> & Partial<Note>) => {
        const [current] = [...cloud.data(name).values()];
        if (current) cloud.external(name, [{ ...current, ...patch }]);
      },
    };
  }

  /** 送るものがなくなるまで待つ */
  async function sent() {
    await vi.waitFor(
      () => {
        expect(outbox.pending()).toEqual([]);
      },
      { timeout: 4000 },
    );
    await settle();
  }

  /** 電波が戻る */
  async function reconnect(sync: SyncEngine) {
    sync.start();
    await sent();
  }

  const localNotes = () => db.notes.toArray();
  const copyOf = (notes: readonly SyncRecord[]) =>
    (notes as readonly Note[]).filter((item) => item.conflictOf === 'n1');

  it('9:00 に電波なしで直した内容は、11:00 にほかの端末で直した内容を消さない', async () => {
    const { sync, data, elsewhere } = await linked();
    await db.projects.update('p1', { name: '9 時の名前', updatedAt: at('09:00') });
    elsewhere('projects', { name: '11 時の名前', updatedAt: at('11:00') });
    await reconnect(sync);
    expect(projectName(data('projects').get('p1'))).toBe('11 時の名前');
    expect((await db.projects.get('p1'))?.name).toBe('11 時の名前');
  });

  it('別々の項目を直したら、両方とも残る', async () => {
    const { sync, data, elsewhere } = await linked();
    await db.projects.update('p1', { name: '新しい名前', updatedAt: at('09:00') });
    elsewhere('projects', { icon: 'star', updatedAt: at('11:00') });
    await reconnect(sync);
    const both = { name: '新しい名前', icon: 'star' };
    expect(data('projects').get('p1')).toMatchObject(both);
    expect(await db.projects.get('p1')).toMatchObject(both);
  });

  it('ノートの本文は新しい方を残し、もう一方を控えのノートにして、1 回だけ知らせる', async () => {
    const { sync, data, elsewhere } = await linked();
    await db.notes.update('n1', { body: '端末の文', updatedAt: at('09:00') });
    elsewhere('notes', { body: '別の端末の文', updatedAt: at('11:00') });
    await reconnect(sync);
    await sync.flushNow();
    for (const notes of [await localNotes(), [...data('notes').values()] as Note[]]) {
      expect(notes).toHaveLength(2);
      expect(notes.find((item) => item.id === 'n1')?.body).toBe('別の端末の文');
      expect(copyOf(notes).map((item) => item.body)).toEqual(['端末の文']);
    }
    const [copy] = copyOf(await localNotes());
    expect(conflicts).toEqual([{ id: 'n1', title: '引き継ぎ', copyId: copy?.id }]);
  });

  it('打ち続けてまた食い違っても、手を付けていない控えがあれば、増やさずに差し替える', async () => {
    const { sync, data, elsewhere } = await linked();
    for (const [local, cloud] of [
      ['端末の文', '別の文'],
      ['端末の文の続き', '別の文の続き'],
    ] as const) {
      await db.notes.update('n1', { body: local, updatedAt: at('09:00') });
      elsewhere('notes', { body: cloud, updatedAt: at('11:00') });
      await reconnect(sync);
      sync.stop();
    }
    for (const notes of [await localNotes(), [...data('notes').values()]]) {
      expect(copyOf(notes).map((item) => item.body)).toEqual(['端末の文の続き']);
    }
    expect(conflicts).toHaveLength(1);
  });

  it('控えを直していたら、また、前の控えの文がなくなるなら、差し替えずに新しく作る', async () => {
    const { sync, elsewhere } = await linked();
    const bodies = ['あ', 'い', 'う'].map((letter) => letter.repeat(40));
    for (const [index, body] of bodies.entries()) {
      await db.notes.update('n1', { body, updatedAt: at('09:00') });
      elsewhere('notes', { body: `別の文 ${String(index)}`, updatedAt: at('11:00') });
      await reconnect(sync);
      sync.stop();
    }
    expect(copyOf(await localNotes()).map((item) => item.body)).toEqual(
      expect.arrayContaining(bodies),
    );

    // 続きの文でも、手を付けた控えには入れない
    const last = copyOf(await localNotes()).find((item) => item.body === bodies[2]);
    await db.notes.update(last?.id ?? '', { title: '取っておく', updatedAt: at('12:00') });
    await db.notes.update('n1', { body: `${bodies[2] ?? ''}え`, updatedAt: at('09:00') });
    elsewhere('notes', { body: '別の文 3', updatedAt: at('11:00') });
    await reconnect(sync);
    expect(copyOf(await localNotes())).toHaveLength(4);
  });

  it('読んだあとにほかの端末が書いたら、読み直してやり直す', async () => {
    let interrupt: (() => void) | null = null;
    let calls = 0;
    const { sync, data, elsewhere } = await linked((remote) => ({
      ...remote,
      writeIfUnchanged(name, writes) {
        calls += 1;
        interrupt?.();
        interrupt = null;
        return remote.writeIfUnchanged(name, writes);
      },
    }));
    interrupt = () => {
      elsewhere('projects', { icon: 'star', updatedAt: at('11:00') });
    };
    await db.projects.update('p1', { name: '新しい名前', updatedAt: at('09:00') });
    await reconnect(sync);
    expect(calls).toBe(2);
    const both = { name: '新しい名前', icon: 'star' };
    expect(data('projects').get('p1')).toMatchObject(both);
    expect(await db.projects.get('p1')).toMatchObject(both);
  });

  it('送ったところで閉じても、開き直したときに、自分の送ったものとの食い違いにしない', async () => {
    const { sync, remote, data } = await linked((store) => ({
      ...store,
      // クラウドには書けたが、返事が届く前に閉じる
      async writeIfUnchanged(name, writes) {
        await store.writeIfUnchanged(name, writes);
        return new Promise<string[]>(() => undefined);
      },
    }));
    await db.notes.update('n1', { body: '1 回目', updatedAt: at('09:00') });
    sync.start();
    await vi.waitFor(() => {
      expect(data('notes').get('n1')).toMatchObject({ body: '1 回目' });
    });
    sync.stop();

    await db.notes.update('n1', { body: '2 回目', updatedAt: at('09:01') });
    await reconnect(setup(remote));
    expect(data('notes').get('n1')).toMatchObject({ body: '2 回目' });
    expect(await localNotes()).toHaveLength(1);
    expect(conflicts).toEqual([]);
  });

  it('混ぜたものを送ったところで閉じても、混ぜる前の端末の中身でクラウドを巻き戻さない', async () => {
    const { sync, remote, data, elsewhere } = await linked((store) => ({
      ...store,
      async writeIfUnchanged(name, writes) {
        await store.writeIfUnchanged(name, writes);
        return new Promise<string[]>(() => undefined);
      },
    }));
    await db.projects.update('p1', { name: '新しい名前', updatedAt: at('09:00') });
    elsewhere('projects', { icon: 'star', updatedAt: at('11:00') });
    sync.start();
    const both = { name: '新しい名前', icon: 'star' };
    await vi.waitFor(() => {
      expect(data('projects').get('p1')).toMatchObject(both);
    });
    sync.stop();

    await reconnect(setup(remote));
    expect(data('projects').get('p1')).toMatchObject(both);
    expect(await db.projects.get('p1')).toMatchObject(both);
  });

  it('同じ端末の 2 つのタブが同時に送っても、食い違いにしない', async () => {
    const { sync, remote, data } = await linked();
    const other = createEngine(remote);
    sync.start();
    other.start();
    for (const body of ['1 回目', '2 回目', '3 回目']) {
      await db.notes.update('n1', { body, updatedAt: at('09:00') });
      await Promise.all([sync.flushNow(), other.flushNow()]);
    }
    await sent();
    other.stop();
    expect(data('notes').get('n1')).toMatchObject({ body: '3 回目' });
    expect(await localNotes()).toHaveLength(1);
    expect(conflicts).toEqual([]);
  });

  it('返事を待つ間に端末でまた直したら、ほかの端末の変更も残したまま、続けて送る', async () => {
    let meanwhile: (() => Promise<unknown>) | null = null;
    const { sync, data, elsewhere } = await linked((remote) => ({
      ...remote,
      async writeIfUnchanged(name, writes) {
        const changed = await remote.writeIfUnchanged(name, writes);
        const write = meanwhile;
        meanwhile = null;
        await write?.();
        return changed;
      },
    }));
    meanwhile = () => db.projects.update('p1', { archived: true, updatedAt: at('11:01') });
    await db.projects.update('p1', { name: '新しい名前', updatedAt: at('09:00') });
    elsewhere('projects', { icon: 'star', updatedAt: at('11:00') });
    await reconnect(sync);
    const all = { name: '新しい名前', icon: 'star', archived: true };
    expect(data('projects').get('p1')).toMatchObject(all);
    expect(await db.projects.get('p1')).toMatchObject(all);
  });

  it('待つ間に本文を打ち続けても、控えは 1 つのまま、両方の文が残る', async () => {
    let meanwhile: (() => Promise<unknown>) | null = null;
    const { sync, data, elsewhere } = await linked((remote) => ({
      ...remote,
      async writeIfUnchanged(name, writes) {
        const changed = await remote.writeIfUnchanged(name, writes);
        const write = meanwhile;
        meanwhile = null;
        await write?.();
        return changed;
      },
    }));
    meanwhile = () => db.notes.update('n1', { body: '端末の文の続き', updatedAt: at('11:01') });
    await db.notes.update('n1', { body: '端末の文', updatedAt: at('09:00') });
    elsewhere('notes', { body: '別の端末の文', updatedAt: at('11:00') });
    await reconnect(sync);
    for (const notes of [await localNotes(), [...data('notes').values()] as Note[]]) {
      expect(notes).toHaveLength(2);
      expect(notes.find((item) => item.id === 'n1')?.body).toBe('端末の文の続き');
      expect(copyOf(notes).map((item) => item.body)).toEqual(['別の端末の文']);
    }
    expect(conflicts).toHaveLength(1);
  });

  it('送っている間に受け取らなかった変更も、送り終えたら端末に入る', async () => {
    let meanwhile: (() => void) | null = null;
    const { sync, elsewhere } = await linked((remote) => ({
      ...remote,
      async writeIfUnchanged(name, writes) {
        const changed = await remote.writeIfUnchanged(name, writes);
        meanwhile?.();
        meanwhile = null;
        return changed;
      },
    }));
    meanwhile = () => {
      elsewhere('projects', { icon: 'star', updatedAt: at('11:00') });
    };
    await db.projects.update('p1', { name: '新しい名前', updatedAt: at('09:00') });
    await reconnect(sync);
    await vi.waitFor(async () => {
      expect(await db.projects.get('p1')).toMatchObject({ name: '新しい名前', icon: 'star' });
    });
    expect(outbox.pending()).toEqual([]);
  });

  it('送り終えたあとに、送る前の古い内容が遅れて届いても、端末を巻き戻さない', async () => {
    const { sync, deliver } = await linked();
    await db.projects.update('p1', { name: '新しい名前', updatedAt: at('09:00') });
    await reconnect(sync);
    deliver('projects', { initial: false, upserts: [project('p1', '仕事')], removedIds: [] });
    await settle();
    expect((await db.projects.get('p1'))?.name).toBe('新しい名前');
    expect(outbox.pending()).toEqual([]);
  });

  it('比べる元がなければ（前の版から使っている端末）、クラウドを読まずに端末の方を送る', async () => {
    const { remote, external, data, reads } = memoryRemote();
    external('projects', [project('p1', 'クラウドの名前')]);
    const sync = setup(remote);
    await db.projects.add(project('p1', '端末の名前'));
    await reconnect(sync);
    expect(projectName(data('projects').get('p1'))).toBe('端末の名前');
    expect(reads).toEqual([]);
  });

  it('初めての接続でたくさん上げるときは、クラウドを読まない', async () => {
    const { remote, data, reads } = memoryRemote();
    const sync = setup(remote);
    const many = Array.from({ length: 450 }, (_, i) => project(`p${String(i)}`, '仕事'));
    await db.projects.bulkAdd(many);
    expect(await sync.link()).toBe(true);
    await reconnect(sync);
    expect(data('projects').size).toBe(450);
    expect(reads).toEqual([]);
  });

  it('つながらずに読めないときは、問題にせずに待ち、つながったらすぐに送る', async () => {
    let online = true;
    let onFresh: (fresh: boolean) => void = () => undefined;
    const { sync, data } = await linked((remote) => ({
      ...remote,
      read: (name, ids) =>
        online
          ? remote.read(name, ids)
          : Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' })),
      subscribe(name, listener, onError, fresh) {
        if (name === 'notes') onFresh = fresh;
        return remote.subscribe(name, listener, onError, fresh);
      },
    }));
    online = false;
    await db.projects.update('p1', { name: '新しい名前', updatedAt: at('09:00') });
    sync.start();
    await settle();
    await sync.flushNow();
    expect(outbox.pending().map((item) => item.id)).toEqual(['p1']);
    expect(phases.map((item) => item.phase)).not.toContain('error');

    onFresh(false);
    online = true;
    onFresh(true);
    await sent();
    expect(projectName(data('projects').get('p1'))).toBe('新しい名前');
    expect(phases.at(-1)?.phase).toBe('synced');
  });

  it('「この端末」を選んで置き換えたものは、食い違いにしない。同じ中身のものは送らない', async () => {
    const { remote, external, data, reads } = memoryRemote();
    external('notes', [note('n1', 'クラウドの文', '11:00'), note('n2', '同じ文')]);
    const sync = setup(remote, 'useDevice');
    await db.notes.bulkAdd([note('n1', '端末の文', '09:00'), note('n2', '同じ文')]);
    // つなぐ前から使っていた端末なので、送る予定には入っていない
    outbox.clear();
    expect(await sync.link()).toBe(true);
    await reconnect(sync);
    expect(data('notes').get('n1')).toMatchObject({ body: '端末の文' });
    expect(data('notes').size).toBe(2);
    expect(await localNotes()).toHaveLength(2);
    expect(conflicts).toEqual([]);
    expect(reads.flat()).toEqual(['n1']);
  });
});

describe('同じ繰り返しのタスクを、2 台で別々に完了にしたとき', () => {
  const at = (time: string) => `2026-12-25T${time}:00.000Z`;
  const daily = { frequency: 'daily' as const, interval: 1 };

  /**
   * 毎日の「日報」を、ほかの端末は 9 時に、この端末は電波のない 10 時に完了にした。
   * elsewhere は、ほかの端末が次回分に加えた変更
   */
  async function doneOnBoth(elsewhere: (doneId: string) => Partial<Task> = () => ({})) {
    let now = at('08:00');
    const { tasks } = createDexieRepositories(db, { now: () => new Date(now), createId });
    const source = await tasks.create({ title: '日報', dueDate: '2026-12-25', recurrence: daily });
    const cloud = memoryRemote();
    const sync = setup(cloud.remote);
    await linkAndStart(sync);
    sync.stop();

    const statuses = await db.statuses.toArray();
    const doneId = statuses.find((status) => status.category === 'done')?.id ?? '';
    const nextId = derivedId(source.id);
    const finished: Task = {
      ...source,
      statusId: doneId,
      completedAt: at('09:00'),
      recurrence: null,
      updatedAt: at('09:00'),
    };
    const following: Task = {
      ...buildTask(
        {
          title: '日報',
          dueDate: '2026-12-26',
          recurrence: daily,
          recurrenceSourceId: source.id,
        },
        { id: nextId, now: at('09:00'), order: 9, statuses },
      ),
      ...elsewhere(doneId),
    };
    cloud.external('tasks', [finished, following]);

    now = at('10:00');
    await tasks.update(source.id, { statusId: doneId });
    now = at('11:00');
    return {
      tasks,
      source,
      nextId,
      /** 電波が戻り、送るものがなくなって、端末もクラウドと同じ中身になるまで待つ */
      reconnect: async () => {
        sync.start();
        await vi.waitFor(
          async () => {
            expect(outbox.pending()).toEqual([]);
            const local = await db.tasks.toArray();
            expect(new Map(local.map((task) => [task.id, task]))).toEqual(cloud.data('tasks'));
          },
          { timeout: 4000 },
        );
        return cloud.data('tasks');
      },
    };
  }

  it('次回分は 1 つになり、手つかずのまま残る', async () => {
    const { source, nextId, reconnect } = await doneOnBoth();
    const cloud = await reconnect();
    expect([...cloud.keys()].sort()).toEqual([source.id, nextId].sort());
    const next = await db.tasks.get(nextId);
    expect(next).toMatchObject({ title: '日報', dueDate: '2026-12-26', recurrence: daily });
    expect(next?.updatedAt).toBe(next?.createdAt);
  });

  it('ほかの端末で次回分を直していたら、手つかずの方で上書きしない', async () => {
    const { nextId, reconnect } = await doneOnBoth(() => ({
      title: '日報（部長へ）',
      dueDate: '2026-12-28',
      updatedAt: at('09:30'),
    }));
    const cloud = await reconnect();
    expect(cloud.size).toBe(2);
    expect(cloud.get(nextId)).toMatchObject({ title: '日報（部長へ）', dueDate: '2026-12-28' });
  });

  it('両方で次回分を直していたら、両方とも残る', async () => {
    const { tasks, nextId, reconnect } = await doneOnBoth(() => ({
      title: '日報（部長へ）',
      updatedAt: at('09:30'),
    }));
    await tasks.update(nextId, { body: '来客の件を書く' });
    const cloud = await reconnect();
    expect(cloud.get(nextId)).toMatchObject({
      title: '日報（部長へ）',
      body: '来客の件を書く',
      recurrence: daily,
    });
  });

  it('ほかの端末で次回分も完了にしていたら、完了のまま、繰り返しは残さない', async () => {
    const { tasks, nextId, reconnect } = await doneOnBoth((doneId) => ({
      statusId: doneId,
      completedAt: at('09:30'),
      recurrence: null,
      updatedAt: at('09:30'),
    }));
    await tasks.update(nextId, { title: '日報（部長へ）' });
    const cloud = await reconnect();
    expect(cloud.get(nextId)).toMatchObject({
      title: '日報（部長へ）',
      completedAt: at('09:30'),
      recurrence: null,
    });
  });

  it('この端末で完了を取り消していても、ほかの端末の次回分は消さない', async () => {
    const { tasks, source, nextId, reconnect } = await doneOnBoth(() => ({
      title: '日報（部長へ）',
      updatedAt: at('09:30'),
    }));
    await tasks.update(source.id, { statusId: source.statusId });
    expect(await db.tasks.count()).toBe(1);
    const cloud = await reconnect();
    expect(cloud.get(nextId)).toMatchObject({ title: '日報（部長へ）', recurrence: daily });
    expect(cloud.get(source.id)).toMatchObject({ completedAt: at('09:00'), recurrence: null });
  });
});

describe('hasUserData', () => {
  it('ステータスだけなら、まだ使っていないとみなす', async () => {
    expect(hasUserData(await readLocal(db))).toBe(false);
    const tag: Tag = { id: 't1', name: 'a', color: COLOR_TOKENS[0] };
    await db.tags.add(tag);
    expect(hasUserData(await readLocal(db))).toBe(true);
  });
});
