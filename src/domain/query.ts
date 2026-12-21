/**
 * ビューの条件（絞り込み・並び替え・グループ化）。画面に依存しない純粋な関数だけを置く。
 */
import { addDays, endOfWeek } from 'date-fns';
import { WEEK_STARTS_ON, toDateOnly } from '../lib/date';
import { isTaskDone } from './task';
import {
  FILTER_OPERATORS,
  GROUP_FIELDS,
  TASK_FIELDS,
  type ColorToken,
  type DateOnly,
  type FilterCondition,
  type FilterOperator,
  type FilterValue,
  type GroupField,
  type Project,
  type SortRule,
  type StatusDef,
  type Tag,
  type Task,
  type TaskField,
} from './types';
import { sortByOrder } from './order';

export interface TaskQuery {
  filters: FilterCondition[];
  sorts: SortRule[];
  groupBy: GroupField | null;
}

export const EMPTY_QUERY: TaskQuery = { filters: [], sorts: [], groupBy: null };

export interface QueryContext {
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  projects: readonly Project[];
  now: Date;
}

// ---------------------------------------------------------------- 項目と演算子

export type FieldKind = 'text' | 'choice' | 'tags' | 'date';

export const FIELD_KINDS: Record<TaskField, FieldKind> = {
  title: 'text',
  status: 'choice',
  project: 'choice',
  tags: 'tags',
  dueDate: 'date',
  startDate: 'date',
  createdAt: 'date',
  updatedAt: 'date',
  completedAt: 'date',
};

export const OPERATORS_BY_KIND: Record<FieldKind, readonly FilterOperator[]> = {
  text: ['contains', 'notContains', 'isEmpty', 'isNotEmpty'],
  choice: ['is', 'isNot', 'isEmpty', 'isNotEmpty'],
  tags: ['contains', 'notContains', 'isEmpty', 'isNotEmpty'],
  date: ['is', 'before', 'after', 'onOrBefore', 'onOrAfter', 'isEmpty', 'isNotEmpty'],
};

/** 値を使わない演算子 */
export function isValuelessOperator(operator: FilterOperator): boolean {
  return operator === 'isEmpty' || operator === 'isNotEmpty';
}

/** 日付の条件で使える「今日から数えた日」 */
export const RELATIVE_DATES = {
  '@yesterday': -1,
  '@today': 0,
  '@tomorrow': 1,
  '@in7days': 7,
} as const;
export type RelativeDate = keyof typeof RELATIVE_DATES;

export function isRelativeDate(value: string): value is RelativeDate {
  return Object.hasOwn(RELATIVE_DATES, value);
}

/** 条件の日付（'YYYY-MM-DD' か '@today' など）を実際の日付にする。読めなければ null */
export function resolveDateValue(value: string, now: Date): DateOnly | null {
  if (isRelativeDate(value)) return toDateOnly(addDays(now, RELATIVE_DATES[value]));
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function valuesOf(value: FilterValue): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === 'string' && value !== '' ? [value] : [];
}

function textOf(value: FilterValue): string {
  return typeof value === 'string' ? value : '';
}

function choiceOf(task: Task, field: TaskField): string | null {
  switch (field) {
    case 'status':
      return task.statusId;
    case 'project':
      return task.projectId;
    default:
      return null;
  }
}

function dateOf(task: Task, field: TaskField): DateOnly | null {
  switch (field) {
    case 'dueDate':
      return task.dueDate;
    case 'startDate':
      return task.startDate;
    case 'createdAt':
      return toDateOnly(new Date(task.createdAt));
    case 'updatedAt':
      return toDateOnly(new Date(task.updatedAt));
    case 'completedAt':
      return task.completedAt === null ? null : toDateOnly(new Date(task.completedAt));
    default:
      return null;
  }
}

function normalizeText(value: string): string {
  return value.trim().toLocaleLowerCase('ja');
}

// ---------------------------------------------------------------- 絞り込み

/**
 * 1 つの条件に合うか。値がまだ入っていない条件は「すべてに合う」として扱う
 * （条件を追加した直後に一覧が空にならないように）。
 */
