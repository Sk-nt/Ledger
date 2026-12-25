import type { SyncTable } from './tables';

/**
 * まだクラウドへ送っていない変更（テーブルと ID）。localStorage に残すので、送る前に閉じても次に開いたときに送る。
 * 同じ記録を何度変えても 1 件にまとめ、送るときにその時点の中身を読む。
 * 番号（seq）は、送っている間にまた変わったときに、送り終えた印で消してしまわないためのもの
 */
export interface OutboxItem {
  table: SyncTable;
  id: string;
  seq: number;
}

export interface Outbox {
  add: (table: SyncTable, id: string) => void;
  /** まとめて入れる（1 件ずつだと、そのたびに全部を読み書きして遅い） */
  addAll: (table: SyncTable, ids: Iterable<string>) => void;
  /** 送る前の変更の一覧 */
  pending: () => OutboxItem[];
  has: (table: SyncTable, id: string) => boolean;
  /** 送り終えたら消す（そのあとにまた変わっていたら残す） */
  done: (table: SyncTable, id: string, seq: number) => void;
  doneAll: (items: readonly OutboxItem[]) => void;
  clear: () => void;
}

type Entries = Record<string, number>;

const keyOf = (table: SyncTable, id: string) => `${table}/${id}`;

export function createOutbox(storage: Storage, storageKey: string): Outbox {
  function read(): Entries {
    try {
      const raw = storage.getItem(storageKey);
      const parsed: unknown = raw === null ? {} : JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? (parsed as Entries) : {};
    } catch {
      return {};
    }
  }
  function write(entries: Entries) {
    storage.setItem(storageKey, JSON.stringify(entries));
  }
  let counter = Date.now();

  function addAll(table: SyncTable, ids: Iterable<string>) {
    const entries = read();
    for (const id of ids) {
      counter += 1;
      entries[keyOf(table, id)] = counter;
    }
    write(entries);
  }
  function doneAll(items: readonly OutboxItem[]) {
    const entries = read();
    const sent = new Set(
      items
        .filter((item) => entries[keyOf(item.table, item.id)] === item.seq)
        .map((item) => keyOf(item.table, item.id)),
    );
    if (sent.size === 0) return;
    write(Object.fromEntries(Object.entries(entries).filter(([key]) => !sent.has(key))));
  }

  return {
    add(table, id) {
      addAll(table, [id]);
    },
    addAll,
    pending() {
      return Object.entries(read()).map(([key, seq]) => {
        const slash = key.indexOf('/');
        return { table: key.slice(0, slash) as SyncTable, id: key.slice(slash + 1), seq };
      });
    },
    has(table, id) {
      return keyOf(table, id) in read();
    },
    done(table, id, seq) {
      doneAll([{ table, id, seq }]);
    },
    doneAll,
    clear() {
      storage.removeItem(storageKey);
    },
  };
}
