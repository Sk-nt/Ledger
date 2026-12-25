import { mergeDefined } from '../lib/object';
import { DomainError } from './errors';
import { validateDateRule } from './dateRule';
import { validateRecurrence } from './recurrence';
import { sortByOrder } from './order';
import {
  type ColorValue,
  type DateOnly,
  type DateRule,
  type ID,
  type Recurrence,
  type StatusCategory,
  type StatusDef,
  type Task,
  type TimeOfDay,
  type Timestamp,
} from './types';
import { MAX_TITLE_LENGTH, isDateOnly, isTimeOfDay } from './validation';
import { normalizeReminders } from './reminderList';

/** 利用者が編集できるタスクの項目 */
export type TaskEditableFields = Pick<
  Task,
  | 'title'
  | 'statusId'
  | 'dueDate'
  | 'dueTime'
  | 'startDate'
  | 'startTime'
  | 'tagIds'
  | 'projectId'
  | 'parentId'
  | 'body'
  | 'order'
  | 'recurrence'
  | 'dateRule'
  | 'inbox'
  | 'color'
  | 'calendarListId'
  | 'reminders'
  | 'undecidedAt'
  | 'askOn'
>;

/** 部分更新。undefined の項目は変更しない。null は「値を消す」 */
export type TaskPatch = Partial<TaskEditableFields>;

export interface NewTaskInput {
  title: string;
  /** 省略すると、カテゴリ「未着手」の先頭のステータスになる */
  statusId?: ID;
  dueDate?: DateOnly | null;
  dueTime?: TimeOfDay | null;
  startDate?: DateOnly | null;
  startTime?: TimeOfDay | null;
  tagIds?: ID[];
  projectId?: ID | null;
  parentId?: ID | null;
  body?: string;
  recurrence?: Recurrence | null;
  /** 日付のルール（式など） */
  dateRule?: DateRule | null;
  /** 繰り返しで作るときの、元（前回）のタスク */
  recurrenceSourceId?: ID | null;
  /** Inbox に入れる（まだ仕分けていない） */
  inbox?: boolean;
  /** タスクだけの色（省略するとプロジェクトの色） */
  color?: ColorValue | null;
  /** カレンダーのリスト（省略するとメイン） */
  calendarListId?: ID | null;
  /** リマインド（省略すると設定の既定） */
  reminders?: number[] | null;
  /** Inbox で書いて、いつやるかをまだ決めていない（期日があれば無視する） */
  undecidedAt?: Timestamp | null;
  /** Inbox で、次に聞く日（undecidedAt がなければ無視する） */
  askOn?: DateOnly | null;
}

export interface BuildTaskContext {
  id: ID;
  now: Timestamp;
  order: number;
  statuses: readonly StatusDef[];
}

function requireStatus(statuses: readonly StatusDef[], statusId: ID): StatusDef {
  const status = statuses.find((s) => s.id === statusId);
  if (!status) {
    throw new DomainError('not-found', 'ステータスが見つかりません');
  }
  return status;
}

/** 新しいタスクの既定のステータス：カテゴリ「未着手」の先頭。なければ並び順の先頭 */
export function defaultStatusId(statuses: readonly StatusDef[]): ID {
  const sorted = sortByOrder(statuses);
  const status = sorted.find((s) => s.category === 'todo') ?? sorted[0];
  if (!status) {
    throw new DomainError('not-found', 'ステータスがありません');
  }
  return status.id;
}

/**
 * ステータスが変わったときの completedAt を決める。
 * 完了カテゴリに入ったら今の時刻、完了のままなら元の時刻を保ち、完了から外れたら消す。
 */
export function resolveCompletedAt(
  previous: Timestamp | null,
  previousCategory: StatusCategory | undefined,
  nextCategory: StatusCategory,
  now: Timestamp,
): Timestamp | null {
  if (nextCategory !== 'done') return null;
  if (previousCategory === 'done' && previous !== null) return previous;
  return now;
}

