import Dexie, { type EntityTable } from 'dexie';
import { sameRecord } from './merge';
import { logText } from './problems';
import type { SyncRecord, SyncSnapshot, SyncTable } from './tables';

/** 送っている（送ったかもしれない）中身 */
export interface SentRecord {
  record: SyncRecord;
  /** それを作ったときの端末の中身。食い違いを混ぜて送ったときは record と違う */
  from: SyncRecord;
}

export interface BaseEntry {
  /** 最後にクラウドとそろっていた中身（分からなければ null） */
  base: SyncRecord | null;
  /** そろったと確かめる前のもの（古い順）。途中で閉じても、クラウドにあるのが自分の送ったものだと分かる */
  sending: SentRecord[];
}

/**
 * 2 台で同じ記録を直したことに気づくための、記録ごとの控え。
 * 読み書きに失敗しても例外は投げない。控えのない記録は、比べずに端末の中身を送る
 */
export interface BaseStore {
  /** 控えのあるものだけが入る */
  get: (table: SyncTable, ids: readonly string[]) => Promise<Map<string, BaseEntry>>;
  /**
   * クラウドとそろった。seen は、比べたときに見た base（記録の ID ごと）。ほかのタブが先に base を
   * 進めていたら、どちらが新しいか分からないので base は変えず、送ったものの側に加える
   */
  settle: (
    table: SyncTable,
    records: readonly SyncRecord[],
    seen?: ReadonlyMap<string, SyncRecord | null>,
  ) => Promise<void>;
  /** これから送る */
  addSending: (table: SyncTable, sent: readonly SentRecord[]) => Promise<void>;
  /** 記録が消えた */
  remove: (table: SyncTable, ids: readonly string[]) => Promise<void>;
  /** つないだ最初に、クラウドの全件で作り直す */
  replaceAll: (cloud: SyncSnapshot) => Promise<void>;
  /** ログアウト・別のアカウント */
  clear: () => Promise<void>;
}

export interface BaseRow extends BaseEntry {
  key: string;
}

/** 控えの置き場所 */
export interface BaseRows {
  get: (keys: readonly string[]) => Promise<(BaseRow | undefined)[]>;
  /** 今の行を読み、変える分を書く（ほかのタブと混ざらないよう、1 回の処理で） */
  update: (
    keys: readonly string[],
    change: (rows: readonly (BaseRow | undefined)[]) => BaseRow[],
  ) => Promise<void>;
  remove: (keys: readonly string[]) => Promise<void>;
  /** すべて入れ替える */
  replace: (rows: readonly BaseRow[]) => Promise<void>;
}

/** 返事が分からないまま送り直しても、控えが増え続けないようにする */
const MAX_SENDING = 5;

/** 写真・PDF は大きく、中身も変わらないので比べない */
const isCompared = (table: SyncTable) => table !== 'noteFiles';

const keyOf = (table: SyncTable, id: string) => `${table}/${id}`;

/** base がクラウドにあるなら、それより前に送ったものは、もうクラウドに現れない */
function sentAfter(sending: readonly SentRecord[], base: SyncRecord): SentRecord[] {
  const at = sending.findLastIndex(({ record }) => sameRecord(record, base));
  return at < 0 ? [] : sending.slice(at + 1);
}

/** 送ったものに加える。同じものは増やさず、いちばん新しい所に置く */
function withSent(sending: readonly SentRecord[], item: SentRecord): SentRecord[] {
  const before = sending.filter(
    (old) => !sameRecord(old.record, item.record) || !sameRecord(old.from, item.from),
  );
  return [...before, item].slice(-MAX_SENDING);
}

