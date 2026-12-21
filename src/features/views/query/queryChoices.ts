import { sortByOrder } from '../../../domain/order';
import {
  type FilterCondition,
  type Project,
  type StatusDef,
  type Tag,
  type TaskField,
} from '../../../domain/types';
import { projectLabel } from '../../../domain/projects';

export interface Choice {
  value: string;
  label: string;
}

/** 選んで絞り込む項目の、選べる値 */
export function choicesFor(
  field: TaskField,
  statuses: readonly StatusDef[],
  tags: readonly Tag[],
  projects: readonly Project[],
): Choice[] {
  switch (field) {
    case 'status':
      return sortByOrder(statuses).map((s) => ({ value: s.id, label: s.name }));
    case 'tags':
      return [...tags]
        .sort((a, b) => a.name.localeCompare(b.name, 'ja'))
        .map((t) => ({ value: t.id, label: t.name }));
    case 'project':
      // アーカイブしたプロジェクトも選べるようにする（後ろに回す）
      return sortByOrder(projects)
        .sort((a, b) => Number(a.archived) - Number(b.archived))
        .map((p) => ({
          value: p.id,
          label: `${projectLabel(p)}${p.archived ? '（アーカイブ）' : ''}`,
        }));
    default:
      return [];
  }
}

/**
 * フィルターの 1 行目のボタン（ステータス・プロジェクト・タグ）。
 * 選んだ値は、決まった id の条件としてビューの条件に入れる（詳細なフィルターの条件とは別に扱う）
 */
export const QUICK_FILTERS = [
  { field: 'status', label: 'ステータス', operator: 'is' },
  { field: 'project', label: 'プロジェクト', operator: 'is' },
  { field: 'tags', label: 'タグ', operator: 'contains' },
] as const satisfies readonly {
  field: TaskField;
  label: string;
  operator: FilterCondition['operator'];
}[];

export type QuickFilterField = (typeof QUICK_FILTERS)[number]['field'];

const QUICK_PREFIX = 'quick:';

export function quickFilterId(field: QuickFilterField): string {
  return `${QUICK_PREFIX}${field}`;
}

/** ボタンで選んだ条件か（詳細なフィルターの欄には出さない） */
export function isQuickFilter(condition: FilterCondition): boolean {
  return condition.id.startsWith(QUICK_PREFIX);
}

/** ボタンで選んでいる値 */
export function quickValues(
  filters: readonly FilterCondition[],
  field: QuickFilterField,
): readonly string[] {
  const found = filters.find((f) => f.id === quickFilterId(field));
  return found && Array.isArray(found.value) ? found.value : [];
}

/** ボタンで選んだ値を条件に反映する（空なら条件ごと外す） */
export function withQuickValues(
  filters: readonly FilterCondition[],
  field: QuickFilterField,
  values: readonly string[],
): FilterCondition[] {
  const id = quickFilterId(field);
  const rest = filters.filter((f) => f.id !== id);
  if (values.length === 0) return rest;
  const quick = QUICK_FILTERS.find((q) => q.field === field);
  return [...rest, { id, field, operator: quick?.operator ?? 'is', value: [...values] }];
}
