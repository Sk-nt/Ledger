/**
 * ダブルクリックとみなす間隔（ミリ秒）の、はじめの値。利用者のパソコンの Windows の設定（2026-12-24 に確かめた）。
 * ブラウザは設定の値を教えてくれないので、違っていたら learnInterval で実際の設定に近づける
 */
const INITIAL_INTERVAL_MS = 270;
/** Windows の「ダブルクリックの速度」で選べる範囲 */
const MIN_INTERVAL_MS = 200;
const MAX_INTERVAL_MS = 900;
/** 2 回目が画面に届くまでの遅れのぶん、少し長めに待つ */
const MARGIN_MS = 15;
/** 指・ペンで続けて押したとみなす、場所のずれ（px） */
const NEAR_TAP_PX = 24;
/** この端末での値なので localStorage に覚える（同期しない） */
const STORAGE_KEY = 'ledger:double-click-ms';

/** 最後に押したもの。count は続けて何回目か（マウスは OS の設定に従ってブラウザが数えたもの） */
interface Press {
  at: number;
  x: number;
  y: number;
  button: number;
  count: number;
}

let interval = INITIAL_INTERVAL_MS;
let lastPress: Press | null = null;
let pending: number | undefined;

function clampInterval(ms: number): number {
  return Math.min(MAX_INTERVAL_MS, Math.max(MIN_INTERVAL_MS, ms));
}

/**
 * 続けて押した 2 回の間隔（gap）と、それを OS が何回目と数えたか（count）から、覚えている間隔を直す。
 * 覚えている間隔より長く空いたのにダブルクリックなら、設定はもっと長い。
 * 短いのに（同じ場所で）ダブルクリックでなければ、設定はもっと短い
 */
export function learnInterval(
  current: number,
  { gap, count, samePlace }: { gap: number; count: number; samePlace: boolean },
): number {
  if (count >= 2) return gap > current ? clampInterval(Math.ceil(gap)) : current;
  return samePlace && gap < current ? clampInterval(Math.floor(gap)) : current;
}

function loadInterval(): number {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    return saved > 0 ? clampInterval(saved) : INITIAL_INTERVAL_MS;
  } catch {
    // 保存した値を読めない設定のブラウザでは、はじめの値を使う
    return INITIAL_INTERVAL_MS;
  }
}

function saveInterval(next: number): void {
  if (next === interval) return;
  interval = next;
  try {
    localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // 覚えられなくても、開いている間は使える
  }
}

/** 押したことを見張り、続けて何回目かを覚えておく（画面全体で 1 つ。AppLayout が動かす） */
export function watchPresses(): () => void {
  interval = loadInterval();
  let byMouse = true;

  function handlePointerDown(event: PointerEvent) {
    byMouse = event.pointerType === 'mouse';
    // 待っている間に次を押したら、1 回目のぶんは開かない（ダブルクリックか、ほかの操作）
    window.clearTimeout(pending);
  }

  function handleMouseDown(event: MouseEvent) {
    const previous = lastPress;
    let count = event.detail;
    if (previous !== null && previous.button === event.button) {
      const gap = event.timeStamp - previous.at;
      const distance = Math.hypot(event.clientX - previous.x, event.clientY - previous.y);
      if (byMouse) {
        saveInterval(learnInterval(interval, { gap, count, samePlace: distance === 0 }));
      } else if (count < 2 && gap <= interval && distance <= NEAR_TAP_PX) {
        // 指・ペンでは回数を数えないブラウザがあるので、間隔と場所で決める
        count = 2;
      }
    }
    lastPress = {
      at: event.timeStamp,
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      count,
    };
  }

  window.addEventListener('pointerdown', handlePointerDown, true);
  window.addEventListener('mousedown', handleMouseDown, true);
  return () => {
    window.removeEventListener('pointerdown', handlePointerDown, true);
    window.removeEventListener('mousedown', handleMouseDown, true);
  };
}

/**
 * タスク・予定を押したときの開き方（2026-12-21 の依頼。ボード・カレンダー・タイムラインで共通）：
 * 1 回押すと見るだけの表示、ダブルクリックで編集。
 * 見るだけの表示を先に出してから編集に切り替えることはしない（2026-12-24 の依頼）。
 * 押してから、Windows の設定の間隔だけ 2 回目を待ち、来なければ見るだけの表示を開く。
 * キーボード（detail が 0）では待たない
 */
export function openByClick(click: { detail: number }, view: () => void, edit: () => void): void {
  window.clearTimeout(pending);
  if (click.detail === 0) {
    view();
    return;
  }
  if ((lastPress?.count ?? click.detail) >= 2) {
    edit();
    return;
  }
  const waited = lastPress === null ? 0 : performance.now() - lastPress.at;
  pending = window.setTimeout(view, Math.max(0, interval + MARGIN_MS - waited));
}
