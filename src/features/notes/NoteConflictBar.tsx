import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { conflictCopiesOf } from '../../domain/noteConflicts';
import { noteTitle } from '../../domain/notes';
import type { Note } from '../../domain/types';
import { useRepositories } from '../../state/repositoriesContext';
import { SmallButton } from '../capture/SmallButton';
import { reportActionError } from '../tasks/taskActions';
import { removeNotesWithUndo } from './noteBulkActions';
import { keepAsOrdinaryNote, swapWithOriginal } from './noteConflictActions';

function Row({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="min-w-0 flex-1 basis-64 break-words">{text}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/**
 * 2 台で同じノートの本文を直したときの帯（2026-12-25）。本文の上に、元のノートと控えの両方で出す。
 * 知らせ（トースト）を見逃しても、どちらからでももう一方を開ける。関係のないノートでは何も出さない
 */
export function NoteConflictBar({
  note,
  notes,
  onSaveBody,
}: {
  note: Note;
  /** ゴミ箱に入っていないノート */
  notes: readonly Note[];
  /** 書いている途中の本文を保存する。保存できたら true */
  onSaveBody: () => Promise<boolean>;
}) {
  const repositories = useRepositories();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const copies = conflictCopiesOf(note.id, notes);
  const [latest] = copies;
  const isCopy = note.conflictOf != null;
  const original = isCopy ? notes.find((other) => other.id === note.conflictOf) : undefined;
  if (!isCopy && latest === undefined) return null;

  /** 続けて押しても 1 回だけ行う（入れ替えを 2 回すると、元に戻ってしまう） */
  function run(action: () => Promise<void>, failure: string) {
    setBusy(true);
    action()
      .catch((error: unknown) => {
        reportActionError(error, failure);
      })
      .finally(() => {
        setBusy(false);
      });
  }

  async function takeThisBody(target: Note) {
    // 保存できなかったら、その知らせが出ているので、入れ替えずに残す
    if (!(await onSaveBody())) return;
    await swapWithOriginal(repositories, note.id, target.id);
    await navigate(`/notes/${target.id}`);
  }

  const many = copies.length > 1;
  return (
    <section
      aria-label="2 台で直したノートの控え"
      className="shrink-0 space-y-2 rounded-md border border-line bg-paper-sunken px-3 py-2 text-sm text-ink"
    >
      {isCopy && original !== undefined && (
        <Row text={`「${noteTitle(original)}」を 2 台で直したときの、もう一方の内容です。`}>
          <SmallButton
            onClick={() => {
              void navigate(`/notes/${original.id}`);
            }}
          >
            元のノートを開く
          </SmallButton>
          <SmallButton
            disabled={busy}
            onClick={() => {
              run(
                () => takeThisBody(original),
                '内容を入れ替えられませんでした。もう一度お試しください',
              );
            }}
          >
            この内容を使う
          </SmallButton>
        </Row>
      )}
      {isCopy && original === undefined && (
        <Row text="2 台で直したときの、もう一方の内容です。元のノートは、削除されています。">
          <SmallButton
            disabled={busy}
            onClick={() => {
              run(
                () => keepAsOrdinaryNote(repositories, note.id),
                'ノートを保存できませんでした。もう一度お試しください',
              );
            }}
          >
            ふつうのノートとして残す
          </SmallButton>
        </Row>
      )}
      {latest !== undefined && (
        <Row
          text={
            many
              ? `別の端末で直した内容が、控えに ${String(copies.length)} 件残っています。`
              : '別の端末で直した内容が、控えに残っています。'
          }
        >
          <SmallButton
            onClick={() => {
              void navigate(`/notes/${latest.id}`);
            }}
          >
            {many ? '新しい控えを開く' : '控えを開く'}
          </SmallButton>
          <SmallButton
            disabled={busy}
            onClick={() => {
              run(
                () => removeNotesWithUndo(repositories, [latest]),
                'ゴミ箱に移せませんでした。もう一度お試しください',
              );
            }}
          >
            {many ? '新しい控えをゴミ箱へ' : '控えをゴミ箱へ'}
          </SmallButton>
        </Row>
      )}
    </section>
  );
}
