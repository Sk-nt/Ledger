import type { RemoteTableEvent } from './remote';
import type { SyncRecord } from './tables';

/** Firestore の QuerySnapshot のうち、ここで使う部分（テストで置き換えられるように、必要なものだけ） */
export interface TableSnapshot {
  metadata: { fromCache: boolean };
  docs: { data: () => unknown }[];
  docChanges: () => {
    type: 'added' | 'modified' | 'removed';
    doc: { id: string; data: () => unknown; metadata: { hasPendingWrites: boolean } };
  }[];
}

/**
 * Firestore の購読で届いたものを、端末に書く内容へ直す（伝えることがなければ null）。
 *
 * Firestore は、つながらないときや返事が遅いとき、クラウドを見ないまま手元の控え（fromCache）を先に届ける。
 * 控えは開くたびに空から始まるので、それを全件とみなすと「ほかの端末で全部消された」ことになり、
 * 端末のデータが消える（2026-12-25 に見つけた不具合）。クラウドで確かめた一覧が届くまで、何も伝えない
 */
export function createSnapshotReader(): (snapshot: TableSnapshot) => RemoteTableEvent | null {
  let confirmed = false;
  return (snapshot) => {
    if (!confirmed) {
      if (snapshot.metadata.fromCache) return null;
      confirmed = true;
      return {
        initial: true,
        upserts: snapshot.docs.map((d) => d.data() as SyncRecord),
        removedIds: [],
      };
    }
    // この端末が書いてまだ届いていないもの（hasPendingWrites）は、端末の方が新しいので受け取らない
    const changes = snapshot.docChanges().filter((c) => !c.doc.metadata.hasPendingWrites);
    // つながり具合が変わっただけのときは、中身の変わりがない
    if (changes.length === 0) return null;
    return {
      initial: false,
      upserts: changes.filter((c) => c.type !== 'removed').map((c) => c.doc.data() as SyncRecord),
      removedIds: changes.filter((c) => c.type === 'removed').map((c) => c.doc.id),
    };
  };
}
