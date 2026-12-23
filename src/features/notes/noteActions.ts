import type { NavigateFunction } from 'react-router';
import type { Repositories } from '../../data/repositories';
import { noteTitle } from '../../domain/notes';
import type { ID, Note } from '../../domain/types';
import { markNewNote } from '../../state/newNotes';
import { showToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';

/** 新しいノートを作って開く（フォルダや紐づけるタスク、ページにするときは親のノートを指定できる） */
export function createNoteAndOpen(
  repositories: Repositories,
  navigate: NavigateFunction,
  input: { folderId?: ID | null; taskIds?: ID[]; parentId?: ID | null } = {},
): void {
  repositories.notes
    .create({
      folderId: input.folderId ?? null,
      taskIds: input.taskIds ?? [],
      parentId: input.parentId ?? null,
    })
    .then((note) => {
      // 何も書かずに離れたら消す。ページは、空のままでも残す（2026-12-23 の依頼）
      if (note.parentId == null) markNewNote(note.id);
      return navigate(`/notes/${note.id}`, { state: { focusTitle: true } });
    })
    .catch((error: unknown) => {
      reportActionError(error, 'ノートを作れませんでした。もう一度お試しください');
    });
}

/** ノートのピン留めを付け外しする（ピン留めしたノートは一覧の先頭に出る） */
export function toggleNotePinned(repositories: Repositories, note: Note): void {
  const pinned = note.pinned !== true;
  repositories.notes
    .update(note.id, { pinned })
    .then(() => {
      showToast({
        message: pinned
          ? `「${noteTitle(note)}」をピン留めしました`
          : `「${noteTitle(note)}」のピン留めを外しました`,
      });
    })
    .catch((error: unknown) => {
      reportActionError(error, 'ピン留めを変えられませんでした。もう一度お試しください');
    });
}
