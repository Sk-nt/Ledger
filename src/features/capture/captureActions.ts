import type { Repositories } from '../../data/repositories';
import { memoToNoteBody, parseCaptureDate, type CaptureEntry } from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, ID, Task } from '../../domain/types';
import { showUndoToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';

/** カードの題名のボタンの id（編集の窓を閉じたとき、フォーカスを戻すのに使う） */
export function captureCardId(id: ID): string {
  return `capture-card-${id}`;
}

/**
 * 書き出したものを保存する。タイトルから日付を読み取れたら期日の付いたふつうのタスク、
 * 読み取れなければ「まだ決めていないもの」にする。保存できなかったものは failed で返す（入力欄に戻すため）
 */
export async function captureEntries(
  repositories: Repositories,
  entries: readonly CaptureEntry[],
  today: DateOnly,
): Promise<{ datedIds: ID[]; failed: CaptureEntry[] }> {
  const datedIds: ID[] = [];
  const failed: CaptureEntry[] = [];
  for (const entry of entries) {
    try {
      const dueDate = parseCaptureDate(entry.title, today);
      const task = await repositories.tasks.create({
        ...entry,
        dueDate,
        undecidedAt: dueDate === null ? new Date().toISOString() : null,
      });
      if (dueDate !== null) datedIds.push(task.id);
    } catch (error: unknown) {
      failed.push(entry);
      reportActionError(error, '保存できませんでした。もう一度お試しください');
    }
  }
  return { datedIds, failed };
}

/** 期日を決めてふつうのタスクにし、「元に戻す」を出す（すでに付いていた期日は、戻すと元の日になる） */
export async function decideDate(
  repositories: Repositories,
  task: Task,
  dueDate: DateOnly,
  onUndo: () => void,
): Promise<void> {
  try {
    await repositories.tasks.update(task.id, { dueDate, undecidedAt: null });
    showUndoToast(`「${task.title}」を${shortDateLabel(dueDate)}のタスクにしました`, async () => {
      onUndo();
      await repositories.tasks.update(task.id, {
        dueDate: task.dueDate,
        undecidedAt: task.undecidedAt ?? null,
      });
    });
  } catch (error: unknown) {
    onUndo();
    reportActionError(error, '保存できませんでした。もう一度お試しください');
  }
}

/** あとで：期日のないふつうのタスクにして、「元に戻す」を出す */
export async function decideLater(repositories: Repositories, task: Task): Promise<void> {
  try {
    await repositories.tasks.update(task.id, { undecidedAt: null });
    showUndoToast(`「${task.title}」をあとでにしました`, async () => {
      await repositories.tasks.update(task.id, { undecidedAt: task.undecidedAt ?? null });
    });
  } catch (error: unknown) {
    reportActionError(error, '保存できませんでした。もう一度お試しください');
  }
}

/** 同じ題名のノートを作り、メモを本文にする。元のカードはゴミ箱へ入れる */
export async function moveToNote(repositories: Repositories, task: Task): Promise<void> {
  try {
    const note = await repositories.notes.create({
      title: task.title,
      body: memoToNoteBody(task.body),
    });
    const ids = await repositories.tasks.softDelete(task.id);
    showUndoToast(`「${task.title}」をノートにしました`, async () => {
      await repositories.tasks.restore(ids);
      await repositories.notes.remove(note.id);
    });
  } catch (error: unknown) {
    reportActionError(error, 'ノートにできませんでした。もう一度お試しください');
  }
}
