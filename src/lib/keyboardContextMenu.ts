import type { KeyboardEvent, MouseEvent } from 'react';

/** 直前にキーボードでメニューを開こうとした時刻（Shift＋F10・メニューキー） */
let pressedAt = 0;

/**
 * タスク・予定の右クリックメニューを、キーボード（Shift＋F10・メニューキー）では開かないようにする
 * （2026-12-21 の依頼）。キーを押したときに止め、それでもブラウザーが contextmenu を送ってきたら、
 * そちらも止める
 */
export function blockKeyboardContextMenuKey(event: KeyboardEvent): void {
  if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
    pressedAt = Date.now();
    event.preventDefault();
  }
}

/** キーボードから来た contextmenu なら止める（止めたら true） */
export function blockKeyboardContextMenu(event: MouseEvent): boolean {
  if (Date.now() - pressedAt < 1000) {
    pressedAt = 0;
    event.preventDefault();
    return true;
  }
  return false;
}
