/** キー入力を受け取った要素のうち、判定に使う部分 */
export interface KeyTarget {
  tagName: string;
  isContentEditable: boolean;
  type?: string;
  /** 入力欄に今入っている文字 */
  value?: string;
}

/** 文字を入力しない種類の input（ここにフォーカスがあってもショートカットは使える） */
const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
]);

/** 文字を入力している最中の要素か（そこでの Q などはショートカットにしない） */
export function isTextEntryTarget(target: KeyTarget | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUT_TYPES.has((target.type ?? 'text').toLowerCase());
  return false;
}

/** キーを受け取った要素を、判定に使う形にする */
export function keyTargetOf(event: KeyboardEvent): KeyTarget | null {
  const { target } = event;
  if (!(target instanceof HTMLElement)) return null;
  return {
    tagName: target.tagName,
    isContentEditable: target.isContentEditable,
    type: target instanceof HTMLInputElement ? target.type : undefined,
    value:
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
        ? target.value
        : undefined,
  };
}

export interface ShortcutKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
  /** 日本語入力の変換中 */
  isComposing: boolean;
}

/**
 * 修飾キーなしの 1 文字ショートカット（例：Q）として扱ってよいか。
 * 変換中・入力欄の中・Ctrl / Cmd / Alt 付きは対象外。
 */
export function isPlainShortcut(
  event: ShortcutKeyEvent,
  key: string,
  target: KeyTarget | null,
): boolean {
  if (event.defaultPrevented || event.isComposing) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.key.toLowerCase() !== key.toLowerCase()) return false;
  return !isTextEntryTarget(target);
}

/** Ctrl + K（Mac は Cmd + K）。入力欄の中でも使える（変換中は除く） */
export function isPaletteShortcut(event: ShortcutKeyEvent & { shiftKey?: boolean }): boolean {
  if (event.defaultPrevented || event.isComposing) return false;
  if (event.altKey || event.shiftKey === true) return false;
  if (!(event.ctrlKey || event.metaKey)) return false;
  return event.key.toLowerCase() === 'k';
}

/**
 * Ctrl + Z（Mac は Cmd + Z）で、直前の操作を元に戻してよいか。文字を打っている間は、ブラウザや
 * ノートのふつうの「元に戻す」に任せる。空の入力欄は打っていないとみなす（Drop の画面は操作のあと、
 * 空の「タイトル」の欄へ戻るため）
 */
export function isUndoShortcut(
  event: ShortcutKeyEvent & { shiftKey?: boolean },
  target: KeyTarget | null,
): boolean {
  if (event.defaultPrevented || event.isComposing) return false;
  if (event.altKey || event.shiftKey === true) return false;
  if (!(event.ctrlKey || event.metaKey)) return false;
  if (event.key.toLowerCase() !== 'z') return false;
  return !isTextEntryTarget(target) || target?.value === '';
}
