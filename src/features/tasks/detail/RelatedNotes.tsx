import { useId } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  NoteIcon as Notebook,
  PlusIcon as Plus,
  XIcon as X,
} from '../../../components/icons';
import { noteTitle, notesForTask, sortNotes } from '../../../domain/notes';
import type { Note, Task } from '../../../domain/types';
import { cx } from '../../../lib/cx';
import { useNotes } from '../../../state/liveData';
import { useRepositories } from '../../../state/repositoriesContext';
import { createNoteAndOpen } from '../../notes/noteActions';
import { reportActionError } from '../taskActions';

/**
 * 「関連ノート」の欄の形（タスクの追加・編集・見るだけの表示で共通。2026-12-21 の依頼）。
 * サブタスクと同じ並び：左に見出し、右に紐づける選択、下に紐づけたノートの一覧（× で外す）
 */
export function RelatedNotesField({
  related,
  others,
  onLink,
  onUnlink,
  onCreate,
  readOnly = false,
  draft = false,
}: {
  related: readonly Note[];
  /** まだ紐づけていないノート（選択に出す） */
  others: readonly Note[];
  onLink?: (noteId: string) => void;
  onUnlink?: (noteId: string) => void;
  /** 「ノートを作る」（既にあるタスクのときだけ） */
  onCreate?: () => void;
  readOnly?: boolean;
  /** まだないタスク（追加の画面）。ノートへのリンクにはしない */
  draft?: boolean;
}) {
  const headingId = useId();
  if (readOnly && related.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <h2
          id={headingId}
          className={cx('text-sm text-ink', readOnly && 'font-medium')}
        >
          関連ノート
        </h2>
        {!readOnly && (
          <span className="flex max-w-[70%] min-w-0 items-center justify-end gap-1">
            {onCreate && (
              <button
                type="button"
                onClick={onCreate}
                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-ink-muted hover:bg-paper-raised hover:text-ink"
              >
                <Plus aria-hidden="true" className="size-4" />
                ノートを作る
              </button>
            )}
            {others.length > 0 && (
              <select
                value=""
                aria-label="ノートを紐づける"
                onChange={(event) => {
                  if (event.target.value !== '') onLink?.(event.target.value);
                }}
                className="min-h-8 w-60 max-w-full min-w-0 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink-muted hover:border-ink/40"
              >
                <option value="">ノートを紐づける…</option>
                {others.map((note) => (
                  <option key={note.id} value={note.id}>
                    {noteTitle(note)}
                  </option>
                ))}
              </select>
            )}
          </span>
        )}
      </div>
      {related.length > 0 && (
        <ul aria-label="関連ノート" className="divide-y divide-line/60 border-y border-line/60">
          {related.map((note) => {
            const name = noteTitle(note);
            const content = (
              <>
                <Notebook aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                <span className="truncate">{name}</span>
              </>
            );
            return (
              <li key={note.id} className="flex items-center gap-2 py-1">
                {draft ? (
                  <span className="flex min-h-7 min-w-0 flex-1 items-center gap-2 text-sm text-ink">
                    {content}
                  </span>
                ) : (
                  <Link
                    to={`/notes/${note.id}`}
                    className="flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded px-1 text-sm text-ink hover:bg-paper-raised"
                  >
                    {content}
                  </Link>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`ノート「${name}」の紐づけを外す`}
                    onClick={() => {
                      onUnlink?.(note.id);
                    }}
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-paper-raised hover:text-ink"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * 既にあるタスクの「関連ノート」：紐づけ・外す・新しく作るは、その場で保存する（サブタスクと同じ）。
 * readOnly（見るだけの表示）では、紐づけたノートがあるときだけ一覧を出す
 */
export function RelatedNotes({ task, readOnly = false }: { task: Task; readOnly?: boolean }) {
  const notes = useNotes();
  const repositories = useRepositories();
  const navigate = useNavigate();
  const all = notes.status === 'ready' ? notes.data : [];
  const related = notesForTask(all, task.id);
  const others = sortNotes(all.filter((note) => !note.taskIds.includes(task.id)));

  function update(noteId: string, taskIds: (ids: readonly string[]) => string[]) {
    const note = all.find((n) => n.id === noteId);
    if (!note) return;
    repositories.notes
      .update(note.id, { taskIds: taskIds(note.taskIds) })
      .catch((error: unknown) => {
        reportActionError(error, 'ノートの紐づけを変えられませんでした。もう一度お試しください');
      });
  }

  return (
    <RelatedNotesField
      related={related}
      others={others}
      readOnly={readOnly}
      onLink={(noteId) => {
        update(noteId, (ids) => [...ids, task.id]);
      }}
      onUnlink={(noteId) => {
        update(noteId, (ids) => ids.filter((id) => id !== task.id));
      }}
      onCreate={() => {
        createNoteAndOpen(repositories, navigate, { taskIds: [task.id] });
      }}
    />
  );
}
