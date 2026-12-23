import type { Repositories } from '../../data/repositories';
import { captureFields, parseCaptureDate } from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { TaskPatch } from '../../domain/task';
import type { DateOnly, ID, Task } from '../../domain/types';
import { showUndoToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';

/**
 * 書き出した行を保存する。日付を読み取れた行は期日の付いたふつうのタスク、
 * 読み取れない行は「まだ決めていないもの」にする。保存できなかった行は failed で返す（入力欄に戻すため）
 */
export async function captureLines(
  repositories: Repositories,
  lines: readonly string[],
  today: DateOnly,
): Promise<{ datedIds: ID[]; failed: string[] }> {
  const datedIds: ID[] = [];
  const failed: string[] = [];
  for (const line of lines) {
    try {
      const dueDate = parseCaptureDate(line, today);
      const task = await repositories.tasks.create({
        ...captureFields(line),
        dueDate,
        undecidedAt: dueDate === null ? new Date().toISOString() : null,
      });
      if (dueDate !== null) datedIds.push(task.id);
    } catch (error: unknown) {
      failed.push(line);
      reportActionError(error, '保存できませんでした。もう一度お試しください');
    }
  }
  return { datedIds, failed };
}

/** いつやるかを決めて保存し、「元に戻す」を出す */
async function decide(
  repositories: Repositories,
  task: Task,
  patch: TaskPatch,
  message: string,
): Promise<void> {
  try {
    await repositories.tasks.update(task.id, patch);
    showUndoToast(message, async () => {
      await repositories.tasks.update(task.id, {
        dueDate: null,
        undecidedAt: task.undecidedAt ?? null,
      });
    });
  } catch (error: unknown) {
    reportActionError(error, '保存できませんでした。もう一度お試しください');
  }
}

export function decideDate(
  repositories: Repositories,
  task: Task,
  dueDate: DateOnly,
): Promise<void> {
  return decide(
    repositories,
    task,
    { dueDate, undecidedAt: null },
    `「${task.title}」を${shortDateLabel(dueDate)}にしました`,
  );
}

/** あとで：期日のないふつうのタスクにする */
export function decideLater(repositories: Repositories, task: Task): Promise<void> {
  return decide(repositories, task, { undecidedAt: null }, `「${task.title}」をあとでにしました`);
}

/** 同じ題名のノートを作り、元の行はゴミ箱へ入れる */
export async function moveToNote(repositories: Repositories, task: Task): Promise<void> {
  try {
    const note = await repositories.notes.create({ title: task.title, body: task.body });
    const ids = await repositories.tasks.softDelete(task.id);
    showUndoToast(`「${task.title}」をノートにしました`, async () => {
      await repositories.tasks.restore(ids);
      await repositories.notes.remove(note.id);
    });
  } catch (error: unknown) {
    reportActionError(error, 'ノートにできませんでした。もう一度お試しください');
  }
}
