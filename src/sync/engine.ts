import type { Table } from 'dexie';
import type { KinariDB } from '../data/dexie/db';
import { withoutTaskIds } from '../domain/notes';
import { sortByOrder } from '../domain/order';
import type { Note, StatusDef, Task } from '../domain/types';
import { createId } from '../lib/id';
import type { BaseEntry, BaseStore } from './baseStore';
import { TRANSACTION_SIZE, bytesOf, splitBatches } from './batches';
import { mergeRecords, sameRecord } from './merge';
import { markRemoteTransaction } from './middleware';
import { firstContent, isNextOccurrence } from './nextOccurrence';
import type { Outbox, OutboxItem } from './outbox';
import { UnsentError, isAccountProblem, isOfflineProblem, logText } from './problems';
import type { RemoteStore, RemoteTableEvent, Unsubscribe } from './remote';
import { SYNC_TABLES, type SyncRecord, type SyncSnapshot, type SyncTable } from './tables';

/** 初めてつなぐとき、端末とクラウドの両方にデータがあったらどちらを残すか */
export type InitialChoice = 'useCloud' | 'useDevice' | 'cancel';

export type SyncPhase = 'connecting' | 'synced' | 'sending' | 'offline' | 'error';

export interface SyncEngineOptions {
  db: KinariDB;
  remote: RemoteStore;
  outbox: Outbox;
  /** 記録ごとの、最後にクラウドとそろっていた中身 */
  bases: BaseStore;
  /** 両方にデータがあるとき、どちらを残すかを利用者に聞く */
  chooseInitial: () => Promise<InitialChoice>;
  onPhase: (phase: SyncPhase, error?: unknown) => void;
  /** 残さなかった方のデータを、置き換える直前に渡す（自動の控えに残す） */
  keepReplaced?: (side: 'device' | 'cloud', data: SyncSnapshot) => Promise<void>;
  /** 同じノートの本文を 2 台で直していて、負けた方を控えのノートに残した */
  onNoteConflict?: (original: { id: string; title: string }, copyId: string) => void;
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
/** 読んでから書くまでの間にほかの端末に変えられたとき、続けてやり直す回数 */
const MAX_ATTEMPTS = 5;
/** 続けて変えられて書けなかったとき、もう一度送るまでの時間 */
const BUSY_RETRY_MS = 3_000;
/** 同じノートの控えを、新しく作らずに差し替える時間。2 台で打ち続けても、控えが増え続けないように */
const COPY_REUSE_MS = 10 * 60_000;
/** 差し替えてなくなってもよい、前の控えの文字数（打ち直しの分） */
const COPY_LOSS = 20;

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

/** クラウドの中身。null は「ない」 */
type Content = SyncRecord | null;

interface RemoteChange {
  id: string;
  content: Content;
}

/**
 * クラウドから受け取ったものを端末に書く（この書き込みはクラウドへ送り返さない）。
 * 待つ間に端末で変わった記録は上書きせず、書いたものだけを返す
 */
async function applyRemote(
  db: KinariDB,
  name: SyncTable,
  changes: readonly RemoteChange[],
  pendingIds: () => ReadonlySet<string>,
): Promise<RemoteChange[]> {
  if (changes.length === 0) return [];
  const target = table(db, name);
  return db.transaction('rw', target, async (tx) => {
    markRemoteTransaction(tx.idbtrans);
    // 先に始まっていた書き込みが終わるのを待つ。その変更は、ここまでに送る予定へ入っている
    await target.toCollection().limit(1).primaryKeys();
    const pending = pendingIds();
    const applied = changes.filter(({ id }) => !pending.has(id));
    const upserts = applied.map(({ content }) => content).filter((content) => content !== null);
    const removeIds = applied.filter(({ content }) => content === null).map(({ id }) => id);
    if (removeIds.length > 0) await target.bulkDelete(removeIds);
    if (upserts.length > 0) await target.bulkPut(upserts);
    return applied;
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
 * もう同じ中身のものは送らない。
 * ここで直接送らないのは、送っている途中で閉じても、次に開いたときに続きから送れるようにするため
 */
function queueAll(outbox: Outbox, local: SyncSnapshot, cloud: SyncSnapshot): void {
  for (const name of SYNC_TABLES) {
    const inCloud = new Map(cloud[name].map((record) => [record.id, record]));
    const ids = new Set(inCloud.keys());
    for (const record of local[name]) {
      if (sameRecord(record, inCloud.get(record.id))) ids.delete(record.id);
      else ids.add(record.id);
    }
    outbox.addAll(name, ids);
  }
}

const keyOf = (item: { table: SyncTable; id: string }) => `${item.table}/${item.id}`;

const markOf = (item: OutboxItem) => `${keyOf(item)}/${String(item.seq)}`;

function sameContent(a: Content, b: Content): boolean {
  return a === null || b === null ? a === b : sameRecord(a, b);
}

/** 控えのノート。expected は、差し替える前の控えの中身（新しく作るなら null） */
interface ConflictCopy {
  record: Note;
  expected: Note | null;
}

/** 比べた結果、クラウドと端末をどうそろえるか */
interface Plan {
  item: OutboxItem;
  /** 読んだときの端末とクラウドの中身 */
  from: SyncRecord;
  cloud: SyncRecord;
  /** 読んだときの、比べる元の控え */
  seen: Content;
  /** 両方に置く中身 */
  record: SyncRecord;
  copy: ConflictCopy | null;
}

interface NoteConflict {
  original: { id: string; title: string };
  copyId: string;
}

/** クラウドを読めなかった。どの記録のせいでもないので、1 件ずつ試さない */
class ReadProblem extends Error {
  readonly reason: unknown;

  constructor(reason: unknown) {
    super('read');
    this.name = 'ReadProblem';
    this.reason = reason;
  }
}

/** 今のクラウドの中身と端末の中身を比べる元。クラウドにあるのが自分の送ったものなら、送ったときの端末の中身 */
function baseFor(entry: BaseEntry, cloud: SyncRecord): Content {
  if (entry.base !== null && sameRecord(entry.base, cloud)) return entry.base;
  const sent = entry.sending.findLast(({ record }) => sameRecord(record, cloud));
  return sent?.from ?? entry.base;
}

/** 前の控えの文が、少しの打ち直しを除いて next に残っているか（同じ文を打ち続けた続きか） */
function continues(previous: string, next: string): boolean {
  const limit = Math.min(previous.length, next.length);
  let head = 0;
  while (head < limit && previous[head] === next[head]) head += 1;
  let tail = 0;
  while (tail < limit - head && previous.at(-1 - tail) === next.at(-1 - tail)) tail += 1;
  return previous.length - head - tail <= COPY_LOSS;
}

/** 前の控えに、新しい控えの中身を入れる。手を付けていない印（作った日時と直した日時が同じ）は残す */
function refill(previous: Note, copy: Note): Note {
  const { id, createdAt } = previous;
  return { ...copy, id, createdAt, updatedAt: createdAt };
}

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
 * ほかの端末の変更はクラウドから受け取って端末に書く。まだ送っていない記録は、受け取った方で上書きしない。
 * 送る前にクラウドの今の中身を読み、最後にそろっていた中身（bases）と比べる。ほかの端末も同じ記録を
 * 変えていたら、混ぜたものを端末とクラウドの両方に置く（merge.ts。2026-12-25）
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
  /** 受け取ったものは、テーブルごとに届いた順で書く */
  private readonly receiving = new Map<SyncTable, Promise<void>>();
  /** 直接読んだり、確かめながら書いたりして知ったクラウドの中身で、購読にはまだ届いていないもの */
  private readonly awaiting = new Map<string, Content>();
  /** 送る前だったので受け取らなかったもの（最後に届いた中身） */
  private readonly skipped = new Map<string, Content>();
  /** 届いた順では今の中身が分からず、クラウドを読んで確かめるもの */
  private readonly recheck = new Map<string, { table: SyncTable; id: string }>();
  /** ほかの端末と取り合いになって、書けなかったものがある */
  private busy = false;
  /** つながらなくて送れていない。つながったらすぐに送る */
  private waitingForCloud = false;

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
    const { db, remote, outbox, bases, chooseInitial, keepReplaced } = this.options;
    this.options.onPhase('connecting');
    const [local, cloud] = await Promise.all([readLocal(db), remote.getAll()]);
    if (!isCurrent()) return false;
    if (isEmpty(cloud)) {
      // クラウドが空なら、この端末のデータを上げる
      await bases.replaceAll(cloud);
      if (!isCurrent()) return false;
      queueAll(outbox, local, cloud);
    } else if (!hasUserData(local)) {
      // この端末をまだ使っていなければ、クラウドのデータを受け取る
      await replaceLocal(db, cloud, outbox);
      await bases.replaceAll(cloud);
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
        await bases.replaceAll(cloud);
      } else {
        await keepReplaced?.('cloud', cloud);
        if (!isCurrent()) return false;
        // 今のクラウドの中身を知ったうえで置き換えるので、食い違いにはしない
        await bases.replaceAll(cloud);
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
    this.awaiting.clear();
    this.skipped.clear();
    this.recheck.clear();
    this.waitingForCloud = false;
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
      if (this.waitingForCloud) {
        this.waitingForCloud = false;
        this.schedule(0);
      }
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
      await this.recheckAll();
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
      if (this.takeBusy()) this.schedule(BUSY_RETRY_MS);
      else if (this.waiting().length > 0 || this.recheck.size > 0) this.schedule(0);
      else if (this.unsent.size > 0) this.schedule(UNSENT_RETRY_MS);
    } catch (error: unknown) {
      const reason = error instanceof ReadProblem ? error.reason : error;
      // つながらないだけなら、問題にはしない。知らせは、受け取れない間が続いたときに出す（watchOffline）
      this.waitingForCloud = isOfflineProblem(reason);
      this.sendProblem = this.waitingForCloud ? null : reason;
      this.schedule(RETRY_MS);
    }
    this.report();
  }

  private takeBusy(): boolean {
    const { busy } = this;
    this.busy = false;
    return busy;
  }

  /** 送っている間に止められたか */
  private isStopped(): boolean {
    return this.stopped;
  }

  /** まとめて送る。断られたら 1 件ずつ送り、送れない 1 件のために、ほかが止まらないようにする */
  private async sendOrSkip(name: SyncTable, items: readonly OutboxItem[]): Promise<void> {
    /** どの記録を送っても同じように失敗するか */
    const isShared = (error: unknown) =>
      error instanceof ReadProblem || isAccountProblem(error) || isOfflineProblem(error);
    try {
      await this.send(name, items);
    } catch (error: unknown) {
      if (isShared(error)) throw error;
      // まとまりに分けて送るので、もう送れているものもある
      const left = new Set(this.options.outbox.pending().map(markOf));
      for (const item of items.filter((sent) => left.has(markOf(sent)))) {
        if (this.stopped) return;
        try {
          await this.send(name, [item]);
        } catch (itemError: unknown) {
          if (isShared(itemError)) throw itemError;
          console.error('クラウドへ送れない記録', keyOf(item), logText(itemError));
          const record = await table(this.options.db, name).get(item.id);
          this.unsent.set(keyOf(item), { seq: item.seq, title: titleOf(record) });
          this.unsentAt = Date.now();
        }
      }
    }
  }

  /** 送る。読んでから書くまでの間にほかの端末が変えていたら、読み直してやり直す */
  private async send(name: SyncTable, items: readonly OutboxItem[]): Promise<void> {
    let rest = items;
    for (let attempt = 0; attempt < MAX_ATTEMPTS && rest.length > 0; attempt += 1) {
      if (this.stopped) return;
      rest = await this.sendOnce(name, rest);
    }
    if (rest.length > 0) this.busy = true;
  }

  /** 1 回送り、ほかの端末が先に変えていて送れなかったものを返す */
  private async sendOnce(name: SyncTable, items: readonly OutboxItem[]): Promise<OutboxItem[]> {
    const { db, remote, bases } = this.options;
    const ids = items.map((item) => item.id);
    // 端末に書いたばかりのものは、比べる元も書き終わるのを待つ
    await this.receiving.get(name);
    const entries = await bases.get(name, ids);
    const locals = await table(db, name).bulkGet(ids);
    // このあとクラウドを読むので、これまでに届いた分は気にしなくてよい
    for (const item of items) this.skipped.delete(keyOf(item));
    // 比べる元のないもの（初めての接続で上げる数千件など）は読まない。ただし、繰り返しの次回分は、
    // ほかの端末も同じ ID で作っていることがあるので読む（作ってすぐ取り消し、もう端末にないものも）
    const comparable = items.filter((item, index) => {
      const local = locals[index];
      if (entries.has(item.id)) return local !== undefined;
      return name === 'tasks' && (local === undefined || isNextOccurrence(local));
    });
    const cloud = await this.readCloud(
      name,
      comparable.map((item) => item.id),
    );
    if (this.isStopped()) return [];

    const plans: Plan[] = [];
    const plain: { item: OutboxItem; record: Content }[] = [];
    for (const [index, item] of items.entries()) {
      const local = locals[index];
      const current = cloud.get(item.id);
      const entry = entries.get(item.id) ?? { base: null, sending: [] };
      if (!local && current && isNextOccurrence(current)) {
        // この端末では送る前に取り消した次回分を、ほかの端末が作っていた。消さずに、受け取る
        this.recheck.set(keyOf(item), { table: name, id: item.id });
        this.complete(name, [{ item, record: null }]);
        continue;
      }
      const plan = local && current ? await this.planFor(name, item, local, current, entry) : null;
      if (plan) plans.push(plan);
      else plain.push({ item, record: local ?? null });
    }
    await this.sendPlain(name, plain);

    const changed: OutboxItem[] = [];
    const needsWrite = ({ copy, cloud: current, record }: Plan) =>
      copy !== null || !sameRecord(current, record);
    const settled = plans.filter((plan) => !needsWrite(plan));
    this.expect(name, settled);
    await this.finish(name, settled);
    const groups = splitBatches(
      plans.filter(needsWrite),
      ({ record, copy }) => bytesOf(record) + (copy ? bytesOf(copy.record) : 0),
      TRANSACTION_SIZE,
    );
    for (const group of groups) {
      if (this.isStopped()) return [];
      // 送っている途中で閉じても、次に開いたとき、クラウドにあるのが自分の送ったものだと分かるように
      await bases.addSending(
        name,
        group.map(({ record, from }) => ({ record, from })),
      );
      this.expect(name, group);
      const lost = new Set(
        await remote.writeIfUnchanged(
          name,
          group.map(({ cloud: expected, record, copy }) => ({ expected, record, copy })),
        ),
      );
      for (const { item } of group) {
        if (!lost.has(item.id)) continue;
        this.awaiting.delete(keyOf(item));
        changed.push(item);
      }
      await this.finish(
        name,
        group.filter(({ item }) => !lost.has(item.id)),
      );
    }
    return changed;
  }

  /** 比べずに、端末の中身をそのまま送る（端末にないものは、クラウドからも消す） */
  private async sendPlain(
    name: SyncTable,
    sent: readonly { item: OutboxItem; record: Content }[],
  ): Promise<void> {
    if (sent.length === 0) return;
    const { remote, bases } = this.options;
    const upserts = sent.map(({ record }) => record).filter((record) => record !== null);
    const removeIds = sent.filter(({ record }) => record === null).map(({ item }) => item.id);
    // まとめ書きは Firestore が順番を守るので、購読に古いものは届かない
    for (const { item } of sent) this.awaiting.delete(keyOf(item));
    await remote.write(name, upserts, removeIds);
    await bases.settle(name, upserts);
    await bases.remove(name, removeIds);
    this.complete(name, sent);
  }

  private async readCloud(
    name: SyncTable,
    ids: readonly string[],
  ): Promise<Map<string, SyncRecord>> {
    if (ids.length === 0) return new Map<string, SyncRecord>();
    try {
      return await this.options.remote.read(name, ids);
    } catch (error: unknown) {
      throw new ReadProblem(error);
    }
  }

  /** 端末とクラウドの中身を比べ、どうそろえるかを決める。比べる元がなければ null */
  private async planFor(
    name: SyncTable,
    item: OutboxItem,
    from: SyncRecord,
    cloud: SyncRecord,
    entry: BaseEntry,
  ): Promise<Plan | null> {
    const plan = { item, from, cloud, seen: entry.base, copy: null };
    if (sameRecord(from, cloud)) return { ...plan, record: cloud };
    const base = baseFor(entry, cloud) ?? (await this.firstContentOf(from, cloud));
    if (base === null) return null;
    if (sameRecord(base, cloud)) return { ...plan, record: from };
    const { record, copy } = mergeRecords(name, base, from, cloud, this.copyOptions());
    if (copy === null) return { ...plan, record };
    // 前の控えは、クラウドでも手を付けていないときだけ差し替える
    const previous = await this.reusableCopy(record, copy);
    const kept = previous && (await this.readCloud(name, [previous.id])).get(previous.id);
    return {
      ...plan,
      record,
      copy:
        previous && sameRecord(previous, kept)
          ? { record: refill(previous, copy), expected: previous }
          : { record: copy, expected: null },
    };
  }

  /** 2 台で別々に作った、繰り返しの次回分を比べる元。次回分でなければ null */
  private async firstContentOf(from: SyncRecord, cloud: SyncRecord): Promise<Content> {
    if (!isNextOccurrence(from) || !isNextOccurrence(cloud)) return null;
    const { db, bases } = this.options;
    const sourceId = from.recurrenceSourceId ?? '';
    const known = (await bases.get('tasks', [sourceId])).get(sourceId)?.base;
    return firstContent((known as Task | undefined) ?? (await db.tasks.get(sourceId)), from, cloud);
  }

  private copyOptions(): { copyId: string; now: string } {
    return { copyId: createId(), now: new Date().toISOString() };
  }

  /**
   * 差し替えてよい控え：同じノートで少し前に作り、まだ手を付けておらず、送り終えているもの。
   * 前の控えの文がどこにも残らなくなるなら、差し替えない
   */
  private async reusableCopy(record: SyncRecord, copy: Note): Promise<Note | undefined> {
    const { db, outbox } = this.options;
    const oldest = Date.now() - COPY_REUSE_MS;
    const bodies = [copy.body];
    if ('body' in record && typeof record.body === 'string') {
      bodies.push(withoutTaskIds(record.body));
    }
    const found = await db.notes
      .filter(
        (note) =>
          note.conflictOf === record.id &&
          note.deletedAt == null &&
          note.createdAt === note.updatedAt &&
          Date.parse(note.createdAt) >= oldest,
      )
      .toArray();
    return found.find(
      (note) => !outbox.has('notes', note.id) && bodies.some((body) => continues(note.body, body)),
    );
  }

  /** 知ったクラウドの中身を控える。購読にこれより古いものが届いても、それで巻き戻さないように */
  private expect(name: SyncTable, plans: readonly Plan[]): void {
    for (const { record, copy } of plans) {
      this.awaiting.set(keyOf({ table: name, id: record.id }), record);
      if (copy) this.awaiting.set(keyOf({ table: name, id: copy.record.id }), copy.record);
    }
  }

  /** クラウドに置き終えた（か、もう置いてあった）中身に、端末もそろえる */
  private async finish(name: SyncTable, plans: readonly Plan[]): Promise<void> {
    // 途中でログアウトしたら、端末には書かない。次につないだとき、送った控え（sending）から続ける
    if (plans.length === 0 || this.stopped) return;
    const { late, conflicts } = await this.applyPlans(
      name,
      plans.filter(({ from, record, copy }) => copy !== null || !sameRecord(from, record)),
    );
    // 比べる元は、端末に書いたあとで進める。先に進めると、間で閉じたときにクラウドの変更を巻き戻してしまう
    await this.options.bases.settle(
      name,
      plans.flatMap(({ record, copy }) => (copy ? [record, copy.record] : [record])),
      new Map(plans.map(({ item, seen }) => [item.id, seen])),
    );
    // 待つ間に端末でまた直されたものは、送る予定に残す（続けて送る）
    this.complete(
      name,
      plans.filter(({ item }) => !late.has(item.id)),
    );
    for (const { original, copyId } of conflicts) this.options.onNoteConflict?.(original, copyId);
  }

  /** 混ぜた中身と控えのノートを、端末に書く。返す late は、待つ間に端末でまた直されていたもの */
  private async applyPlans(
    name: SyncTable,
    plans: readonly Plan[],
  ): Promise<{ late: Set<string>; conflicts: NoteConflict[] }> {
    const { db, outbox } = this.options;
    const late = new Set<string>();
    const conflicts: NoteConflict[] = [];
    if (plans.length === 0) return { late, conflicts };
    const target = table(db, name);
    await db.transaction('rw', target, async (tx) => {
      markRemoteTransaction(tx.idbtrans);
      const locals = await target.bulkGet(plans.map(({ item }) => item.id));
      const puts = new Map<string, SyncRecord>();
      /** まだクラウドにない控え。送る予定に入れてから端末に置く */
      const putLater = (copy: Note) => {
        outbox.add(name, copy.id);
        puts.set(copy.id, copy);
      };
      for (const [index, { item, from, record, copy }] of plans.entries()) {
        const original = { id: item.id, title: titleOf(record) ?? '' };
        if (copy) {
          const current = copy.expected && (await target.get(copy.record.id));
          if (!copy.expected || sameRecord(current ?? undefined, copy.expected)) {
            // すぐに置く。下でもう一度混ぜたとき、新しい控えを増やさずに、これを差し替えられるように
            await target.put(copy.record);
            if (!copy.expected) conflicts.push({ original, copyId: copy.record.id });
          } else {
            // 差し替える控えに、この端末で手を付け始めていた。そちらは残し、別の控えにする
            const another = { ...copy.record, id: createId() };
            putLater(another);
            conflicts.push({ original, copyId: another.id });
          }
        }
        const local = locals[index];
        if (local && sameRecord(local, from)) {
          puts.set(item.id, record);
          continue;
        }
        late.add(item.id);
        // 待つ間に完全に消していたら、戻さない。続けて送るときに、クラウドからも消える
        if (!local) continue;
        const again = mergeRecords(name, from, local, record, this.copyOptions());
        puts.set(item.id, again.record);
        if (!again.copy) continue;
        const previous = await this.reusableCopy(again.record, again.copy);
        if (previous) {
          putLater(refill(previous, again.copy));
        } else {
          putLater(again.copy);
          conflicts.push({ original, copyId: again.copy.id });
        }
      }
      // ここまでに送る予定から外れていても、直したものは続けて送る
      for (const id of late) if (!outbox.has(name, id)) outbox.add(name, id);
      await target.bulkPut([...puts.values()]);
    });
    return { late, conflicts };
  }

  /** 送り終えた。待つ間にまた変わったものは、送る予定に残る */
  private complete(name: SyncTable, sent: readonly { item: OutboxItem; record: Content }[]): void {
    this.options.outbox.doneAll(sent.map(({ item }) => item));
    for (const { item, record } of sent) {
      const key = keyOf(item);
      this.unsent.delete(key);
      // 送っている間に別の中身が届いていたら、どちらが新しいかをクラウドで確かめる
      const skipped = this.skipped.get(key);
      if (skipped === undefined) continue;
      this.skipped.delete(key);
      if (!sameContent(skipped, record)) this.recheck.set(key, { table: name, id: item.id });
    }
  }

  private pendingIds(name: SyncTable): Set<string> {
    const items = this.options.outbox.pending().filter((item) => item.table === name);
    return new Set(items.map((item) => item.id));
  }

  /** テーブルごとに、頼まれた順で端末に書く */
  private enqueue(name: SyncTable, work: () => Promise<void>): Promise<void> {
    const next = (this.receiving.get(name) ?? Promise.resolve()).then(work);
    this.receiving.set(
      name,
      next.catch(() => undefined),
    );
    return next;
  }

  /** 届いた中身を、端末に書いてよいか。waiting は、まだ送っていない記録 */
  private accepts(
    name: SyncTable,
    { id, content }: RemoteChange,
    waiting: ReadonlySet<string>,
  ): boolean {
    const key = keyOf({ table: name, id });
    const awaited = this.awaiting.get(key);
    const arrived = awaited !== undefined && sameContent(awaited, content);
    if (arrived) this.awaiting.delete(key);
    if (waiting.has(id)) {
      if (arrived) this.skipped.delete(key);
      else this.skipped.set(key, content);
      return false;
    }
    if (this.recheck.has(key) || (awaited !== undefined && !arrived)) {
      // 自分が書く前の古いものか、そのあとにほかの端末が変えたものかは、見分けられない
      this.recheck.set(key, { table: name, id });
      this.schedule(0);
      return false;
    }
    return true;
  }

  private receive(name: SyncTable, event: RemoteTableEvent): Promise<void> {
    // 届いた時点で送る前だったものは、書き込みを待つ間に送り終えても、この内容には入っていない。
    // クラウドにないものとして消さないよう、先に控えておく
    const waiting = this.pendingIds(name);
    const arrived: RemoteChange[] = [
      ...event.removedIds.map((id) => ({ id, content: null })),
      ...event.upserts.map((record) => ({ id: record.id, content: record })),
    ];
    const changes = arrived.filter((change) => this.accepts(name, change, waiting));
    return this.enqueue(name, async () => {
      if (this.stopped) return;
      if (event.initial) {
        // 最初の全件にないものは、つないでいない間にほかの端末で消されたもの
        const remoteIds = new Set(event.upserts.map((record) => record.id));
        const localIds = await table(this.options.db, name).toCollection().primaryKeys();
        for (const id of localIds.map(String)) {
          const change = { id, content: null };
          if (!remoteIds.has(id) && this.accepts(name, change, waiting)) changes.push(change);
        }
      }
      await this.applyAndKeep(name, changes, waiting);
      this.report();
    });
  }

  /** 受け取ったものを端末に書き、書いたものだけ、比べる元も進める（書かなかったものを進めると、食い違いを見落とす） */
  private async applyAndKeep(
    name: SyncTable,
    changes: readonly RemoteChange[],
    waiting: ReadonlySet<string>,
  ): Promise<void> {
    const { db, bases } = this.options;
    const applied = await applyRemote(
      db,
      name,
      changes,
      () => new Set([...waiting, ...this.pendingIds(name)]),
    );
    const done = new Set(applied);
    for (const change of changes) {
      if (!done.has(change)) {
        this.skipped.set(keyOf({ table: name, id: change.id }), change.content);
      }
    }
    await bases.settle(
      name,
      applied.map(({ content }) => content).filter((content) => content !== null),
    );
    await bases.remove(
      name,
      applied.filter(({ content }) => content === null).map(({ id }) => id),
    );
  }

  /** 届いた順では分からなかったものを、クラウドの今の中身にそろえる */
  private async recheckAll(): Promise<void> {
    for (const name of SYNC_TABLES) {
      const pending = this.pendingIds(name);
      const entries = [...this.recheck].filter(([key, item]) => {
        if (item.table !== name) return false;
        // これから送るものは、送るときに読む
        if (pending.has(item.id)) this.recheck.delete(key);
        return !pending.has(item.id);
      });
      if (entries.length === 0) continue;
      const cloud = await this.readCloud(
        name,
        entries.map(([, item]) => item.id),
      );
      await this.enqueue(name, async () => {
        if (this.stopped) return;
        const changes: RemoteChange[] = [];
        for (const [key, item] of entries) {
          // 読んでいる間にまた届いたものは、もう一度読む
          if (this.recheck.get(key) !== item) continue;
          this.recheck.delete(key);
          const content = cloud.get(item.id) ?? null;
          this.awaiting.set(key, content);
          changes.push({ id: item.id, content });
        }
        await this.applyAndKeep(name, changes, new Set());
      });
    }
  }
}
