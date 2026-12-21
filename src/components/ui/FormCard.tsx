import type { ReactNode } from 'react';
import { cx } from '../../lib/cx';

/**
 * 項目をまとめる角の丸い面（2026-12-21 の依頼：予定・タスクの編集を、面の中に行を並べる形に）。
 * 枠線は付けず、薄いグレーの背景の上に白い面を置いて区切る（2026-12-21）
 */
export function FormCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('divide-y divide-line rounded-xl bg-paper-raised', className)}>
      {children}
    </div>
  );
}

/**
 * 面の中の 1 行：左に項目名、右に値（align="start" なら、値を項目名のすぐ右から左寄せで並べる）
 */
export function FormRow({
  label,
  htmlFor,
  labelId,
  align = 'end',
  children,
}: {
  label: string;
  htmlFor?: string;
  labelId?: string;
  align?: 'end' | 'start';
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5">
      <label id={labelId} htmlFor={htmlFor} className="w-24 shrink-0 text-sm text-ink">
        {label}
      </label>
      <div
        className={cx(
          'min-w-0 flex-1',
          align === 'end' ? 'flex flex-wrap items-center justify-end gap-1' : 'space-y-1.5',
        )}
      >
        {children}
      </div>
    </div>
  );
}

/** 面の中の 1 行全体を使う入力欄（場所・URL・メモ）。名前は placeholder ではなく aria-label で付ける */
export const FORM_CARD_INPUT_CLASS =
  'block min-h-11 w-full rounded-xl bg-transparent px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ai';

/**
 * 面の中のメモの欄（2026-12-21）。はじめは 1 行で、中身に合わせて高さが伸びる（高さを変える印はなし）。
 * 1 行のときも場所・URL の欄と同じ高さ（44px）で、文字が上下の真ん中に来るよう上下の余白を広めに取る
 */
export const FORM_CARD_TEXTAREA_CLASS =
  'block w-full field-sizing-content resize-none rounded-xl bg-transparent px-3 py-3 text-sm leading-5 text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ai';

/** 面の中の選択（右寄せ・枠なし） */
export const FORM_CARD_SELECT_CLASS =
  'min-h-8 max-w-full rounded-md bg-transparent px-2 text-right text-sm text-ink-muted hover:bg-paper-sunken hover:text-ink';
