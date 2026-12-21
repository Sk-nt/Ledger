import { useId } from 'react';

/**
 * タスクのメモの欄（追加と編集で同じ形。2026-12-21 の依頼）。
 * はじめは 1 行で、中身に合わせて高さが伸びる（右下の高さを変える印はなし）。
 * Markdown の見た目は、見るだけの表示で確かめる
 */
export function MemoField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm text-ink-muted">
        メモ
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        rows={1}
        className="field-sizing-content block w-full resize-none rounded-md border border-line bg-paper-raised px-3 py-2 font-mono text-sm leading-relaxed text-ink"
      />
    </div>
  );
}
