import type { FieldKind, RelativeDate } from '../../../domain/query';
import type { FilterOperator, GroupField, TaskField } from '../../../domain/types';

/** フィルター・並び替えに使える項目 */
export const QUERY_FIELDS: readonly TaskField[] = [
  'title',
  'status',
  'tags',
  'project',
  'dueDate',
  'startDate',
  'createdAt',
  'updatedAt',
  'completedAt',
];

/** グループ化に使える項目 */
export const GROUP_OPTIONS: readonly { value: GroupField; label: string }[] = [
  { value: 'status', label: 'ステータス' },
  { value: 'tag', label: 'タグ' },
  { value: 'project', label: 'プロジェクト' },
  { value: 'dueDate', label: '期日' },
];

export const OPERATOR_LABELS: Record<FieldKind, Partial<Record<FilterOperator, string>>> = {
  text: {
    contains: 'を含む',
    notContains: 'を含まない',
    isEmpty: 'が空',
    isNotEmpty: 'が空ではない',
  },
  choice: {
    is: 'がいずれか',
    isNot: 'がいずれでもない',
    isEmpty: 'が未設定',
    isNotEmpty: 'が設定済み',
  },
  tags: {
    contains: 'にいずれかを含む',
    notContains: 'にいずれも含まない',
    isEmpty: 'がない',
    isNotEmpty: 'がある',
  },
  date: {
    is: 'が次の日',
    before: 'が次の日より前',
    after: 'が次の日より後',
    onOrBefore: 'が次の日以前',
    onOrAfter: 'が次の日以降',
    isEmpty: 'が未設定',
    isNotEmpty: 'が設定済み',
  },
};

export const RELATIVE_DATE_LABELS: Record<RelativeDate, string> = {
  '@yesterday': '昨日',
  '@today': '今日',
  '@tomorrow': '明日',
  '@in7days': '7日後',
};
