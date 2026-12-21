/** 1 回押したとき、2 回目（ダブルクリック）を待つ時間 */
const SINGLE_CLICK_DELAY_MS = 250;
/** 同じものを続けて押したとき、ダブルクリックとみなす間隔（click の detail が使えないとき） */
const DOUBLE_CLICK_MS = 500;

let pending: number | undefined;
let lastClick: { key: string; at: number } | null = null;

/**
 * タスク・予定を押したときの開き方（2026-12-21 の依頼。ボード・カレンダー・タイムラインで共通）：
 * 1 回押すと見るだけの表示、ダブルクリックで編集。キーボード（detail が 0）ではすぐ見るだけの表示を開く。
 * 1 回目ですぐ開くと、2 回目が小窓の外（背景）に当たって閉じてしまうので、少し待ってから開く
 */
export function openByClick(clicks: number, view: () => void, edit: () => void): void {
  window.clearTimeout(pending);
  if (clicks >= 2) {
    edit();
    return;
  }
  if (clicks === 0) {
    view();
    return;
  }
  pending = window.setTimeout(view, SINGLE_CLICK_DELAY_MS);
}

/**
 * 何回続けて押したか（1 か 2）。ポインターを自分で扱っていて click の detail が使えない所
 * （週・日の表示の予定のドラッグ）で、押した間隔から決める
 */
export function countClicks(key: string): number {
  const now = Date.now();
  if (lastClick !== null && lastClick.key === key && now - lastClick.at < DOUBLE_CLICK_MS) {
    lastClick = null;
    return 2;
  }
  lastClick = { key, at: now };
  return 1;
}