export function matchesCondition(
  task: Task,
  condition: FilterCondition,
  ctx: QueryContext,
): boolean {
  const { field, operator, value } = condition;
  switch (FIELD_KINDS[field]) {
    case 'text': {
      const title = normalizeText(task.title);
      const query = normalizeText(textOf(value));
      if (operator === 'isEmpty') return title === '';
      if (operator === 'isNotEmpty') return title !== '';
      if (query === '') return true;
      const found = title.includes(query);
      return operator === 'notContains' ? !found : found;
    }
    case 'choice': {
      const current = choiceOf(task, field);
      if (operator === 'isEmpty') return current === null;
      if (operator === 'isNotEmpty') return current !== null;
      const values = valuesOf(value);
      if (values.length === 0) return true;
      const found = current !== null && values.includes(current);
      return operator === 'isNot' ? !found : found;
    }
    case 'tags': {
      if (operator === 'isEmpty') return task.tagIds.length === 0;
      if (operator === 'isNotEmpty') return task.tagIds.length > 0;
      const values = valuesOf(value);
      if (values.length === 0) return true;
      const found = task.tagIds.some((id) => values.includes(id));
      return operator === 'notContains' ? !found : found;
    }
    case 'date': {
      const current = dateOf(task, field);
      if (operator === 'isEmpty') return current === null;
      if (operator === 'isNotEmpty') return current !== null;
      const target = resolveDateValue(textOf(value), ctx.now);
      if (target === null) return true;
      if (current === null) return false;
      switch (operator) {
        case 'is':
          return current === target;
        case 'before':
          return current < target;
        case 'after':
          return current > target;
        case 'onOrBefore':
          return current <= target;
        case 'onOrAfter':
          return current >= target;
        default:
          return true;
      }
    }
  }
}

/** すべての条件に合うタスクだけを残す（AND） */
export function filterTasks(
  tasks: readonly Task[],
  filters: readonly FilterCondition[],
  ctx: QueryContext,
): Task[] {
  return tasks.filter((task) => filters.every((f) => matchesCondition(task, f, ctx)));
}

// ---------------------------------------------------------------- 並び替え

function sortKeyOf(task: Task, field: TaskField, ctx: QueryContext): string | number | null {
  switch (field) {
    case 'title':
      return task.title === '' ? null : task.title;
    case 'status':
      return ctx.statuses.find((s) => s.id === task.statusId)?.order ?? null;
    case 'dueDate':
      // 日付だけの期日は、その日の終わりとして扱う
      return task.dueDate === null ? null : `${task.dueDate}T${task.dueTime ?? '24:00'}`;
    case 'startDate':
      return task.startDate === null ? null : `${task.startDate}T${task.startTime ?? '00:00'}`;
    case 'tags': {
      const names = task.tagIds
        .map((id) => ctx.tags.find((t) => t.id === id)?.name)
        .filter((name): name is string => name !== undefined)
        .sort((a, b) => a.localeCompare(b, 'ja'));
      return names[0] ?? null;
    }
    case 'project':
      return ctx.projects.find((p) => p.id === task.projectId)?.name ?? null;
    case 'createdAt':
      return task.createdAt;
    case 'updatedAt':
      return task.updatedAt;
    case 'completedAt':
      return task.completedAt;
  }
}

function compareKeys(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'ja');
}

/** 並び替えの比較。空の値は向きにかかわらず最後。同じなら元の並び順（order） */
function compareTasks(a: Task, b: Task, sorts: readonly SortRule[], ctx: QueryContext): number {
  for (const sort of sorts) {
    const keyA = sortKeyOf(a, sort.field, ctx);
    const keyB = sortKeyOf(b, sort.field, ctx);
    if (keyA === null && keyB === null) continue;
    if (keyA === null) return 1;
    if (keyB === null) return -1;
    const result = compareKeys(keyA, keyB);
    if (result !== 0) return sort.direction === 'asc' ? result : -result;
  }
  return a.order - b.order;
}

export function sortTasks(
  tasks: readonly Task[],
  sorts: readonly SortRule[],
  ctx: QueryContext,
): Task[] {
  return [...tasks].sort((a, b) => compareTasks(a, b, sorts, ctx));
}

// ---------------------------------------------------------------- グループ化

export interface TaskGroup {
  key: string;
  label: string;
  color: ColorToken | null;
  tasks: Task[];
}

/** 期日のまとまり（週の始まりは日曜日） */
export function dueBucketOf(task: Task, statuses: readonly StatusDef[], now: Date): string {
  if (task.dueDate === null) return 'none';
  const today = toDateOnly(now);
  if (task.dueDate < today) return isTaskDone(task, statuses) ? 'past' : 'overdue';
  if (task.dueDate === today) return 'today';
  if (task.dueDate === toDateOnly(addDays(now, 1))) return 'tomorrow';
  if (task.dueDate <= toDateOnly(endOfWeek(now, { weekStartsOn: WEEK_STARTS_ON }))) {
    return 'thisWeek';
  }
  return 'later';
}

