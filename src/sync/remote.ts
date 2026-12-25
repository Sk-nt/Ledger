import type { SyncRecord, SyncSnapshot, SyncTable } from './tables';

export type Unsubscribe = () => void;

/** クラウドから届いたテーブルの状態（最初は全件、あとは変わった分だけ） */
export interface RemoteTableEvent {
  /**
   * 最初の 1 回は true。このとき upserts は、クラウドで確かめたそのテーブルの全件
   * （ここにない記録は端末から消すので、確かめる前の控えを渡してはいけない）
   */
  initial: boolean;
  upserts: SyncRecord[];
  removedIds: string[];
}

/** クラウド側の保存先（Firestore。テストでは手元のメモリで置き換える） */
export interface RemoteStore {
  getAll: () => Promise<SyncSnapshot>;
  /** まとめて書く（records は置く、removeIds は消す） */
  write: (table: SyncTable, records: SyncRecord[], removeIds: string[]) => Promise<void>;
  subscribe: (
    table: SyncTable,
    listener: (event: RemoteTableEvent) => void,
    onError: (error: unknown) => void,
    /** クラウドの今の内容を受け取れているか（通信が切れると false、戻ると true）。変わらなくても呼ぶことがある */
    onFresh: (fresh: boolean) => void,
  ) => Unsubscribe;
}
