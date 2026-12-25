import { useId, useState } from 'react';
import { ADD_CARD_CLASS, AddCardHeader } from '../../../components/ui/AddCard';
import { Link, useNavigate } from 'react-router';
import { NoteIcon as Notebook, PlusIcon as Plus, XIcon as X } from '../../../components/icons';
import {
  noteTitle,
  notesForTask,
  notesOfPreviousRun,
  sortNotes,
} from '../../../domain/notes';
import type { Note, Task } from '../../../domain/types';
import { cx } from '../../../lib/cx';
import { useNotes, useTasks } from '../../../state/liveData';
import { useRepositories } from '../../../state/repositoriesContext';
import { createNoteAndOpen } from '../../notes/noteActions';
import { reportActionError } from '../taskActions';

const NOTE_LINK_CLASS =
  'flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded px-1 text-sm text-ink hover:bg-paper-sunken';

function NoteName({ note }: { note: Note }) {
  return (
    <>
      <Notebook aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
      <span className="truncate">{noteTitle(note)}</span>
    </>
  );
}

/**
 * 「関連ノート」の欄の形（タスクの追加・編集・見るだけの表示で共通）。
 * 予定の「ほかの日にも作成」と同じ形（2026-12-21 の依頼）：白い面に、左に名前・右に「ノートを追加」。
 * 「ノートを追加」で、新しく作るボタンと紐づけられるノートの一覧を出す。紐づけたノートは × で外す
 */
export function RelatedNotesField({
  related,
  previous = [],
  others,
  onLink,
  onUnlink,
  onCreate,
  readOnly = false,
  draft = false,
}: {
  related: readonly Note[];
  /** 繰り返しの、前の回に紐づけたノート（見るだけ） */
  previous?: readonly Note[];
  /** まだ紐づけていないノート（「ノートを追加」で出す） */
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
  const pickerId = useId();
  const [open, setOpen] = useState(false);
  if (readOnly && related.length === 0 && previous.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className={ADD_CARD_CLASS}>
      <AddCardHeader
        heading={
          <h2 id={headingId} className={cx('text-sm text-ink', readOnly && 'font-medium')}>
            関連ノート
          </h2>
        }
        open={open}
        onToggle={() => {
          setOpen((value) => !value);
        }}
        controls={pickerId}
        addLabel="ノートを追加"
        readOnly={readOnly}
      />
      {!readOnly && open && (
        <div id={pickerId} className="space-y-1 rounded-md border border-line p-1">
          {onCreate && (
            <button
              type="button"
              onClick={onCreate}
              className="flex min-h-8 w-full items-center gap-2 rounded px-2 text-left text-sm text-ink hover:bg-paper-sunken"
            >
              <Plus aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              ノートを作る
            </button>
          )}
          {others.length > 0 ? (
            <ul aria-label="紐づけるノート" className="max-h-48 overflow-y-auto">
              {others.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onLink?.(note.id);
                    }}
                    className="flex min-h-8 w-full min-w-0 items-center gap-2 rounded px-2 text-left text-sm text-ink hover:bg-paper-sunken"
                  >
                    <Notebook aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                    <span className="truncate">{noteTitle(note)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-1 text-xs text-ink-muted">紐づけられるノートはありません</p>
          )}
        </div>
      )}
      {related.length > 0 && (
        <ul aria-label="関連ノート" className="divide-y divide-line/60 border-y border-line/60">
          {related.map((note) => {
            const name = noteTitle(note);
            return (
              <li key={note.id} className="flex items-center gap-2 py-1">
                {draft ? (
                  <span className="flex min-h-7 min-w-0 flex-1 items-center gap-2 text-sm text-ink">
                    <NoteName note={note} />
                  </span>
                ) : (
                  <Link to={`/notes/${note.id}`} className={NOTE_LINK_CLASS}>
                    <NoteName note={note} />
                  </Link>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`ノート「${name}」の紐づけを外す`}
                    onClick={() => {
                      onUnlink?.(note.id);
                    }}
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-paper-sunken hover:text-ink"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {previous.length > 0 && (
        <div>
          <p className="text-xs text-ink-muted">前の回のノート</p>
          <ul aria-label="前の回のノート" className="divide-y divide-line/60">
            {previous.map((note) => (
              <li key={note.id} className="flex items-center py-1">
                <Link to={`/notes/${note.id}`} className={NOTE_LINK_CLASS}>
                  <NoteName note={note} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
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
  const tasks = useTasks();
  const repositories = useRepositories();
  const navigate = useNavigate();
  const all = notes.status === 'ready' ? notes.data : [];
  const related = notesForTask(all, task.id);
  const previous = notesOfPreviousRun(all, tasks.status === 'ready' ? tasks.data : [], task);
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
      previous={previous}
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
