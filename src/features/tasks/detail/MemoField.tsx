import { FORM_CARD_TEXTAREA_CLASS, FormCard } from '../../../components/ui/FormCard';

/**
 * タスクのメモの欄（追加と編集で同じ形）。予定のメモと同じく、白い面に「メモを追加」と出す
 * （2026-12-21 の依頼）。はじめは 1 行で、中身に合わせて高さが伸びる。
 * Markdown の見た目は、見るだけの表示で確かめる
 */
export function MemoField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <FormCard>
      <textarea
        aria-label="メモ"
        placeholder="メモを追加"
        value={value}
        rows={1}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={FORM_CARD_TEXTAREA_CLASS}
      />
    </FormCard>
  );
}
