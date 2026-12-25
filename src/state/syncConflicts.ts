import type { ID } from '../domain/types';
import { showToast, UNDO_TOAST_DURATION_MS } from './toastStore';

/**
 * 2 台で同じノートの本文を直していて、もう一方を控えのノートに残したことを知らせる（2026-12-25）。
 * 見逃しても、元のノートを開いたときの帯（NoteConflictBar）から控えを開ける。React の外（同期）からも呼ぶ
 */
export function reportNoteConflict(original: { id: ID; title: string }, copyId: ID): void {
  const title = original.title.trim() === '' ? '無題のノート' : original.title;
  showToast({
    message: `「${title}」を 2 台で直していました。もう一方は控えのノートに残しました`,
    action: {
      label: '控えを開く',
      onAction: () => {
        window.location.hash = `/notes/${copyId}`;
      },
    },
    durationMs: UNDO_TOAST_DURATION_MS,
  });
}
