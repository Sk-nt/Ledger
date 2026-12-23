/**
 * 予定とタスクを編集する小窓（画面の中央）。2 つの幅をそろえる（2026-12-17 の依頼）。
 * 2026-12-21 の依頼で、タスクを追加する小窓と同じ幅（max-w-xl）・薄いグレーの背景に（中の面と入力欄は白）。
 * 中央には transform ではなく余白（m-auto）で置く。transform があると、中に置いた通知（position: fixed）が
 * 画面ではなく小窓の右下に出てしまうため（2026-12-23）。
 * 中は「見出し → スクロールする入力欄 → 下に固定したボタン」の縦の並び
 */
export const EDIT_DIALOG_CLASS =
  'fixed inset-0 z-50 m-auto flex h-fit max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl flex-col rounded-2xl bg-paper-sunken p-5 shadow-2xl ring-1 ring-line focus:outline-none sm:p-6';

/** 小窓の見出し（「予定を編集」「タスクを編集」） */
export const EDIT_DIALOG_TITLE_CLASS = 'mb-4 text-base font-semibold text-ink';

/** 小窓のタイトルの入力欄（下線だけ） */
export const EDIT_DIALOG_NAME_INPUT_CLASS =
  'min-h-11 w-full border-b border-line bg-transparent px-1 text-lg text-ink outline-none focus:border-ai';

/** 小窓の下に固定するボタンの段 */
export const EDIT_DIALOG_FOOTER_CLASS =
  'mt-3 flex shrink-0 items-center gap-2 border-t border-line pt-3';
