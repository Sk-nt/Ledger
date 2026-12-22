import { createDexieRepositories, openKinariDB } from '../data/dexie';
import type { Repositories } from '../data/repositories';
import { trashPurgeCutoff } from '../domain/trash';
import { createSyncMiddleware } from '../sync/middleware';
import { noteLocalChange, startSync } from '../sync/session';

export interface AppServices {
  repositories: Repositories;
}

async function purgeTrash(repositories: Repositories): Promise<void> {
  try {
    await repositories.tasks.purgeDeleted(trashPurgeCutoff(new Date()));
    await repositories.notes.purgeDeleted(trashPurgeCutoff(new Date()));
  } catch (error: unknown) {
    console.error('ゴミ箱の整理に失敗しました', error);
  }
}

/** 画面を出したあとの空いた時間に動かす（requestIdleCallback がなければ少し待ってから） */
function afterFirstPaint(run: () => void): void {
  // Safari など requestIdleCallback のないブラウザもあるので、ないこともある形で読む
  const idle: Partial<Pick<Window, 'requestIdleCallback'>> = window;
  if (idle.requestIdleCallback) {
    idle.requestIdleCallback(run, { timeout: 5000 });
  } else {
    window.setTimeout(run, 1500);
  }
}

async function bootstrap(): Promise<AppServices> {
  const db = openKinariDB();
  // 同期するテーブルの変更を見張る（開く前に入れる）。つないでいない端末では何も送らない
  db.use(createSyncMiddleware(noteLocalChange));
  await db.open();
  const repositories = createDexieRepositories(db);

  // 30 日を過ぎたゴミ箱のタスク・ノートを完全に削除する。画面を出すのを待たせないよう、
  // 画面を出したあとの空いた時間に回す（2026-12-21）。失敗してもアプリは使えるので、記録だけ残す
  afterFirstPaint(() => {
    void purgeTrash(repositories);
  });

  // ほかの端末との同期（Firebase）。設定のないビルドでは何もしない。失敗してもアプリは使える
  void startSync(db).catch((error: unknown) => {
    console.error('同期を始められませんでした', error);
  });

  return { repositories };
}

let servicesPromise: Promise<AppServices> | null = null;

/** アプリ全体で 1 度だけ起動処理を行い、その結果を共有する */
export function getAppServices(): Promise<AppServices> {
  servicesPromise ??= bootstrap();
  return servicesPromise;
}
