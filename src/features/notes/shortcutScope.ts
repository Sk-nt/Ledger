/** 文字を入力する欄（ここではノート・ページのショートカットを使わない） */
export const TYPING_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

/** メニュー・小窓・確認が開いているか（開いているときは一覧のショートカットを使わない） */
export const OVERLAY_SELECTOR =
  '[data-radix-popper-content-wrapper], [role="dialog"], [role="alertdialog"], [role="menu"]';
