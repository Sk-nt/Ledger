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

/** 読んだときの中身のままなら書く、1 件分 */
export interface GuardedWrite {
  /** 読んだときのクラウドの中身 */
  expected: SyncRecord;
  record: SyncRecord;
  /** record と一緒に置く控えのノート。前の控えを差し替えるなら、expected は前の控えの中身 */
  copy: { expected: SyncRecord | null; record: SyncRecord } | null;
}

/** クラウド側の保存先（Firestore。テストでは手元のメモリで置き換える） */
export interface RemoteStore {
  getAll: () => Promise<SyncSnapshot>;
  /** 決まった記録の今の中身をクラウドから読む（ないものは入らない）。つながらなければ失敗にする */
  read: (table: SyncTable, ids: readonly string[]) => Promise<Map<string, SyncRecord>>;
  /** まとめて書く（records は置く、removeIds は消す） */
  write: (table: SyncTable, records: SyncRecord[], removeIds: string[]) => Promise<void>;
  /**
   * クラウドが読んだときの中身のままのものだけを、1 回でまとめて書く。
   * 先にほかの端末が変えていて書かなかった記録の ID を返す
   */
  writeIfUnchanged: (table: SyncTable, writes: readonly GuardedWrite[]) => Promise<string[]>;
  subscribe: (
    table: SyncTable,
    listener: (event: RemoteTableEvent) => void,
    onError: (error: unknown) => void,
    /** クラウドの今の内容を受け取れているか（通信が切れると false、戻ると true）。変わらなくても呼ぶことがある */
    onFresh: (fresh: boolean) => void,
  ) => Unsubscribe;
}