const DUE_BUCKETS: { key: string; label: string; color: ColorToken | null }[] = [
  { key: 'overdue', label: '期限切れ', color: 'red' },
  { key: 'past', label: '過去（完了済み）', color: 'gray' },
  { key: 'today', label: '今日', color: 'orange' },
  { key: 'tomorrow', label: '明日', color: 'yellow' },
  { key: 'thisWeek', label: '今週', color: 'blue' },
  { key: 'later', label: '来週以降', color: 'purple' },
  { key: 'none', label: '期日なし', color: null },
];

/**
 * グループに分ける（グループ内の順番は渡された順のまま）。タスクのないグループは出さない。
 * タグでまとめると、複数のタグが付いたタスクはそれぞれのグループに出る。
 */
export function groupTasks(
  tasks: readonly Task[],
  groupBy: GroupField,
  ctx: QueryContext,
): TaskGroup[] {
  const groups: TaskGroup[] = [];
  const add = (
    key: string,
    label: string,
    color: ColorToken | null,
    match: (t: Task) => boolean,
  ) => {
    const matched = tasks.filter(match);
    if (matched.length > 0) groups.push({ key, label, color, tasks: matched });
  };

  switch (groupBy) {
    case 'status':
      for (const status of sortByOrder(ctx.statuses)) {
        add(status.id, status.name, status.color, (t) => t.statusId === status.id);
      }
      break;
    case 'project':
      for (const project of sortByOrder(ctx.projects)) {
        const label = project.icon === '' ? project.name : `${project.icon} ${project.name}`;
        add(project.id, label, project.color, (t) => t.projectId === project.id);
      }
      add('none', 'プロジェクトなし', null, (t) => t.projectId === null);
      break;
    case 'tag':
      for (const tag of [...ctx.tags].sort((a, b) => a.name.localeCompare(b.name, 'ja'))) {
        add(tag.id, tag.name, tag.color, (t) => t.tagIds.includes(tag.id));
      }
      add(
        'none',
        'タグなし',
        null,
        (t) => !t.tagIds.some((id) => ctx.tags.some((tag) => tag.id === id)),
      );
      break;
    case 'dueDate':
      for (const bucket of DUE_BUCKETS) {
        add(
          bucket.key,
          bucket.label,
          bucket.color,
          (t) => dueBucketOf(t, ctx.statuses, ctx.now) === bucket.key,
        );
      }
      break;
  }
  return groups;
}

// ---------------------------------------------------------------- まとめて適用

export interface QueryResult {
  /** 絞り込み・並び替えをした結果 */
  tasks: Task[];
  /** グループ化しないときは null */
  groups: TaskGroup[] | null;
}

export function applyQuery(
  tasks: readonly Task[],
  query: TaskQuery,
  ctx: QueryContext,
): QueryResult {
  const sorted = sortTasks(filterTasks(tasks, query.filters, ctx), query.sorts, ctx);
  return {
    tasks: sorted,
    groups: query.groupBy === null ? null : groupTasks(sorted, query.groupBy, ctx),
  };
}

// ---------------------------------------------------------------- 保存された値の検証

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFilterValue(value: unknown): FilterValue {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  return null;
}

/** 保存されていた条件を検証する。形の合わないものは捨てる（壊れたデータで画面が止まらないように） */
export function parseTaskQuery(value: unknown): TaskQuery {
  if (!isRecord(value)) return EMPTY_QUERY;
  const filters: FilterCondition[] = [];
  for (const item of Array.isArray(value.filters) ? value.filters : []) {
    if (!isRecord(item)) continue;
    const field = TASK_FIELDS.find((f) => f === item.field);
    const operator = FILTER_OPERATORS.find((o) => o === item.operator);
    if (!field || !operator || typeof item.id !== 'string') continue;
    if (!OPERATORS_BY_KIND[FIELD_KINDS[field]].includes(operator)) continue;
    filters.push({ id: item.id, field, operator, value: parseFilterValue(item.value) });
  }
  const sorts: SortRule[] = [];
  for (const item of Array.isArray(value.sorts) ? value.sorts : []) {
    if (!isRecord(item)) continue;
    const field = TASK_FIELDS.find((f) => f === item.field);
    const direction = item.direction === 'asc' || item.direction === 'desc' ? item.direction : null;
    if (!field || !direction || sorts.some((s) => s.field === field)) continue;
    sorts.push({ field, direction });
  }
  const groupBy = GROUP_FIELDS.find((g) => g === value.groupBy) ?? null;
  return { filters, sorts, groupBy };
}
