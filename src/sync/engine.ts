import type { Table } from 'dexie';
import type { KinariDB } from '../data/dexie/db';
import { sortByOrder } from '../domain/order';
import type { StatusDef, Task } from '../domain/types';
import { markRemoteTransaction } from './middleware';
import type { Outbox } from './outbox';
import type { RemoteStore, RemoteTableEvent, Unsubscribe } from './remote';
import { SYNC_TABLES, type SyncRecord, type SyncSnapshot, type SyncTable } from './tables';

/** 初めてつなぐとき、端末とクラウドの両方にデータがあったらどちらを残すか */
export type InitialChoice = 'useCloud' | 'useDevice' | 'cancel';

export type SyncPhase = 'connecting' | 'synced' | 'sending' | 'offline' | 'error';

export interface SyncEngineOptions {
  db: KinariDB;
  remote: RemoteStore;
  outbox: Outbox;
  /** 両方にデータがあるとき、どちらを残すかを利用者に聞く */
  chooseInitial: () => Promise<InitialChoice>;
  onPhase: (phase: SyncPhase, error?: unknown) => void;
  /** 送るのを待つ時間（入力のたびに送らないよう、少しまとめる） */
  flushDelayMs?: number;
}

function table(db: KinariDB, name: SyncTable): Table<SyncRecord, string> {
  return db.table<SyncRecord, string>(name);
}

/** 端末のデータを読む */
export async function readLocal(db: KinariDB): Promise<SyncSnapshot> {
  const entries = await Promise.all(
    SYNC_TABLES.map(async (name) => [name, await table(db, name).toArray()] as const),
  );
  return Object.fromEntries(entries) as SyncSnapshot;
}

/** ステータス以外が空なら、まだ使っていない端末とみなす（ステータスは最初に既定のものが入る） */
export function hasUserData(snapshot: SyncSnapshot): boolean {
  return SYNC_TABLES.some((name) => name !== 'statuses' && snapshot[name].length > 0);
}

function isEmpty(snapshot: SyncSnapshot): boolean {
  return SYNC_TABLES.every((name) => snapshot[name].length === 0);
}

/** クラウドから受け取ったものを端末に書く（この書き込みはクラウドへ送り返さない） */
async function applyRemote(
  db: KinariDB,
  name: SyncTable,
  upserts: readonly SyncRecord[],
  removeIds: readonly string[],
): Promise<void> {
  if (upserts.length === 0 && removeIds.length === 0) return;
  const target = table(db, name);
  await db.transaction('rw', target, async (tx) => {
    markRemoteTransaction(tx.idbtrans);
    if (removeIds.length > 0) await target.bulkDelete([...removeIds]);
    if (upserts.length > 0) await target.bulkPut([...upserts]);
  });
}

/** 消えたステータスの代わり：同じ種類の先頭。なければ全体の先頭（ステータスが 1 つもなければ null） */
function substituteStatus(
  lost: StatusDef | undefined,
  statuses: readonly StatusDef[],
): StatusDef | null {
  const sorted = sortByOrder(statuses);
  const category = lost?.category ?? 'todo';
  return sorted.find((status) => status.category === category) ?? sorted[0] ?? null;
}

/**
 * 端末のデータをクラウドのデータで置き換える。
 * 送る予定にある記録は、つないでいる途中に書いたものなので、消さずに残す。
 * ただし、同じ ID の記録がクラウドにあればクラウドの方を使う。営業日の設定やメインのリストはどの端末でも
 * 同じ ID なので、残すと、新しい端末の初めの値でクラウドの設定を上書きしてしまう
 */
async function replaceLocal(db: KinariDB, snapshot: SyncSnapshot, outbox: Outbox): Promise<void> {
  const tables = SYNC_TABLES.map((name) => table(db, name));
  await db.transaction('rw', tables, async (tx) => {
    markRemoteTransaction(tx.idbtrans);
    const oldStatuses = await db.statuses.toArray();
    // この処理の前に確定した変更は、ここまでに送る予定へ入っている
    const pending = outbox.pending().filter((item) => {
      if (!snapshot[item.table].some((record) => record.id === item.id)) return true;
      outbox.done(item.table, item.id, item.seq);
      return false;
    });
    const pendingOf = (name: SyncTable) =>
      new Set(pending.filter((item) => item.table === name).map((item) => item.id));
    for (const name of SYNC_TABLES) {
      const keep = pendingOf(name);
      const ids = (await table(db, name).toCollection().primaryKeys()).map(String);
      await table(db, name).bulkDelete(ids.filter((id) => !keep.has(id)));
      await table(db, name).bulkPut(snapshot[name]);
    }
    // 残したタスクのステータスは、置き換えで消えていることがある（既定のステータスも端末ごとに ID が違う）
    const statuses = await db.statuses.toArray();
    const statusIds = new Set(statuses.map((status) => status.id));
    const kept = await db.tasks.bulkGet([...pendingOf('tasks')]);
    const moved: Task[] = [];
    for (const task of kept) {
      if (!task || statusIds.has(task.statusId)) continue;
      const next = substituteStatus(
        oldStatuses.find((status) => status.id === task.statusId),
        statuses,
      );
      if (next) moved.push({ ...task, statusId: next.id });
    }
    await db.tasks.bulkPut(moved);
  });
}

