import { useEditorState, type Editor } from '@tiptap/react';
import { useEffect, useState, type KeyboardEvent, type RefObject } from 'react';
import {
  CaretDownIcon as ChevronDown,
  CaretUpIcon as ChevronUp,
  XIcon as X,
} from '../../../components/icons';
import { moveNoteSearch, noteSearchPosition, setNoteSearch } from './noteSearch';
import { ActionButton } from './ToolbarParts';

/** 本文の中の検索の欄（書式のボタンの下に出す）。Enter で次、Shift＋Enter で前、Esc で閉じる */
export function NoteSearchBar({
  editor,
  inputRef,
  onClose,
}: {
  editor: Editor;
  inputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const { count, index } = useEditorState({
    editor,
    selector: ({ editor: e }) => noteSearchPosition(e.state),
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, [inputRef]);
  // 閉じたら色を消す（ノートを移るときは、編集画面ごとなくなっている）
  useEffect(
    () => () => {
      if (!editor.isDestroyed) setNoteSearch(editor, '');
    },
    [editor],
  );

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Enter' && event.target === inputRef.current) {
      event.preventDefault();
      moveNoteSearch(editor, event.shiftKey ? -1 : 1);
    }
  }

  const result =
    query.trim() === ''
      ? ''
      : count === 0
        ? '見つかりません'
        : `${String(index + 1)} / ${String(count)}`;

  return (
    <div
      role="search"
      aria-label="本文の中"
      data-note-search
      onKeyDown={handleKeyDown}
      className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-1.5"
    >
      <input
        ref={inputRef}
        type="text"
        role="searchbox"
        aria-label="本文の中の言葉"
        placeholder="このノートの中を探す"
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setNoteSearch(editor, event.target.value);
        }}
        className="min-h-8 w-full max-w-72 min-w-0 rounded-md border border-line bg-paper-raised px-2 text-sm text-ink"
      />
      <span role="status" className="min-w-20 px-1 text-xs text-ink-muted tabular-nums">
        {result}
      </span>
      <ActionButton
        label="前の結果"
        title="前へ（Shift+Enter）"
        disabled={count === 0}
        onPress={() => {
          moveNoteSearch(editor, -1);
        }}
      >
        <ChevronUp aria-hidden="true" className="size-4" />
      </ActionButton>
      <ActionButton
        label="次の結果"
        title="次へ（Enter）"
        disabled={count === 0}
        onPress={() => {
          moveNoteSearch(editor, 1);
        }}
      >
        <ChevronDown aria-hidden="true" className="size-4" />
      </ActionButton>
      <ActionButton label="検索を閉じる" title="閉じる（Esc）" onPress={onClose}>
        <X aria-hidden="true" className="size-4" />
      </ActionButton>
    </div>
  );
}
