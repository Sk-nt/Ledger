import type { Table } from 'dexie';
import type { KinariDB } from '../data/dexie/db';
import { sortByOrder } from '../domain/order';
import type { StatusDef, Task } from '../domain/types';
import { markRemoteTransaction } from './middleware';
import type { Outbox, OutboxItem } from './outbox';
import { UnsentError, isAccountProblem } from './problems';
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
  /** 残さなかった方のデータを、置き換える直前に渡す（自動の控えに残す） */
  keepReplaced?: (side: 'device' | 'cloud', data: SyncSnapshot) => Promise<void>;
  /** 送るのを待つ時間（入力のたびに送らないよう、少しまとめる） */
  flushDelayMs?: number;
  /** クラウドの返事がこれだけないと、つながっていないとみなす */
  offlineAfterMs?: number;
}

const OFFLINE_AFTER_MS = 10_000;
/** 送るのに失敗したとき、もう一度送るまでの時間 */
const RETRY_MS = 15_000;
/** クラウドに断られた記録を、もう一度試すまでの時間（中身を直したときは、すぐに送る） */
const UNSENT_RETRY_MS = 5 * 60_000;
/** 1 回に送る件数。送り終えた分から控えを消すので、途中で閉じても次は続きから送れる */
const SEND_CHUNK = 200;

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

/**
 * クラウドを端末のデータで置き換える分を、すべて送る予定に入れる（端末にないものは、送るときにクラウドから消える）。
 * ここで直接送らないのは、送っている途中で閉じても、次に開いたときに続きから送れるようにするため
 */
function queueAll(outbox: Outbox, local: SyncSnapshot, cloud: SyncSnapshot): void {
  for (const name of SYNC_TABLES) {
    outbox.addAll(name, new Set([...local[name], ...cloud[name]].map((record) => record.id)));
  }
}

const keyOf = (item: { table: SyncTable; id: string }) => `${item.table}/${item.id}`;