/** クラウドを端末のデータで置き換える（端末にないものはクラウドから消す）。途中でやめたら、残りは書かない */
async function replaceRemote(
  remote: RemoteStore,
  local: SyncSnapshot,
  cloud: SyncSnapshot,
  isCurrent: () => boolean,
): Promise<void> {
  for (const name of SYNC_TABLES) {
    if (!isCurrent()) return;
    const keep = new Set(local[name].map((record) => record.id));
    const removeIds = cloud[name].map((record) => record.id).filter((id) => !keep.has(id));
    await remote.write(name, local[name], removeIds);
  }
}

/**
 * 端末（IndexedDB）とクラウド（Firestore）をそろえ続ける。
 * 端末のデータが正本で、画面はこれまでどおり端末のデータを読む。変更はあとからクラウドへ送り、
 * ほかの端末の変更はクラウドから受け取って端末に書く。まだ送っていない記録は、受け取った方で上書きしない
 */
export class SyncEngine {
  private readonly options: SyncEngineOptions;
  private subscriptions: Unsubscribe[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private flushing: Promise<void> | null = null;
  private stopped = true;

  constructor(options: SyncEngineOptions) {
    this.options = options;
  }

  /**
   * 初めてつなぐ端末で、端末とクラウドのどちらを残すかを決めて一度そろえる。
   * cancel を選んだら false（つながない）。
   * この間に書いたものは送る予定に控えてあり、start のあとに送る（ここで消すと、クラウドにないものとして
   * 端末からも消えてしまう。2026-12-25 に直した）。
   * 途中でログアウトしたら isCurrent が false になる。そのあとは、端末にもクラウドにも書かない
   */
  async link(isCurrent: () => boolean = () => true): Promise<boolean> {
    const { db, remote, outbox, chooseInitial } = this.options;
    this.options.onPhase('connecting');
    const [local, cloud] = await Promise.all([readLocal(db), remote.getAll()]);
    if (!isCurrent()) return false;
    if (isEmpty(cloud)) {
      // クラウドが空なら、この端末のデータを上げる
      await replaceRemote(remote, local, cloud, isCurrent);
    } else if (!hasUserData(local)) {
      // この端末をまだ使っていなければ、クラウドのデータを受け取る
      await replaceLocal(db, cloud, outbox);
    } else {
      const choice = await chooseInitial();
      if (choice === 'cancel' || !isCurrent()) return false;
      if (choice === 'useCloud') {
        // 答えるまでに書いたものは「残さなかった方」に入る。守るのは、答えたあとに書いたものだけ
        outbox.clear();
        await replaceLocal(db, cloud, outbox);
      } else {
        // 答えるまでに書いたものも上げるので、読み直す
        await replaceRemote(remote, await readLocal(db), cloud, isCurrent);
      }
    }
    return true;
  }

  /** 送っていない変更を送り、クラウドの変更を受け取り始める */
  start(): void {
    this.stopped = false;
    this.options.onPhase('connecting');
    for (const name of SYNC_TABLES) {
      this.subscriptions.push(
        this.options.remote.subscribe(
          name,
          (event) => {
            void this.receive(name, event).catch((error: unknown) => {
              this.options.onPhase('error', error);
            });
          },
          (error) => {
            this.options.onPhase('error', error);
          },
        ),
      );
    }
    this.schedule(0);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions = [];
  }

  /** 端末で変更があったときに呼ぶ（ミドルウェアから） */
  noteLocalChange(name: SyncTable, ids: readonly string[]): void {
    for (const id of ids) this.options.outbox.add(name, id);
    this.schedule(this.options.flushDelayMs ?? 800);
  }

  /** すぐに送る（テストや、オンラインに戻ったとき） */
  async flushNow(): Promise<void> {
    clearTimeout(this.timer);
    await this.flush();
  }

  private schedule(delay: number): void {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush();
    }, delay);
  }

  private flush(): Promise<void> {
    this.flushing ??= this.flushOnce().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async flushOnce(): Promise<void> {
    const { db, remote, outbox, onPhase } = this.options;
    const pending = outbox.pending();
    if (pending.length === 0) {
      onPhase('synced');
      return;
    }
    onPhase('sending');
    try {
      for (const name of SYNC_TABLES) {
        const items = pending.filter((item) => item.table === name);
        if (items.length === 0) continue;
        const records = await table(db, name).bulkGet(items.map((item) => item.id));
        const upserts: SyncRecord[] = [];
        const removeIds: string[] = [];
        items.forEach((item, index) => {
          const record = records[index];
          if (record) upserts.push(record);
          else removeIds.push(item.id);
        });
        await remote.write(name, upserts, removeIds);
        for (const item of items) outbox.done(item.table, item.id, item.seq);
      }
      onPhase(outbox.pending().length === 0 ? 'synced' : 'sending');
      if (outbox.pending().length > 0) this.schedule(0);
    } catch (error: unknown) {
      onPhase(navigator.onLine ? 'error' : 'offline', error);
      // つながらないときは、しばらくしてからまた送る
      this.schedule(15_000);
    }
  }

  private async receive(name: SyncTable, event: RemoteTableEvent): Promise<void> {
    const { db, outbox } = this.options;
    const pending = (id: string) => outbox.has(name, id);
    const upserts = event.upserts.filter((record) => !pending(record.id));
    let removeIds = event.removedIds.filter((id) => !pending(id));
    if (event.initial) {
      // 最初の全件にないものは、つないでいない間にほかの端末で消されたもの
      const remoteIds = new Set(event.upserts.map((record) => record.id));
      const localIds = (await table(db, name).toCollection().primaryKeys()).map(String);
      removeIds = localIds.filter((id) => !remoteIds.has(id) && !pending(id));
    }
    await applyRemote(db, name, upserts, removeIds);
    if (outbox.pending().length === 0) this.options.onPhase('synced');
  }
}
