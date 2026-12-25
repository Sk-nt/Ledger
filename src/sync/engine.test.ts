import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openKinariDB, type KinariDB } from '../data/dexie';
import { buildTask } from '../domain/task';
import {
  COLOR_TOKENS,
  type CalendarSettings,
  type Project,
  type StatusDef,
  type Tag,
} from '../domain/types';
import { CALENDAR_SETTINGS_ID } from '../domain/workdays';
import { createId } from '../lib/id';
import { SyncEngine, hasUserData, readLocal, type InitialChoice, type SyncPhase } from './engine';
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
  const remote: RemoteStore = {
    getAll: () =>
      Promise.resolve(
        Object.fromEntries(
          SYNC_TABLES.map((name) => [name, [...tableOf(name).values()]]),
        ) as SyncSnapshot,
      ),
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
  /** ほかの端末が書いたことにする */
  function external(name: SyncTable, upserts: SyncRecord[], removedIds: string[] = []) {
    for (const record of upserts) tableOf(name).set(record.id, record);
    for (const id of removedIds) tableOf(name).delete(id);
    for (const listener of listeners.get(name) ?? []) {
      listener({ initial: false, upserts, removedIds });
    }
  }
  return { remote, data: tableOf, external };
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
let engine: SyncEngine | null;
/** 画面へ伝えた様子（古い順） */
let phases: { phase: SyncPhase; error: unknown }[];

function setup(
  remote: RemoteStore,
  choice: InitialChoice | (() => Promise<InitialChoice>) = 'useCloud',
) {
  engine = new SyncEngine({
    db,
    remote,
    outbox,
    chooseInitial: typeof choice === 'function' ? choice : () => Promise.resolve(choice),
    onPhase: (phase, error) => {
      phases.push({ phase, error });
    },
    flushDelayMs: 0,
    offlineAfterMs: 20,
  });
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
  engine = null;
  phases = [];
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

describe('hasUserData', () => {
  it('ステータスだけなら、まだ使っていないとみなす', async () => {
    expect(hasUserData(await readLocal(db))).toBe(false);
    const tag: Tag = { id: 't1', name: 'a', color: COLOR_TOKENS[0] };
    await db.tags.add(tag);
    expect(hasUserData(await readLocal(db))).toBe(true);
  });
});
