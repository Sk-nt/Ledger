import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CaretDownIcon as CaretDown } from '../../components/icons';
import { folderLabel } from '../../domain/notes';
import type { ID, NoteFolder } from '../../domain/types';
import { cx } from '../../lib/cx';

/** 候補に一度に出す数 */
const MAX_OPTIONS = 5;

interface Option {
  id: ID | null;
  label: string;
}

/**
 * ノートを入れるフォルダを選ぶ欄。名前で絞り込め、候補は 5 件まで出す（WAI-ARIA の combobox）。
 * 欄にフォーカスすると候補が開き、矢印キーで選んで Enter で決める。Esc で閉じる
 */
export function FolderPicker({
  folders,
  value,
  onChange,
  label = 'フォルダ',
  autoFocus = false,
}: {
  folders: readonly NoteFolder[];
  /** いまのフォルダ（undefined なら、まだ選んでいない＝まとめて移すとき） */
  value: ID | null | undefined;
  onChange: (folderId: ID | null) => void;
  /** 欄の名前 */
  label?: string;
  /** 出したらすぐ候補を開く（「フォルダへ移動」の小窓の中で使うとき） */
  autoFocus?: boolean;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const all = useMemo<Option[]>(
    () => [
      { id: null, label: 'フォルダなし' },
      ...folders
        .map((folder) => ({ id: folder.id, label: folderLabel(folder.id, folders) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'ja')),
    ],
    [folders],
  );
  const currentLabel =
    value === undefined ? '' : (all.find((option) => option.id === value)?.label ?? 'フォルダなし');

  const term = query.trim().toLowerCase();
  const matches = term === '' ? all : all.filter((o) => o.label.toLowerCase().includes(term));
  const shown = matches.slice(0, MAX_OPTIONS);
  const hidden = matches.length - shown.length;
  const activeIndex = Math.min(active, shown.length - 1);

  function openList() {
    setQuery('');
    setActive(
      Math.max(
        0,
        all.slice(0, MAX_OPTIONS).findIndex((o) => o.id === value),
      ),
    );
    setOpen(true);
  }

  function choose(option: Option) {
    setOpen(false);
    if (option.id !== value) onChange(option.id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openList();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((activeIndex + 1) % Math.max(shown.length, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((activeIndex - 1 + shown.length) % Math.max(shown.length, 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = shown[activeIndex];
      if (option !== undefined) choose(option);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    // 欄も候補も置き場所の幅に合わせる（候補だけ広いと、右のパネルに横のスクロールバーが出る）
    <div className="relative w-full min-w-56">
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 ? `${listId}-${String(activeIndex)}` : undefined
          }
          autoComplete="off"
          value={open ? query : currentLabel}
          placeholder={open || value === undefined ? 'フォルダを検索' : undefined}
          autoFocus={autoFocus}
          onFocus={openList}
          onClick={() => {
            if (!open) openList();
          }}
          onBlur={() => {
            setOpen(false);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="min-h-8 w-full rounded-md border border-line bg-paper-raised py-1 pr-7 pl-2 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-hidden"
        />
        <CaretDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-ink-muted"
        />
      </div>
      {open && (
        <div className="absolute top-full left-0 z-30 mt-1 w-full rounded-md border border-line bg-paper-raised py-1 shadow-lg">
          <ul id={listId} role="listbox" aria-label="フォルダの候補">
            {shown.map((option, index) => (
              <li
                key={option.id ?? ''}
                id={`${listId}-${String(index)}`}
                role="option"
                aria-selected={index === activeIndex}
                // 欄からフォーカスを外さずに選べるよう、押した瞬間の既定の動きを止める
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  choose(option);
                }}
                onMouseEnter={() => {
                  setActive(index);
                }}
                className={cx(
                  'flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm text-ink',
                  index === activeIndex && 'bg-paper-sunken',
                )}
              >
                <span className="truncate">{option.label}</span>
                {option.id === value && <span className="text-xs text-ink-muted">選択中</span>}
              </li>
            ))}
          </ul>
          {shown.length === 0 && (
            <p className="px-3 py-1.5 text-sm text-ink-muted">見つかりません</p>
          )}
          {hidden > 0 && (
            <p className="border-t border-line px-3 pt-1.5 pb-1 text-xs text-ink-muted">
              {`ほかに ${String(hidden)} 件。名前で絞り込めます`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