/** 記録の題名（タスク・ノート・予定は title、ほかは name） */
function titleOf(record: SyncRecord | undefined): string | null {
  if (!record) return null;
  if ('title' in record && typeof record.title === 'string') return record.title;
  if ('name' in record && typeof record.name === 'string') return record.name;
  return null;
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
  /** クラウドの今の内容を受け取れているテーブル。全部そろうまで「同期済み」とは言わない */
  private readonly fresh = new Set<SyncTable>();
  private offline = false;
  private offlineTimer: ReturnType<typeof setTimeout> | undefined;
  /** 受け取れなくなった理由・送れなかった理由（なければ null） */
  private receiveProblem: unknown = null;
  private sendProblem: unknown = null;
  /** 1 件だけで送ってもクラウドに断られた記録。中身が変わる（seq が変わる）か、しばらくたつまで送らない */
  private readonly unsent = new Map<string, { seq: number; title: string | null }>();
  private unsentAt = 0;

  constructor(options: SyncEngineOptions) {
    this.options = options;
  }

  /**
   * 初めてつなぐ端末で、端末とクラウドのどちらを残すかを決めて一度そろえる。
   * cancel を選んだら false（つながない）。
   * 端末のデータを上げるときは、送る予定に入れるだけで、送るのは start のあと。この間に書いたものも
   * 送る予定に控えてある（ここで消すと、クラウドにないものとして端末からも消えてしまう。2026-12-25 に直した）。
   * 途中でログアウトしたら isCurrent が false になる。そのあとは何も書かない
   */
  async link(isCurrent: () => boolean = () => true): Promise<boolean> {
    const { db, remote, outbox, chooseInitial, keepReplaced } = this.options;
    this.options.onPhase('connecting');
    const [local, cloud] = await Promise.all([readLocal(db), remote.getAll()]);
    if (!isCurrent()) return false;
    if (isEmpty(cloud)) {
      // クラウドが空なら、この端末のデータを上げる
      queueAll(outbox, local, cloud);
    } else if (!hasUserData(local)) {
      // この端末をまだ使っていなければ、クラウドのデータを受け取る
      await replaceLocal(db, cloud, outbox);
    } else {
      const choice = await chooseInitial();
      if (choice === 'cancel' || !isCurrent()) return false;
      if (choice === 'useCloud') {
        // 答えるまでに書いたものは「残さなかった方」に入る。守るのは、答えたあとに書いたものだけ
        const answered = outbox.pending();
        await keepReplaced?.('device', await readLocal(db));
        if (!isCurrent()) return false;
        outbox.doneAll(answered);
        await replaceLocal(db, cloud, outbox);
      } else {
        await keepReplaced?.('cloud', cloud);
        if (!isCurrent()) return false;
        // 答えるまでに書いたものは、もう送る予定に入っている
        queueAll(outbox, local, cloud);
      }
    }
    return true;
  }

  /** 送っていない変更を送り、クラウドの変更を受け取り始める */
  start(): void {
    this.stopped = false;
    this.offline = false;
    this.receiveProblem = null;
    this.sendProblem = null;
    this.watchOffline();
    this.report();
    for (const name of SYNC_TABLES) {
      this.subscriptions.push(
        this.options.remote.subscribe(
          name,
          (event) => {
            if (event.initial) this.setFresh(name, true);
            void this.receive(name, event).catch((error: unknown) => {
              this.receiveProblem = error;
              this.report();
            });
          },
          (error) => {
            this.receiveProblem = error;
            this.report();
          },
          (fresh) => {
            this.setFresh(name, fresh);
          },
        ),
      );
    }
    this.schedule(0);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.offlineTimer);
    this.offlineTimer = undefined;
    for (const unsubscribe of this.subscriptions) unsubscribe();
    this.subscriptions = [];
    this.fresh.clear();
  }

  /** 今の様子を画面へ伝える。困ったことがあれば、送っている間もそれを先に伝える（表示がちらつかないように） */
  private report(): void {
    if (this.stopped) return;
    const { outbox, onPhase } = this.options;
    const problem = this.receiveProblem ?? this.sendProblem;
    const firstUnsent = [...this.unsent.values()].at(0);
    if (this.offline) onPhase('offline');
    else if (problem !== null) onPhase('error', problem);
    else if (firstUnsent) onPhase('error', new UnsentError(this.unsent.size, firstUnsent.title));
    else if (this.fresh.size < SYNC_TABLES.length) onPhase('connecting');
    else onPhase(outbox.pending().length === 0 ? 'synced' : 'sending');
  }

  private setFresh(name: SyncTable, fresh: boolean): void {
    if (fresh) this.fresh.add(name);
    else this.fresh.delete(name);
    if (this.fresh.size === SYNC_TABLES.length) {
      clearTimeout(this.offlineTimer);
      this.offlineTimer = undefined;
      this.offline = false;
    } else {
      this.watchOffline();
    }
    this.report();
  }

  /** 受け取れない間が続いたら、つながっていないとみなす（すぐ戻るときは、何も言わない） */
  private watchOffline(): void {
    if (this.stopped || this.offline) return;
    this.offlineTimer ??= setTimeout(() => {
      this.offlineTimer = undefined;
      this.offline = true;
      this.report();
    }, this.options.offlineAfterMs ?? OFFLINE_AFTER_MS);
  }

  /** 端末で変更があったときに呼ぶ（ミドルウェアから） */
  noteLocalChange(name: SyncTable, ids: readonly string[]): void {
    this.options.outbox.addAll(name, ids);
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

  /** まだ送っていない変更のうち、今送るもの（クラウドに断られたままのものを除く） */
  private waiting(): OutboxItem[] {
    return this.options.outbox
      .pending()
      .filter((item) => this.unsent.get(keyOf(item))?.seq !== item.seq);
  }

  private async flushOnce(): Promise<void> {
    const { outbox } = this.options;
    const retry = Date.now() - this.unsentAt >= UNSENT_RETRY_MS;
    const items = retry ? outbox.pending() : this.waiting();
    this.report();
    try {
      for (const name of SYNC_TABLES) {
        const rows = items.filter((item) => item.table === name);
        for (let start = 0; start < rows.length; start += SEND_CHUNK) {
          if (this.stopped) return;
          await this.sendOrSkip(name, rows.slice(start, start + SEND_CHUNK));
        }
      }
      this.sendProblem = null;
      // ほかのタブが先に送ったものは、送れない記録から外す
      const left = new Set(outbox.pending().map(keyOf));
      for (const key of this.unsent.keys()) if (!left.has(key)) this.unsent.delete(key);
      // 送っている間に変わったものがあれば続けて送る
      if (this.waiting().length > 0) this.schedule(0);
      else if (this.unsent.size > 0) this.schedule(UNSENT_RETRY_MS);
    } catch (error: unknown) {
      this.sendProblem = error;
      this.schedule(RETRY_MS);
    }
    this.report();
  }

  /** まとめて送る。断られたら 1 件ずつ送り、送れない 1 件のために、ほかが止まらないようにする */
  private async sendOrSkip(name: SyncTable, items: readonly OutboxItem[]): Promise<void> {
    try {
      await this.send(name, items);
    } catch (error: unknown) {
      if (isAccountProblem(error)) throw error;
      for (const item of items) {
        if (this.stopped) return;
        try {
          await this.send(name, [item]);
        } catch (itemError: unknown) {
          if (isAccountProblem(itemError)) throw itemError;
          console.error('クラウドへ送れない記録', keyOf(item), itemError);
          const record = await table(this.options.db, name).get(item.id);
          this.unsent.set(keyOf(item), { seq: item.seq, title: titleOf(record) });
          this.unsentAt = Date.now();
        }
      }
    }
  }

  private async send(name: SyncTable, items: readonly OutboxItem[]): Promise<void> {
    const { db, remote, outbox } = this.options;
    const records = await table(db, name).bulkGet(items.map((item) => item.id));
    const upserts: SyncRecord[] = [];
    const removeIds: string[] = [];
    items.forEach((item, index) => {
      const record = records[index];
      if (record) upserts.push(record);
      else removeIds.push(item.id);
    });
    await remote.write(name, upserts, removeIds);
    outbox.doneAll(items);
    for (const item of items) this.unsent.delete(keyOf(item));
  }

  private async receive(name: SyncTable, event: RemoteTableEvent): Promise<void> {
    const { db, outbox } = this.options;
    // 届いた時点で送る前だったものは、書き込みを待つ間に送り終えても、この内容には入っていない。
    // クラウドにないものとして消さないよう、先に控えておく
    const waiting = new Set(
      outbox
        .pending()
        .filter((item) => item.table === name)
        .map((item) => item.id),
    );
    const pending = (id: string) => waiting.has(id) || outbox.has(name, id);
    const upserts = event.upserts.filter((record) => !pending(record.id));
    let removeIds = event.removedIds.filter((id) => !pending(id));
    if (event.initial) {
      // 最初の全件にないものは、つないでいない間にほかの端末で消されたもの
      const remoteIds = new Set(event.upserts.map((record) => record.id));
      const localIds = (await table(db, name).toCollection().primaryKeys()).map(String);
      removeIds = localIds.filter((id) => !remoteIds.has(id) && !pending(id));
    }
    await applyRemote(db, name, upserts, removeIds);
    this.report();
  }
}
