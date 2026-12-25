import type { Auth } from 'firebase/auth';
import { createStore } from 'zustand/vanilla';
import type { KinariDB } from '../data/dexie/db';
import { reportNoteConflict } from '../state/syncConflicts';
import { openBaseStore, type BaseStore } from './baseStore';
import { readFirebaseConfig, type FirebaseConfig } from './config';
import { startConnecting, type Connector } from './connector';
import type { InitialChoice, SyncEngine, SyncEngineOptions, SyncPhase } from './engine';
import type { LocalChange } from './middleware';
import { createOutbox } from './outbox';
import { OFFLINE_TEXT, describeProblem, logText } from './problems';
import type { SyncUser } from './firebase';

/** この端末がどのアカウントのクラウドとつながっているか（つないだあとの変更だけを送る） */
const LINKED_KEY = 'ledger:sync-linked';
const OUTBOX_KEY = 'ledger:sync-outbox';
/** 最初の画面で「ログインせずに使う」を選んだ（もうその画面を出さない） */
const WELCOME_SKIPPED_KEY = 'ledger:sync-welcome-skipped';

export type SyncStatus = 'unavailable' | 'loading' | 'signedOut' | SyncPhase;

export interface SyncState {
  status: SyncStatus;
  user: SyncUser | null;
  /** 最後に起きた問題（画面に出す文） */
  problem: string | null;
  /** 端末とクラウドの両方にデータがあり、どちらを残すかを聞いている */
  asking: boolean;
  /**
   * 最初の「ログインする／ログインせずに使う」の画面を出している。
   * 起動したときに、ログインしておらず、この端末でログインしたことも、ログインせずに使うと選んだこともないときだけ
   */
  welcome: boolean;
}

export const syncStore = createStore<SyncState>()(() => ({
  status: 'loading',
  user: null,
  problem: null,
  asking: false,
  welcome: false,
}));

const outbox = createOutbox(localStorage, OUTBOX_KEY);
/** 最後にクラウドとそろっていた中身の控え。アカウントごとに分け、つなぎ直しても同じものを使う */
let bases: { name: string; store: BaseStore } | null = null;
let engine: SyncEngine | null = null;
let connector: Connector | null = null;
/** 初めてつないでいる途中。この間に書いたものも、つなぎ終わったら送る */
let linking = false;
/** つなぐのに失敗して、やり直しているところ */
let retrying = false;
let answer: ((choice: InitialChoice) => void) | null = null;
let auth: Auth | null = null;

function setPhase(phase: SyncPhase, error?: unknown) {
  // つなぎ直している間は、つながるまで前の問題を出したままにする（やり直すたびに知らせが消えたり出たりしないように）
  const { status, problem: shown, welcome } = syncStore.getState();
  if (phase === 'connecting' && retrying && !welcome) return;
  const problem =
    phase === 'offline' ? OFFLINE_TEXT : phase === 'error' ? describeProblem(error) : null;
  if (phase === status && problem === shown) return;
  syncStore.setState({ status: phase, problem });
  if (error !== undefined) console.error('同期の問題', logText(error));
}

/** この端末を、ほかの端末と同期するようにつないであるか（つながっている最中かどうかは問わない） */
export function isLinked(): boolean {
  return localStorage.getItem(LINKED_KEY) !== null;
}

/** 端末で記録が変わったとき（ミドルウェアから）。つないでいる端末なら、送る予定に入れる */
export function noteLocalChange(change: LocalChange): void {
  if (engine) engine.noteLocalChange(change.table, change.ids);
  else if (linking || isLinked()) {
    // 起動直後でまだログインの確認が終わっていないときや、初めてつないでいる途中でも、変更は控えておく
    for (const id of change.ids) outbox.add(change.table, id);
  }
}

/** 両方にデータがあったときの答え（画面のボタンから） */
export function answerInitialChoice(choice: InitialChoice): void {
  syncStore.setState({ asking: false });
  answer?.(choice);
  answer = null;
}

/** つないでいるもの・つなごうとしているものをやめる */
function disconnect(): void {
  connector?.stop();
  connector = null;
  engine?.stop();
  engine = null;
  linking = false;
  retrying = false;
  answer = null;
  syncStore.setState({ asking: false });
}

const baseName = (db: KinariDB, uid: string) => `${db.name}-sync-base-${uid}`;

function basesOf(db: KinariDB, uid: string): BaseStore {
  const name = baseName(db, uid);
  if (bases?.name !== name) bases = { name, store: openBaseStore(name) };
  return bases.store;
}

