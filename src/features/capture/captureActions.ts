import type { Repositories } from '../../data/repositories';
import { memoToNoteBody, parseCaptureDate, type CaptureEntry } from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, ID, Task } from '../../domain/types';
import { showUndoToast } from '../../state/toastStore';
import { deleteTasksWithUndo, reportActionError } from '../tasks/taskActions';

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

/** 通知に出す名前（1 件なら題名、2 件からは件数） */
function nameOf(tasks: readonly Task[]): string {
  const [first] = tasks;
  return tasks.length === 1 && first ? `「${first.title}」` : `${String(tasks.length)} 件`;
}

/** 期日を決めてふつうのタスクにし、「元に戻す」を出す（すでに付いていた期日は、戻すと元の日になる） */
async function decideDate(
  repositories: Repositories,
  tasks: readonly Task[],
  dueDate: DateOnly,
  onUndo: () => void,
): Promise<void> {
  try {
    for (const task of tasks) {
      await repositories.tasks.update(task.id, { dueDate, undecidedAt: null });
    }
    showUndoToast(`${nameOf(tasks)}を${shortDateLabel(dueDate)}のタスクにしました`, async () => {
      onUndo();
      for (const task of tasks) {
        await repositories.tasks.update(task.id, {
          dueDate: task.dueDate,
          undecidedAt: task.undecidedAt ?? null,
        });
      }
    });
  } catch (error: unknown) {
    onUndo();
    reportActionError(error, '保存できませんでした。もう一度お試しください');
  }
}

/**
 * あとで：期日のないふつうのタスクにして、「元に戻す」を出す。
 * 期日を読み取ったものは、もうふつうのタスクになっているので、期日を付けたまま一覧から外すだけ
 */
async function decideLater(
  repositories: Repositories,
  tasks: readonly Task[],
  onUndo: () => void,
): Promise<void> {
  const [first] = tasks;
  const undecided = tasks.filter((task) => task.dueDate === null);
  const message =
    tasks.length === 1 && first && first.dueDate !== null
      ? `${nameOf(tasks)}を${shortDateLabel(first.dueDate)}のタスクにしました`
      : `${nameOf(tasks)}をあとでにしました`;
  try {
    for (const task of undecided) await repositories.tasks.update(task.id, { undecidedAt: null });
    showUndoToast(message, async () => {
      onUndo();
      for (const task of undecided) {
        await repositories.tasks.update(task.id, { undecidedAt: task.undecidedAt ?? null });
      }
    });
  } catch (error: unknown) {
    onUndo();
    reportActionError(error, '保存できませんでした。もう一度お試しください');
  }
}

/** 同じ題名のノートを作り、メモを本文にする。元のカードはゴミ箱へ入れる */
async function moveToNotes(repositories: Repositories, tasks: readonly Task[]): Promise<void> {
  try {
    const noteIds: ID[] = [];
    for (const task of tasks) {
      const note = await repositories.notes.create({
        title: task.title,
        body: memoToNoteBody(task.body),
      });
      noteIds.push(note.id);
    }
    const ids = await repositories.tasks.softDeleteMany(tasks.map((task) => task.id));
    showUndoToast(`${nameOf(tasks)}をノートにしました`, async () => {
      await repositories.tasks.restore(ids);
      for (const id of noteIds) await repositories.notes.remove(id);
    });
  } catch (error: unknown) {
    reportActionError(error, 'ノートにできませんでした。もう一度お試しください');
  }
}

/** カードを整理する操作（「…」と右クリックで同じ） */
export interface OrganizeActions {
  date: (date: DateOnly) => void;
  later: () => void;
  note: () => void;
  trash: () => void;
}

/** 1 枚、または選んだ何枚かのカードを、まとめて整理する操作を作る */
export function organizeActions(
  repositories: Repositories,
  tasks: readonly Task[],
  { onKeep, onHide }: { onKeep: (id: ID) => void; onHide: (id: ID) => void },
): OrganizeActions {
  // 期日を読み取って一覧に残していたカードも、決めたら外す。「元に戻す」では、また残す
  const hide = () => {
    for (const task of tasks) onHide(task.id);
  };
  const keep = () => {
    for (const task of tasks) if (task.dueDate !== null) onKeep(task.id);
  };
  return {
    date: (date) => {
      hide();
      void decideDate(repositories, tasks, date, keep);
    },
    later: () => {
      hide();
      void decideLater(repositories, tasks, keep);
    },
    note: () => {
      void moveToNotes(repositories, tasks);
    },
    trash: () => {
      void deleteTasksWithUndo(repositories, tasks);
    },
  };
}
