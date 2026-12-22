import type { Repositories } from '../../data/repositories';
import { noteTitle } from '../../domain/notes';
import type { ID, Note } from '../../domain/types';
import { showUndoToast } from '../../state/toastStore';

/** トーストに出す名前（1 件ならノート名、2 件以上なら件数） */
export function notesLabel(notes: readonly Note[]): string {
  const [first] = notes;
  return notes.length === 1 && first
    ? `ノート「${noteTitle(first)}」`
    : `${String(notes.length)} 件のノート`;
}

/**
 * ノートをまとめてゴミ箱に入れ、「元に戻す」トーストを出す（中のページも一緒）。
 * 1 つのトランザクションで入れるので、途中で失敗したら何も変わらない。
 * 失敗したら例外を投げる（確認の小窓はエラーを出し、ほかは reportActionError で知らせる）
 */
export async function removeNotesWithUndo(
  repositories: Repositories,
  notes: readonly Note[],
  options: { label?: string; onUndone?: () => void } = {},
): Promise<void> {
  if (notes.length === 0) return;
  const removed = await repositories.notes.removeMany(notes.map((note) => note.id));
  const label = options.label ?? notesLabel(notes);
  showUndoToast(`${label}をゴミ箱に移しました`, async () => {
    await repositories.notes.restore(removed);
    options.onUndone?.();
  });
}

/**
 * ノートをまとめてフォルダへ移し、「元に戻す」トーストを出す（元のフォルダへ戻す）。
 * すでにそのフォルダにあるものは飛ばす。移したノートを返す。失敗したら例外を投げる
 */
export async function moveNotesWithUndo(
  repositories: Repositories,
  notes: readonly Note[],
  folderId: ID | null,
  message: string,
): Promise<Note[]> {
  const moving = notes.filter((note) => note.folderId !== folderId);
  if (moving.length === 0) return [];
  await repositories.notes.updateMany(moving.map((note) => ({ id: note.id, patch: { folderId } })));
  showUndoToast(message, async () => {
    await repositories.notes.updateMany(
      moving.map((note) => ({ id: note.id, patch: { folderId: note.folderId } })),
    );
  });
  return moving;
}
