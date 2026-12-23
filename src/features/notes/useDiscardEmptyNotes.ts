import { useEffect } from 'react';
import type { Repositories } from '../../data/repositories';
import type { ID } from '../../domain/types';
import { lastPlacesStore } from '../../state/lastPlaces';
import { forgetNewNote, isCreatedHere, newNotesStore } from '../../state/newNotes';
import { useRepositories } from '../../state/repositoriesContext';

/** 前に開いたまま残った空のノートは、これだけ経ってから片づける（別のウィンドウで書いている途中かもしれない） */
const LEFTOVER_MS = 60 * 60 * 1000;

async function discardIfEmpty(repositories: Repositories, id: ID): Promise<void> {
  const note = await repositories.notes.get(id);
  if (
    note !== undefined &&
    !isCreatedHere(id) &&
    Date.now() - Date.parse(note.updatedAt) < LEFTOVER_MS
  ) {
    return;
  }
  const removed = await repositories.notes.removeIfEmpty(id);
  forgetNewNote(id);
  // 左の「ノート」のアイコンで、消したノートを開かないようにする
  const { pages, setPage } = lastPlacesStore.getState();
  if (removed && pages.notes === `/notes/${id}`) setPage('notes', '/notes');
}

/** 新しく作ったノートに何も書かずに離れたら、ゴミ箱にも残さず消す（ページは消さない） */
export function useDiscardEmptyNotes(pathname: string): void {
  const repositories = useRepositories();
  useEffect(() => {
    for (const id of newNotesStore.getState().ids) {
      if (pathname === `/notes/${id}`) continue;
      discardIfEmpty(repositories, id).catch((error: unknown) => {
        // 残っても困らないので、画面には出さない（次に画面を移ったときにもう一度試す）
        console.error(error);
      });
    }
  }, [pathname, repositories]);
}
