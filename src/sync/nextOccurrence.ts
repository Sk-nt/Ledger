import type { Task } from '../domain/types';
import type { SyncRecord } from './tables';

/*
 * 繰り返しのタスクの次回分は、どの端末で作っても同じ ID になる（2026-12-25）。2 台で別々に作ると、
 * 「最後にそろっていた中身」のない同じ ID の記録が、端末とクラウドの両方にある。どちらかで上書きすると
 * もう一方で直した内容が消えるので、作ったときの中身を推しはかって、比べる元にする
 */

/** 次回分として作ったもの（一緒に写した手順も）か */
export function isNextOccurrence(record: SyncRecord): record is Task {
  return 'recurrenceSourceId' in record && record.recurrenceSourceId != null;
}

/** 作ったまま、手を付けていないか */
function isUntouched(task: Task): boolean {
  return task.deletedAt === null && task.createdAt === task.updatedAt;
}

/**
 * 2 台で別々に作った次回分を比べる元。
 * 日付やステータスは、手を付けていない方（なければ、まだ完了にしていない方）を、作ったときの中身とみなす。
 * 元のタスクから写した項目は、最後にそろっていた元のタスク（source）と同じだったとみなす
 */
export function firstContent(source: Task | undefined, local: Task, cloud: Task): Task {
  const both = [local, cloud];
  const untouched = both.filter(isUntouched);
  const open = both.filter((task) => task.completedAt === null);
  const reference = untouched[0] ?? (open.length === 1 ? open[0] : undefined);
  const base: Task = reference ?? {
    ...cloud,
    // どちらが作ったときのままかは分からない。両方が変えたとみなし、新しく直した方を残す
    statusId: '',
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    recurrence: null,
    dateRule: null,
  };
  const copied = source ?? base;
  // 両方とも手つかずなら、混ぜたものも手つかずのまま（完了を取り消したときに、次回分も消せるように）
  const newer = local.updatedAt >= cloud.updatedAt ? local : cloud;
  return {
    ...base,
    title: copied.title,
    body: copied.body,
    tagIds: copied.tagIds,
    projectId: copied.projectId,
    calendarListId: copied.calendarListId ?? null,
    reminders: copied.reminders ?? null,
    completedAt: null,
    deletedAt: null,
    createdAt: untouched.length === 2 ? newer.createdAt : cloud.createdAt,
  };
}
