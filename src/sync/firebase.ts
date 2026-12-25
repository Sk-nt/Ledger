import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  doc,
  documentId,
  getDocsFromServer,
  initializeFirestore,
  onSnapshot,
  query,
  runTransaction,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type { RemoteStore } from './remote';
import { SYNC_TABLES, type SyncRecord, type SyncSnapshot } from './tables';
import type { FirebaseConfig } from './config';
import { bytesOf, splitBatches } from './batches';
import { sameRecord } from './merge';
import { isContention } from './problems';
import { createSnapshotReader } from './snapshots';

export interface SyncUser {
  uid: string;
  email: string | null;
}

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
}

let services: FirebaseServices | null = null;

export function getFirebase(config: FirebaseConfig): FirebaseServices {
  if (services) return services;
  const app = initializeApp(config);
  services = {
    app,
    auth: getAuth(app),
    // 記録に undefined の項目があっても書けるようにする
    firestore: initializeFirestore(app, { ignoreUndefinedProperties: true }),
  };
  return services;
}

export function watchUser(auth: Auth, listener: (user: SyncUser | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    listener(user ? { uid: user.uid, email: user.email } : null);
  });
}

export async function signInWithGoogle(auth: Auth): Promise<void> {
  await signInWithPopup(auth, new GoogleAuthProvider());
}

export async function signOutUser(auth: Auth): Promise<void> {
  await signOut(auth);
}

/** 1 回の問い合わせで選べる ID の数（Firestore の上限） */
const READ_SIZE = 30;

/** 利用者ごとの保存先：users/{uid}/{テーブル}/{ID}。ほかの人のデータは、セキュリティルールで読み書きできない */
export function createFirestoreRemote(firestore: Firestore, uid: string): RemoteStore {
  const tableRef = (name: string) => collection(firestore, 'users', uid, name);

  return {
    async getAll() {
      const entries = await Promise.all(
        SYNC_TABLES.map(async (name) => {
          // つながらないときは空の控えで済ませず、失敗にする（クラウドが空だと思い込まないように）
          const snapshot = await getDocsFromServer(tableRef(name));
          return [name, snapshot.docs.map((d) => d.data() as SyncRecord)] as const;
        }),
      );
      return Object.fromEntries(entries) as SyncSnapshot;
    },

    async read(name, ids) {
      const groups: string[][] = [];
      for (let start = 0; start < ids.length; start += READ_SIZE) {
        groups.push(ids.slice(start, start + READ_SIZE));
      }
      const found = await Promise.all(
        groups.map((group) =>
          getDocsFromServer(query(tableRef(name), where(documentId(), 'in', group))),
        ),
      );
      return new Map(
        found.flatMap(({ docs }) => docs.map((d) => [d.id, d.data() as SyncRecord] as const)),
      );
    },

    async write(name, records, removeIds) {
      const operations = [
        ...records.map((record) => ({ kind: 'set' as const, id: record.id, record })),
        ...removeIds.map((id) => ({ kind: 'delete' as const, id, record: null })),
      ];
      const groups = splitBatches(operations, (operation) =>
        operation.record === null ? 100 : bytesOf(operation.record),
      );
      for (const group of groups) {
        const batch = writeBatch(firestore);
        for (const operation of group) {
          const ref = doc(tableRef(name), operation.id);
          if (operation.kind === 'set') batch.set(ref, operation.record);
          else batch.delete(ref);
        }
        await batch.commit();
      }
    },

    async writeIfUnchanged(name, writes) {
      try {
        // 読んでから書き終えるまでにほかの端末が書くと、Firestore が中の処理を初めからやり直す
        return await runTransaction(firestore, async (transaction) => {
          const isCurrent = async (expected: SyncRecord) => {
            const snapshot = await transaction.get(doc(tableRef(name), expected.id));
            return sameRecord(expected, snapshot.data() as SyncRecord | undefined);
          };
          const checked = await Promise.all(
            writes.map(async (write) => {
              const copy = write.copy?.expected ?? null;
              const current = await Promise.all([
                isCurrent(write.expected),
                copy === null ? true : isCurrent(copy),
              ]);
              return { write, unchanged: current.every(Boolean) };
            }),
          );
          const changed: string[] = [];
          for (const { write, unchanged } of checked) {
            if (!unchanged) {
              changed.push(write.expected.id);
              continue;
            }
            for (const record of [write.record, write.copy?.record]) {
              if (record) transaction.set(doc(tableRef(name), record.id), record);
            }
          }
          return changed;
        });
      } catch (error: unknown) {
        // 取り合いが続いて書けなかった。読み直すところから、やり直してもらう
        if (isContention(error)) return writes.map(({ expected }) => expected.id);
        throw error;
      }
    },

    subscribe(name, listener, onError, onFresh) {
      const read = createSnapshotReader();
      return onSnapshot(
        tableRef(name),
        // 中身が控えと同じでも、クラウドで確かめ終わったことを知らせてもらう
        { includeMetadataChanges: true },
        (snapshot) => {
          const event = read(snapshot);
          if (event) listener(event);
          onFresh(!snapshot.metadata.fromCache);
        },
        onError,
      );
    },
  };
}
