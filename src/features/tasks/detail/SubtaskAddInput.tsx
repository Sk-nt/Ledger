import type { KeyboardEvent } from 'react';
import { PlusIcon as Plus } from '../../../components/icons';

/**
 * サブタスクを足す欄（2026-12-21 の依頼：「サブタスク」の見出しの右に置く。「（Enter）」の文言はなくした）。
 * Enter で足す。欄の外へ出ても、入力したものは足す（onBlur）
 */
export function SubtaskAddInput({
  value,
  onChange,
  onKeyDown,
  onBlur,
}: {
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}) {
  return (
    <span className="flex w-60 max-w-[60%] items-center gap-1 rounded-md border border-ink/20 bg-paper-raised pl-2 hover:border-ink/40 focus-within:border-ai">
      <Plus aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
      <input
        value={value}
        aria-label="サブタスクを追加"
        placeholder="サブタスクを追加"
        autoComplete="off"
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className="min-h-8 min-w-0 flex-1 bg-transparent px-1 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
      />
    </span>
  );
}