/** 項目の形式を検証し、正規化する（前後の空白を除く、日付がなければ時刻も消す、など） */
function normalizeTaskFields(fields: TaskEditableFields): TaskEditableFields {
  const title = fields.title.trim();
  if (title.length > MAX_TITLE_LENGTH) {
    throw new DomainError(
      'validation',
      `タイトルは${String(MAX_TITLE_LENGTH)}文字以内で入力してください`,
    );
  }
  for (const date of [fields.dueDate, fields.startDate, fields.askOn ?? null]) {
    if (date !== null && !isDateOnly(date)) {
      throw new DomainError('validation', '日付の形式が正しくありません');
    }
  }
  for (const time of [fields.dueTime, fields.startTime]) {
    if (time !== null && !isTimeOfDay(time)) {
      throw new DomainError('validation', '時刻の形式が正しくありません');
    }
  }
  if (!Number.isFinite(fields.order)) {
    throw new DomainError('validation', '並び順の値が正しくありません');
  }
  // 期日があれば、いつやるかは決まっている（どの画面で期日を付けても、Inbox の画面に隠れたままにしない）
  const undecidedAt = fields.dueDate === null ? (fields.undecidedAt ?? null) : null;
  return {
    ...fields,
    title,
    dueTime: fields.dueDate === null ? null : fields.dueTime,
    startTime: fields.startDate === null ? null : fields.startTime,
    tagIds: [...new Set(fields.tagIds)],
    // 繰り返しは期日から次回を計算するので、期日がなければ外す
    recurrence:
      fields.dueDate === null || fields.recurrence === null || fields.dateRule != null
        ? null
        : validateRecurrence(fields.recurrence),
    // 日付のルールも期日から次回を決めるので、期日がなければ外す（ふつうの繰り返しより優先）
    dateRule:
      fields.dueDate === null || fields.dateRule == null ? null : validateDateRule(fields.dateRule),
    reminders: normalizeReminders(fields.reminders),
    undecidedAt,
    askOn: undecidedAt === null ? null : (fields.askOn ?? null),
  };
}

/** 入力から新しいタスクを組み立てる（保存はしない） */
export function buildTask(input: NewTaskInput, context: BuildTaskContext): Task {
  const statusId = input.statusId ?? defaultStatusId(context.statuses);
  const status = requireStatus(context.statuses, statusId);
  const fields = normalizeTaskFields({
    title: input.title,
    statusId,
    dueDate: input.dueDate ?? null,
    dueTime: input.dueTime ?? null,
    startDate: input.startDate ?? null,
    startTime: input.startTime ?? null,
    tagIds: input.tagIds ?? [],
    projectId: input.projectId ?? null,
    parentId: input.parentId ?? null,
    body: input.body ?? '',
    order: context.order,
    recurrence: input.recurrence ?? null,
    dateRule: input.dateRule ?? null,
    inbox: input.inbox ?? false,
    color: input.color ?? null,
    calendarListId: input.calendarListId ?? null,
    reminders: input.reminders ?? null,
    undecidedAt: input.undecidedAt ?? null,
    askOn: input.askOn ?? null,
  });
  return {
    id: context.id,
    ...fields,
    colorFollows: fields.color === null,
    createdAt: context.now,
    updatedAt: context.now,
    completedAt: status.category === 'done' ? context.now : null,
    deletedAt: null,
    recurrenceSourceId: input.recurrenceSourceId ?? null,
  };
}

function editableFieldsOf(task: Task): TaskEditableFields {
  return {
    title: task.title,
    statusId: task.statusId,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    startDate: task.startDate,
    startTime: task.startTime,
    tagIds: task.tagIds,
    projectId: task.projectId,
    parentId: task.parentId,
    body: task.body,
    order: task.order,
    recurrence: task.recurrence,
    dateRule: task.dateRule ?? null,
    inbox: task.inbox,
    color: task.color,
    calendarListId: task.calendarListId ?? null,
    reminders: task.reminders ?? null,
    undecidedAt: task.undecidedAt ?? null,
    askOn: task.askOn ?? null,
  };
}

/** タスクに部分更新を当てた新しいタスクを返す（保存はしない。親子関係の検証は呼び出し側で行う） */
export function applyTaskPatch(
  task: Task,
  patch: TaskPatch,
  statuses: readonly StatusDef[],
  now: Timestamp,
): Task {
  const fields = normalizeTaskFields(mergeDefined(editableFieldsOf(task), patch));
  const nextStatus = requireStatus(statuses, fields.statusId);
  const previousCategory = statuses.find((s) => s.id === task.statusId)?.category;
  return {
    ...task,
    ...fields,
    // 色を選ばない形に戻したら、プロジェクトの色に合わせる
    ...(patch.color === undefined ? {} : { colorFollows: patch.color === null }),
    completedAt: resolveCompletedAt(task.completedAt, previousCategory, nextStatus.category, now),
    updatedAt: now,
  };
}

/** タスクが完了しているか（ステータスのカテゴリで判定） */
export function isTaskDone(task: Task, statuses: readonly StatusDef[]): boolean {
  return statuses.find((s) => s.id === task.statusId)?.category === 'done';
}
