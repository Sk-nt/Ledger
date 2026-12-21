import { PlusIcon as Plus, XIcon as X } from '../../../components/icons';
import { useId, useState, type KeyboardEvent } from 'react';
import { COLOR_STYLES } from '../../../lib/colors';
import { cx } from '../../../lib/cx';
import { filterTagsByName, findTagByName, nextTagColor } from '../../../domain/tags';
import type { Tag, Task } from '../../../domain/types';
import { useRepositories } from '../../../state/repositoriesContext';
import { reportActionError } from '../taskActions';

interface TagFieldProps {
  task: Task;
  tags: readonly Tag[];
  labelId: string;
  /** 付けるタグが変わったとき（省略するとそのまま保存する。追加画面の下書きで使う） */
  onChange?: (tagIds: string[]) => void;
}

const MAX_SUGGESTIONS = 8;

/**
 * タスクのタグ。名前を入力して Enter で付ける（なければ新しく作る）。
 * 行の先頭の選択からは、今あるタグを選んで付けられる（2026-12-21 の依頼：選択と自由入力の両方）
 */
export function TagField({ task, tags, labelId, onChange }: TagFieldProps) {
  const repositories = useRepositories();
  const suggestionsId = useId();
  const [query, setQuery] = useState('');

  const assigned = task.tagIds
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined);
  const unassigned = tags.filter((tag) => !task.tagIds.includes(tag.id));
  const trimmed = query.trim();
  const suggestions =
    trimmed === ''
      ? []
      : filterTagsByName(
          tags.filter((tag) => !task.tagIds.includes(tag.id)),
          trimmed,
        ).slice(0, MAX_SUGGESTIONS);
  const canCreate = trimmed !== '' && findTagByName(tags, trimmed) === undefined;

  function setTagIds(tagIds: string[]) {
    if (onChange) {
      onChange(tagIds);
      return;
    }
    repositories.tasks.update(task.id, { tagIds }).catch((error: unknown) => {
      reportActionError(error, 'タグを変更できませんでした。もう一度お試しください');
    });
  }

  function addTag(tag: Tag) {
    if (!task.tagIds.includes(tag.id)) setTagIds([...task.tagIds, tag.id]);
    setQuery('');
  }

  async function addByName(name: string) {
    try {
      const tag =
        findTagByName(tags, name) ??
        (await repositories.tags.create({ name, color: nextTagColor(tags) }));
      addTag(tag);
    } catch (error: unknown) {
      reportActionError(error, 'タグを追加できませんでした。もう一度お試しください');
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.key !== 'Enter') return;
    event.preventDefault();
    if (trimmed !== '') void addByName(trimmed);
  }

  return (
    <div className="space-y-2">
      {assigned.length > 0 && (
        <ul aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
          {assigned.map((tag) => (
            <li
              key={tag.id}
              className={cx(
                'inline-flex items-center gap-1 rounded py-0.5 pr-0.5 pl-2 text-xs font-medium',
                COLOR_STYLES[tag.color].chip,
              )}
            >
              {tag.name}
              <button
                type="button"
                aria-label={`タグ「${tag.name}」を外す`}
                onClick={() => {
                  setTagIds(task.tagIds.filter((id) => id !== tag.id));
                }}
                className="inline-flex size-5 items-center justify-center rounded hover:bg-ink/10"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* 行の先頭で今あるタグを選び（はじめは「なし」）、その右で自由に入力する（2026-12-21 の依頼） */}
      <div className="flex items-center gap-1.5">
        <select
          value=""
          aria-label="タグを選ぶ"
          disabled={unassigned.length === 0}
          onChange={(event) => {
            const tag = tags.find((t) => t.id === event.target.value);
            if (tag) addTag(tag);
          }}
          className="min-h-8 w-32 shrink-0 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink hover:border-ink/40 focus:border-ai disabled:opacity-60"
        >
          <option value="">なし</option>
          {unassigned.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </select>
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder="タグを入力して Enter"
          aria-label="タグを追加"
          aria-describedby={trimmed === '' ? undefined : suggestionsId}
          autoComplete="off"
          className="min-h-8 w-full min-w-0 flex-1 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink placeholder:text-ink-muted/70 hover:border-ink/40 focus:border-ai"
        />
      </div>

      {trimmed !== '' && (suggestions.length > 0 || canCreate) && (
        <div id={suggestionsId} className="flex flex-wrap gap-1.5">
          {suggestions.map((tag) => (
            <button
              key={tag.id}
              type="button"
              onClick={() => {
                addTag(tag);
              }}
              className={cx(
                'rounded px-2 py-0.5 text-xs font-medium hover:opacity-80',
                COLOR_STYLES[tag.color].chip,
              )}
            >
              {tag.name}
            </button>
          ))}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                void addByName(trimmed);
              }}
              className="inline-flex items-center gap-1 rounded border border-dashed border-line px-2 py-0.5 text-xs text-ink-muted hover:text-ink"
            >
              <Plus aria-hidden="true" className="size-4" />
              {`「${trimmed}」を新しく作る`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
