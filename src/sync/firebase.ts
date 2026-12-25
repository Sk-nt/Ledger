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
  getDocsFromServer,
  initializeFirestore,
  onSnapshot,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type { RemoteStore } from './remote';
import { SYNC_TABLES, type SyncRecord, type SyncSnapshot } from './tables';
import type { FirebaseConfig } from './config';
import { splitBatches } from './batches';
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

    async write(name, records, removeIds) {
      const operations = [
        ...records.map((record) => ({ kind: 'set' as const, id: record.id, record })),
        ...removeIds.map((id) => ({ kind: 'delete' as const, id, record: null })),
      ];
      const groups = splitBatches(operations, (operation) =>
        operation.record === null ? 100 : JSON.stringify(operation.record).length,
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
