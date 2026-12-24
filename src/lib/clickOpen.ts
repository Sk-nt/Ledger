/** 同じものを続けて押したとき、ダブルクリックとみなす間隔 */
const DOUBLE_CLICK_MS = 500;
/** 続けて押したとみなす、押した場所のずれ（px） */
const NEAR_PX = 8;

let stopWaiting: (() => void) | null = null;

/** 押した回数（キーボードは 0）と場所 */
export interface ClickPoint {
  detail: number;
  clientX: number;
  clientY: number;
}

/** 次の click を 1 回だけ、どこにも伝えない */
function swallowNextClick(): void {
  const stop = () => {
    window.clearTimeout(timer);
    window.removeEventListener('click', swallow, true);
  };
  const swallow = (event: MouseEvent) => {
    stop();
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const timer = window.setTimeout(stop, DOUBLE_CLICK_MS);
  window.addEventListener('click', swallow, true);
}

/**
 * 1 回目のあと、同じ場所をすぐ続けて押したら編集に切り替える。
 * 2 回目は、開いた小窓の背景（押すと閉じる）や、小窓の中のリンクに当たる。
 * そこへ届く前に受け取り、2 回目がほかの操作にならないようにする
 */
function waitForSecondClick(first: ClickPoint, edit: () => void): void {
  const stop = () => {
    window.clearTimeout(timer);
    window.removeEventListener('pointerdown', handlePointerDown, true);
    window.removeEventListener('keydown', stop, true);
    stopWaiting = null;
  };
  const handlePointerDown = (event: PointerEvent) => {
    stop();
    const distance = Math.hypot(event.clientX - first.clientX, event.clientY - first.clientY);
    if (event.button !== 0 || distance > NEAR_PX) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowNextClick();
    edit();
  };
  const timer = window.setTimeout(stop, DOUBLE_CLICK_MS);
  window.addEventListener('pointerdown', handlePointerDown, true);
  // Esc で閉じたあとなどに押したものは、2 回目とみなさない
  window.addEventListener('keydown', stop, true);
  stopWaiting = stop;
}

/**
 * タスク・予定を押したときの開き方（2026-12-21 の依頼。ボード・カレンダー・タイムラインで共通）：
 * 1 回押すと見るだけの表示、ダブルクリックで編集。
 * 前は 2 回目を 0.25 秒待ってから開いていたが、遅く感じるので、すぐ見るだけの表示を開き、
 * 2 回目が来たら同じ小窓を編集に切り替える（2026-12-24 の依頼）
 */
export function openByClick(click: ClickPoint, view: () => void, edit: () => void): void {
  stopWaiting?.();
  if (click.detail >= 2) {
    edit();
    return;
  }
  view();
  if (click.detail === 1) waitForSecondClick(click, edit);
}