async function connect(
  db: KinariDB,
  config: FirebaseConfig,
  user: SyncUser,
  isCurrent: () => boolean,
  keepReplaced: SyncEngineOptions['keepReplaced'],
): Promise<void> {
  const firebase = await import('./firebase');
  const { SyncEngine } = await import('./engine');
  if (!isCurrent()) return;
  const remote = firebase.createFirestoreRemote(firebase.getFirebase(config).firestore, user.uid);
  const next = new SyncEngine({
    db,
    remote,
    outbox,
    bases: basesOf(db, user.uid),
    onPhase: setPhase,
    keepReplaced,
    onNoteConflict: reportNoteConflict,
    chooseInitial: () =>
      new Promise<InitialChoice>((resolve) => {
        answer = resolve;
        syncStore.setState({ asking: true });
      }),
  });
  const linkedUid = localStorage.getItem(LINKED_KEY);
  if (linkedUid !== user.uid) {
    // 別の人とつないでいたときの控えは送らない。それ以外は、ほかのタブが控えたものかもしれないので消さない
    if (linkedUid !== null) {
      outbox.clear();
      void openBaseStore(baseName(db, linkedUid)).clear();
    }
    linking = true;
    // 同時に開いているほかのタブが、先につなぎ終えていることがある。そのときは、もう聞かずに続きへ進む
    // （2 つ目のタブで「クラウド」を選ぶと、まだ上げていない分が消えてしまう）
    const linkedByOther = () => localStorage.getItem(LINKED_KEY) === user.uid;
    let linked: boolean;
    try {
      linked = await next.link(() => isCurrent() && !linkedByOther());
    } finally {
      if (isCurrent()) linking = false;
    }
    if (!isCurrent()) return;
    if (!linked && !linkedByOther()) {
      await signOutOfSync();
      return;
    }
    localStorage.setItem(LINKED_KEY, user.uid);
  }
  engine = next;
  retrying = false;
  next.start();
  // つながったら、最初の画面は閉じる（どちらを残すかを聞いている間は、その画面で聞く）
  syncStore.setState({ welcome: false });
}

/** 最初の画面で「ログインせずに使う」を選んだ。次からは出さない（あとで設定の「アカウント」からログインできる） */
export function skipSyncWelcome(): void {
  localStorage.setItem(WELCOME_SKIPPED_KEY, '1');
  syncStore.setState({ welcome: false, problem: null });
  // ログインはできていて、つなぐのに失敗して待っているところなら、あとから裏でつながらないようにやめる
  if (syncStore.getState().user !== null) void signOutOfSync();
}

/** 起動時に 1 度呼ぶ。設定がなければ何もしない（同期の機能を出さない） */
export async function startSync(
  db: KinariDB,
  keepReplaced: SyncEngineOptions['keepReplaced'],
): Promise<void> {
  const config = readFirebaseConfig();
  if (!config) {
    syncStore.setState({ status: 'unavailable' });
    return;
  }
  const firebase = await import('./firebase');
  auth = firebase.getFirebase(config).auth;
  let first = true;
  firebase.watchUser(auth, (user) => {
    disconnect();
    syncStore.setState({ user, status: user ? 'connecting' : 'signedOut', problem: null });
    // ログインの記録が残っていれば（前にログインした端末なら）、最初の画面は出さない
    if (first) {
      first = false;
      syncStore.setState({
        welcome:
          user === null &&
          localStorage.getItem(LINKED_KEY) === null &&
          localStorage.getItem(WELCOME_SKIPPED_KEY) === null,
      });
    }
    if (user) {
      connector = startConnecting(
        (isCurrent) => connect(db, config, user, isCurrent, keepReplaced),
        (error) => {
          retrying = true;
          setPhase(navigator.onLine ? 'error' : 'offline', error);
        },
      );
    }
  });
  window.addEventListener('online', () => {
    if (connector?.retryNow() !== true) void engine?.flushNow();
  });
}

export async function signInToSync(): Promise<void> {
  if (!auth) return;
  // ログインはできていて、つなぐのに失敗しているところなら、つなぎ直すだけでよい
  if (connector && syncStore.getState().user !== null) {
    connector.retryNow();
    return;
  }
  const firebase = await import('./firebase');
  try {
    await firebase.signInWithGoogle(auth);
  } catch (error: unknown) {
    syncStore.setState({
      problem: navigator.onLine
        ? describeProblem(error)
        : 'オフラインです。つながってから、もう一度お試しください。',
    });
  }
}

/** ログアウトする。端末のデータは残し、次にログインしたときにまたどちらを残すかを決める */
export async function signOutOfSync(): Promise<void> {
  disconnect();
  localStorage.removeItem(LINKED_KEY);
  outbox.clear();
  // 比べる元は、次につないだときにクラウドの中身で作り直す
  void bases?.store.clear();
  bases = null;
  if (!auth) return;
  const firebase = await import('./firebase');
  await firebase.signOutUser(auth);
}
