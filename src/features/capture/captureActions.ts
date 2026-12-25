import { addDays, nextMonday } from 'date-fns';
import type { Repositories } from '../../data/repositories';
import {
  askAgainDate,
  memoToNoteBody,
  parseCaptureDate,
  type CaptureEntry,
} from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, ID, Task } from '../../domain/types';
import { parseDateOnly, toDateOnly } from '../../lib/date';
import { showUndoToast } from '../../state/toastStore';
import { deleteTasksWithUndo, reportActionError } from '../tasks/taskActions';

/** 書いたものの題名のボタンの id（編集の窓を閉じたとき、フォーカスを戻すのに使う） */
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
): Promise<{ createdIds: ID[]; failed: CaptureEntry[] }> {
  const createdIds: ID[] = [];
  const failed: CaptureEntry[] = [];
  for (const entry of entries) {
    try {
      const dueDate = parseCaptureDate(entry.title, today);
      const task = await repositories.tasks.create({
        ...entry,
        dueDate,
        undecidedAt: dueDate === null ? new Date().toISOString() : null,
      });
      createdIds.push(task.id);
    } catch (error: unknown) {
      failed.push(entry);
      reportActionError(error, '保存できませんでした。もう一度お試しください');
    }
  }
  return { createdIds, failed };
}

/** 通知に出す名前（1 件なら題名、2 件からは件数） */
function nameOf(tasks: readonly Task[]): string {
  const [first] = tasks;
  return tasks.length === 1 && first ? `「${first.title}」` : `${String(tasks.length)} 件`;
}

/** 決める前（まだ決めていないもの）に戻す変更 */
export function undecidedPatch(task: Task) {
  return {
    dueDate: null,
    undecidedAt: task.undecidedAt ?? null,
    askOn: task.askOn ?? null,
  };
}

/** 期日を決めてふつうのタスクにし、「元に戻す」を出す */
async function decideDate(
  repositories: Repositories,
  tasks: readonly Task[],
  dueDate: DateOnly,
): Promise<void> {
  try {
    for (const task of tasks) {
      await repositories.tasks.update(task.id, { dueDate, undecidedAt: null });
    }
    showUndoToast(`${nameOf(tasks)}を${shortDateLabel(dueDate)}のタスクにしました`, async () => {
      for (const task of tasks) await repositories.tasks.update(task.id, undecidedPatch(task));
    });
  } catch (error: unknown) {
    reportActionError(error, '保存できませんでした。もう一度お試しください');
  }
}

/** 1 週間後に聞く：その日まで「あとで聞く」に置き、その日が来たら、また「まだ決めていないもの」に出す */
async function askLater(
  repositories: Repositories,
  tasks: readonly Task[],
  today: DateOnly,
): Promise<void> {
  const askOn = askAgainDate(today);
  try {
    for (const task of tasks) await repositories.tasks.update(task.id, { askOn });
    showUndoToast(`${nameOf(tasks)}は${shortDateLabel(askOn)}にまた聞きます`, async () => {
      for (const task of tasks) {
        await repositories.tasks.update(task.id, { askOn: task.askOn ?? null });
      }
    });
  } catch (error: unknown) {
    reportActionError(error, '保存できませんでした。もう一度お試しください');
  }
}

/** 同じ題名のノートを作り、メモを本文にする。元のものはゴミ箱へ入れる */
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

/** 書いたものを整理する操作（行のボタンと右クリックで同じ） */
export interface OrganizeActions {
  date: (date: DateOnly) => void;
  later: () => void;
  note: () => void;
  trash: () => void;
}

/** 1 件、または選んだ何件かを、まとめて整理する操作を作る */
export function organizeActions(
  repositories: Repositories,
  tasks: readonly Task[],
  today: DateOnly,
): OrganizeActions {
  return {
    date: (date) => {
      void decideDate(repositories, tasks, date);
    },
    later: () => {
      void askLater(repositories, tasks, today);
    },
    note: () => {
      void moveToNotes(repositories, tasks);
    },
    trash: () => {
      void deleteTasksWithUndo(repositories, tasks);
    },
  };
}

/** 整理のときに選べる日（今日・明日・来週の月曜） */
export function quickDates(today: DateOnly): { label: string; date: DateOnly }[] {
  const base = parseDateOnly(today);
  return [
    { label: '今日', date: today },
    { label: '明日', date: toDateOnly(addDays(base, 1)) },
    { label: '来週', date: toDateOnly(nextMonday(base)) },
  ];
}
