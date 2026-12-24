/**
 * 2 回目を見張る長さ。ダブルクリックかどうかは下のとおり OS の判定に任せるので、これは見張りをやめる目安
 * （Windows の設定で選べるいちばん長い間隔は 0.9 秒）
 */
const WATCH_MS = 1000;
/** 指・ペンで続けて押したとみなす間隔（続けて何回目かが、押した時点では分からないため） */
const DOUBLE_TAP_MS = 500;
/** これより離れた所を押したら、2 回目かどうかを調べない（px） */
const NEAR_PX = 8;

let stopWaiting: (() => void) | null = null;

/** 押した回数（キーボードは 0）と場所 */
export interface ClickPoint {
  detail: number;
  clientX: number;
  clientY: number;
}

/** いま押しているものの click を、どこにも伝えない */
function swallowClick(): void {
  const stop = () => {
    window.removeEventListener('click', swallow, true);
    window.removeEventListener('pointerdown', stop, true);
  };
  const swallow = (event: MouseEvent) => {
    stop();
    // キーボードで押したもの（回数が 0）は、2 回目のクリックではない
    if (event.detail === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener('click', swallow, true);
  // click が来ないまま次を押したら、そちらは止めない
  window.addEventListener('pointerdown', stop, true);
}

/**
 * マウスの 2 回目かどうかを、OS の判定で決める（2026-12-24 の依頼）。
 * ブラウザは、続けて何回目かを OS の設定（Windows なら「マウスのプロパティ」のダブルクリックの速度と、
 * 許される位置のずれ）で数え、mousedown の detail に入れる。設定の値そのものは読めない。
 * 小窓を閉じる部品は、その直前の pointerdown で動くので、pointerdown を預かって mousedown を待つ。
 * 2 回目でなければ、預かったものを流し直して、ふつうに押したのと同じにする
 */
function decideByMouse(held: PointerEvent, edit: () => void): void {
  held.stopImmediatePropagation();
  const decide = (press: MouseEvent) => {
    if (press.detail >= 2) {
      press.preventDefault();
      press.stopImmediatePropagation();
      swallowClick();
      edit();
      return;
    }
    const canceled = held.target?.dispatchEvent(new PointerEvent('pointerdown', held)) === false;
    // pointerdown を取り消すと、ブラウザは mousedown を送らない。それと同じにする
    if (canceled) {
      press.preventDefault();
      press.stopImmediatePropagation();
    }
  };
  window.addEventListener('mousedown', decide, { capture: true, once: true });
}

/**
 * 1 回目のあと、同じ場所をすぐ続けて押したら編集に切り替える。
 * 2 回目は、開いた小窓の背景（押すと閉じる）や、小窓の中のリンクに当たる。
 * そこへ届く前に受け取り、2 回目がほかの操作にならないようにする
 */
function waitForSecondClick(first: ClickPoint, edit: () => void): void {
  const startedAt = performance.now();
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
    if (event.pointerType === 'mouse') {
      decideByMouse(event, edit);
      return;
    }
    if (performance.now() - startedAt > DOUBLE_TAP_MS) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowClick();
    edit();
  };
  const timer = window.setTimeout(stop, WATCH_MS);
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
