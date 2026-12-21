import type { TaskOpenMode } from '../../state/taskPanel';

/** 1 回押したとき、2 回目（ダブルクリック）を待つ時間 */
const SINGLE_CLICK_DELAY_MS = 250;

let pending: number | undefined;

/**
 * タスクを押したときの開き方（2026-12-21 の依頼。ボード・カレンダー・タイムラインで共通）：
 * 1 回押すと見るだけの表示、ダブルクリックで編集。キーボード（Enter）ではすぐ見るだけの表示を開く。
 * 1 回目ですぐ開くと、2 回目が小窓の外（背景）に当たって閉じてしまうので、少し待ってから開く
 */
export function openTaskOnClick(
  event: { detail: number },
  id: string,
  open: (id: string, mode?: TaskOpenMode) => void,
): void {
  window.clearTimeout(pending);
  if (event.detail >= 2) {
    open(id, 'edit');
    return;
  }
  if (event.detail === 0) {
    open(id);
    return;
  }
  pending = window.setTimeout(() => {
    open(id);
  }, SINGLE_CLICK_DELAY_MS);
}
