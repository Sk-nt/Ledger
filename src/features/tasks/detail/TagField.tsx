import * as Popover from '@radix-ui/react-popover';
import {
  CaretDownIcon as ChevronDown,
  CheckIcon as Check,
  PlusIcon as Plus,
  XIcon as X,
} from '../../../components/icons';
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
 * 右の ⌄ からは、今あるタグを一覧から選んで付け外しできる（2026-12-21 の依頼：選択と自由入力の両方）
 */
export function TagField({ task, tags, labelId, onChange }: TagFieldProps) {
  const repositories = useRepositories();
  const suggestionsId = useId();
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(false);

  const assigned = task.tagIds
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined);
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

      <div className="flex items-center gap-1.5">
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
        <Popover.Root open={picking} onOpenChange={setPicking}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label="タグを一覧から選ぶ"
              title="タグを一覧から選ぶ"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-ink/20 bg-paper-raised text-ink-muted hover:border-ink/40 hover:text-ink"
            >
              <ChevronDown aria-hidden="true" className="size-4" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={6}
              aria-label="タグの一覧"
              // 小窓（z-50）の上に出す
              className="z-[60] max-h-72 w-56 overflow-y-auto rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line focus:outline-none"
            >
              {tags.length === 0 ? (
                <p className="px-2 py-1.5 text-xs text-ink-muted">
                  タグはまだありません。左の欄に入力して作れます
                </p>
              ) : (
                tags.map((tag) => {
                  const on = task.tagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setTagIds(
                          on ? task.tagIds.filter((id) => id !== tag.id) : [...task.tagIds, tag.id],
                        );
                      }}
                      className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink hover:bg-paper-sunken"
                    >
                      <span
                        aria-hidden="true"
                        className={cx(
                          'size-2.5 shrink-0 rounded-full',
                          COLOR_STYLES[tag.color].dot,
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                      {on && <Check aria-hidden="true" className="size-4" />}
                    </button>
                  );
                })
              )}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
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