export function createBaseStore(rows: BaseRows): BaseStore {
  /** 古い控えを消すこともできなくなった。まちがった比べ方をしないよう、控えはないものとする */
  let broken = false;

  function report(error: unknown): void {
    console.error('同期の比べる元を残せませんでした', logText(error));
  }

  /** 今の中身を書けなければ、古い控えを残さず消す（古いままだと、食い違いを見誤る） */
  async function writeOrForget(keys: readonly string[], write: () => Promise<void>): Promise<void> {
    if (broken || keys.length === 0) return;
    try {
      await write();
    } catch (error: unknown) {
      report(error);
      try {
        await rows.remove(keys);
      } catch {
        broken = true;
      }
    }
  }

  async function replace(next: readonly BaseRow[]): Promise<void> {
    try {
      await rows.replace(next);
      broken = false;
    } catch (error: unknown) {
      report(error);
      try {
        await rows.replace([]);
        broken = false;
      } catch {
        broken = true;
      }
    }
  }

  return {
    async get(table, ids) {
      const found = new Map<string, BaseEntry>();
      if (broken || ids.length === 0 || !isCompared(table)) return found;
      try {
        const entries = await rows.get(ids.map((id) => keyOf(table, id)));
        for (const [index, id] of ids.entries()) {
          const entry = entries[index];
          if (entry) found.set(id, { base: entry.base, sending: entry.sending });
        }
      } catch (error: unknown) {
        report(error);
        return new Map<string, BaseEntry>();
      }
      return found;
    },

    async settle(table, records, seen) {
      if (!isCompared(table)) return;
      const next = new Map(records.map((record) => [keyOf(table, record.id), record]));
      const keys = [...next.keys()];
      await writeOrForget(keys, () =>
        rows.update(keys, (current) => {
          const changed: BaseRow[] = [];
          for (const [index, [key, base]] of [...next].entries()) {
            const row = current[index];
            const known = seen?.has(base.id) ? (seen.get(base.id) ?? undefined) : row?.base;
            if (row && !sameRecord(row.base ?? undefined, known ?? undefined)) {
              changed.push({
                ...row,
                sending: withSent(row.sending, { record: base, from: base }),
              });
              continue;
            }
            const sending = sentAfter(row?.sending ?? [], base);
            // 開くたびに全件が届くので、変わらないものは書かない
            if (row?.base && row.sending.length === sending.length && sameRecord(row.base, base)) {
              continue;
            }
            changed.push({ key, base, sending });
          }
          return changed;
        }),
      );
    },

    async addSending(table, sent) {
      if (broken || sent.length === 0 || !isCompared(table)) return;
      const keys = sent.map(({ record }) => keyOf(table, record.id));
      try {
        await rows.update(keys, (current) =>
          sent.map((item, index) => {
            const row = current[index];
            return {
              key: keyOf(table, item.record.id),
              base: row?.base ?? null,
              sending: withSent(row?.sending ?? [], item),
            };
          }),
        );
      } catch (error: unknown) {
        // ここで base まで消すと、途中で閉じたときに、混ぜる前の中身でクラウドを巻き戻してしまう
        report(error);
      }
    },

    async remove(table, ids) {
      if (!isCompared(table)) return;
      const keys = ids.map((id) => keyOf(table, id));
      await writeOrForget(keys, () => rows.remove(keys));
    },

    replaceAll(cloud) {
      const next: BaseRow[] = [];
      for (const [name, records] of Object.entries(cloud) as [SyncTable, SyncRecord[]][]) {
        if (!isCompared(name)) continue;
        for (const base of records) next.push({ key: keyOf(name, base.id), base, sending: [] });
      }
      return replace(next);
    },

    clear() {
      return replace([]);
    },
  };
}

type BaseDB = Dexie & { rows: EntityTable<BaseRow, 'key'> };

/**
 * 端末に残す控え。ふだんのデータとは別のデータベースにして、同期の見張り（middleware）や
 * バックアップには触れさせない。名前はアカウントごとに分ける。開くのは、最初に使うとき
 */
export function openBaseStore(name: string): BaseStore {
  const db = new Dexie(name) as BaseDB;
  db.version(1).stores({ rows: 'key' });
  return createBaseStore({
    get: (keys) => db.rows.bulkGet([...keys]),
    update: (keys, change) =>
      db.transaction('rw', db.rows, async () => {
        const changed = change(await db.rows.bulkGet([...keys]));
        if (changed.length > 0) await db.rows.bulkPut(changed);
      }),
    remove: (keys) => db.rows.bulkDelete([...keys]),
    replace: (next) =>
      db.transaction('rw', db.rows, async () => {
        await db.rows.clear();
        if (next.length > 0) await db.rows.bulkPut([...next]);
      }),
  });
}

/** メモリの中だけの控え（テスト用） */
export function createMemoryBaseStore(): BaseStore {
  const map = new Map<string, BaseRow>();
  const find = (keys: readonly string[]) => keys.map((key) => structuredClone(map.get(key)));
  const put = (rows: readonly BaseRow[]) => {
    for (const row of rows) map.set(row.key, structuredClone(row));
  };
  return createBaseStore({
    get: (keys) => Promise.resolve(find(keys)),
    update: (keys, change) => {
      put(change(find(keys)));
      return Promise.resolve();
    },
    remove: (keys) => {
      for (const key of keys) map.delete(key);
      return Promise.resolve();
    },
    replace: (rows) => {
      map.clear();
      put(rows);
      return Promise.resolve();
    },
  });
}
