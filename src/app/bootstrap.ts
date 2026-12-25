import { createDexieRepositories, openKinariDB } from '../data/dexie';
import type { BackupData, Repositories } from '../data/repositories';
import { trashPurgeCutoff } from '../domain/trash';
import { restoreUnsaved } from '../features/notes/unsavedNotes';
import { whenIdle } from '../lib/idle';
import { askToKeepData } from '../state/snapshots';
import { showToast } from '../state/toastStore';
import { createSyncMiddleware } from '../sync/middleware';
import { isLinked, noteLocalChange, startSync } from '../sync/session';
import type { SyncSnapshot } from '../sync/tables';

export interface AppServices {
  repositories: Repositories;
}

async function purgeTrash(repositories: Repositories): Promise<void> {
  try {
    await repositories.tasks.purgeDeleted(trashPurgeCutoff(new Date()));
    await repositories.notes.purgeDeleted(trashPurgeCutoff(new Date()));
    await repositories.events.purgeDeleted(trashPurgeCutoff(new Date()));
  } catch (error: unknown) {
    console.error('ゴミ箱の整理に失敗しました', error);
  }
}

/** 開いたままで日が変わっても控えを取れるように、ときどき確かめる間隔 */
const SNAPSHOT_CHECK_MS = 30 * 60 * 1000;

/** 今日の控えがまだなければ取る。データができた人には、消されないようにブラウザへ頼む */
async function takeDailySnapshot({ snapshots }: Repositories): Promise<void> {
  try {
    if (await snapshots.takeDaily()) await askToKeepData();
  } catch (error: unknown) {
    console.error('今日の控えを取れませんでした', error);
  }
}

/** 初めての同期で残さなかった方を、控えに残す。残せなければ例外を投げ、置き換えずにつなぎ直す */
function keepReplaced(
  { snapshots }: Repositories,
  side: 'device' | 'cloud',
  data: SyncSnapshot,
): Promise<void> {
  return snapshots.keep(
    side === 'device' ? 'syncDevice' : 'syncCloud',
    data as unknown as Omit<BackupData, 'localNoteFiles'>,
  );
}

async function bootstrap(): Promise<AppServices> {
  const db = openKinariDB();
  // 同期するテーブルの変更を見張る（開く前に入れる）。つないでいない端末では何も送らない
  db.use(createSyncMiddleware(noteLocalChange));
  await db.open();
  const repositories = createDexieRepositories(db);

  // 閉じる直前に書いて、保存が間に合わなかったノートを戻す。ノートの画面は開いたときの本文から始まるので、
  // 画面を出す前に済ませる（控えがなければ何もしない）
  try {
    for (const name of await restoreUnsaved(repositories.notes, isLinked())) {
      showToast({ message: `保存が間に合わなかった分を、ノート「${name}」に残しました` });
    }
  } catch (error: unknown) {
    console.error('書きかけのノートを戻せませんでした', error);
  }

  // 30 日を過ぎたゴミ箱のタスク・ノートを完全に削除する。画面を出すのを待たせないよう、
  // 画面を出したあとの空いた時間に回す（2026-12-21）。失敗してもアプリは使えるので、記録だけ残す
  // その前に、今日の控えを取る（2026-12-25）
  whenIdle(() => {
    void takeDailySnapshot(repositories).then(() => purgeTrash(repositories));
  });
  window.setInterval(() => {
    void takeDailySnapshot(repositories);
  }, SNAPSHOT_CHECK_MS);

  // ほかの端末との同期（Firebase）。設定のないビルドでは何もしない。失敗してもアプリは使える
  void startSync(db, (side, data) => keepReplaced(repositories, side, data)).catch(
    (error: unknown) => {
      console.error('同期を始められませんでした', error);
    },
  );

  return { repositories };
}

let servicesPromise: Promise<AppServices> | null = null;

/** アプリ全体で 1 度だけ起動処理を行い、その結果を共有する */
export function getAppServices(): Promise<AppServices> {
  servicesPromise ??= bootstrap();
  return servicesPromise;
}
