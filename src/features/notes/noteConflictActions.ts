import type { Repositories } from '../../data/repositories';
import { conflictCopyTitle, titleWithoutConflict } from '../../domain/noteConflicts';
import { withoutTaskIds } from '../../domain/notes';
import type { ID, Note } from '../../domain/types';
import { reportNoteConflict } from '../../state/syncConflicts';
import { showToast, showUndoToast } from '../../state/toastStore';

/**
 * 控えの本文を、元のノートの本文にする。前の本文は控えに入れるので、どちらも消えない。
 * 書いている途中の本文は、先に保存しておくこと。失敗したら例外を投げ、何も変えない
 */
export async function swapWithOriginal(
  repositories: Repositories,
  copyId: ID,
  originalId: ID,
): Promise<void> {
  await repositories.notes.swapBodies(originalId, copyId);
  // もう一度入れ替えれば元に戻る（そのあとに書き足した分も、控えに残る）
  showUndoToast('この内容に入れ替えました。前の内容は控えに残しています', () =>
    repositories.notes.swapBodies(originalId, copyId),
  );
}

/** 控えを、ふつうのノートにする（印と、題名の「（別の端末の控え）」を外す） */
export async function keepAsOrdinaryNote(repositories: Repositories, copyId: ID): Promise<void> {
  // 題名は、直前に書き換えた分も含めて読み直す
  const copy = await repositories.notes.get(copyId);
  if (copy === undefined) return;
  await repositories.notes.update(copyId, {
    conflictOf: null,
    title: titleWithoutConflict(copy.title),
  });
  showToast({ message: 'ふつうのノートにしました' });
}

/**
 * 書いている途中に別の端末から届いた本文を、控えのノートに残す。
 * 前に作った控え（copyId）がまだあれば、増やさずに新しい方へ書き換える。控えの ID を返す（残すものがなければ null）
 */
export async function keepOtherBody(
  repositories: Repositories,
  note: Note,
  copyId: ID | null,
  otherBody: string,
): Promise<ID | null> {
  if (otherBody === '') return copyId;
  const body = withoutTaskIds(otherBody);
  if (copyId !== null && (await repositories.notes.get(copyId)) !== undefined) {
    await repositories.notes.update(copyId, { body });
    return copyId;
  }
  const copy = await repositories.notes.create({
    title: conflictCopyTitle(note.title),
    body,
    folderId: note.folderId,
    parentId: note.parentId ?? null,
    conflictOf: note.id,
  });
  reportNoteConflict(note, copy.id);
  return copy.id;
}
