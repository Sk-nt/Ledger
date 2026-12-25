import type { Repositories } from '../data/repositories';
import type { SnapshotReason } from '../domain/snapshots';

/**
 * 大きく入れ替わる操作の直前に、自動の控えを取る（2026-12-25）。
 * 取れなくても（空き容量が足りないなど）操作は続ける。どの操作にも、控えとは別の守りがあるため
 */
export async function takeSnapshotBefore(
  { snapshots }: Repositories,
  reason: SnapshotReason,
): Promise<void> {
  try {
    await snapshots.take(reason);
  } catch (error: unknown) {
    console.error('控えを取れませんでした', error);
  }
}

/** ブラウザに、空き容量が減ってもこのアプリのデータを消さないように頼む（頼めないブラウザでは何もしない） */
export async function askToKeepData(): Promise<void> {
  // 安全でない接続（http）では storage がないので、ないこともある形で読む
  const browser: Partial<Pick<Navigator, 'storage'>> = navigator;
  if (browser.storage && !(await browser.storage.persisted())) await browser.storage.persist();
}
