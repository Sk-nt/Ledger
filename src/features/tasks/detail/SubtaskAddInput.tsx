import type { KeyboardEvent } from 'react';

/**
 * サブタスクの名前を入れる欄（「サブタスクを追加」を押すと、面の中に出す。2026-12-21 の依頼）。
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
    <input
      value={value}
      aria-label="サブタスクを追加"
      placeholder="サブタスクの名前"
      autoComplete="off"
      // 「サブタスクを追加」を押したら、すぐ打てるように
      autoFocus
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      className="min-h-9 w-full min-w-0 flex-1 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink placeholder:text-ink-muted hover:border-ink/40 focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ai"
    />
  );
}
