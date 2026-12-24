import * as Popover from '@radix-ui/react-popover';
import {
  FunnelIcon as ListFilter,
  PlusIcon as Plus,
  TrashIcon as Trash,
  XIcon as X,
} from '../../../components/icons';
import { useId, type ReactNode } from 'react';
import { Button } from '../../../components/ui/Button';
import { COLUMN_LABELS } from '../../../domain/columns';
import {
  FIELD_KINDS,
  OPERATORS_BY_KIND,
  RELATIVE_DATES,
  isRelativeDate,
  isValuelessOperator,
} from '../../../domain/query';
import {
  type FilterCondition,
  type FilterOperator,
  type FilterValue,
  type Project,
  type StatusDef,
  type Tag,
  type TaskField,
} from '../../../domain/types';
import { createId } from '../../../lib/id';
import { CLOSE_BUTTON_CLASS, REMOVE_ROW_BUTTON_CLASS } from './queryButtonClasses';
import { choicesFor } from './queryChoices';
import { OPERATOR_LABELS, QUERY_FIELDS, RELATIVE_DATE_LABELS } from './queryLabels';

const controlClass = 'min-h-8 rounded-md border border-line bg-paper-raised px-2 text-sm text-ink';

function defaultValue(field: TaskField, operator: FilterOperator): FilterValue {
  if (isValuelessOperator(operator)) return null;
  switch (FIELD_KINDS[field]) {
    case 'text':
      return '';
    case 'choice':
    case 'tags':
      return [];
    case 'date':
      return '@today';
  }
}

function newCondition(field: TaskField = 'title'): FilterCondition {
  const operator = OPERATORS_BY_KIND[FIELD_KINDS[field]][0] ?? 'is';
  return { id: createId(), field, operator, value: defaultValue(field, operator) };
}

function ValueEditor({
  condition,
  label,
  statuses,
  tags,
  projects,
  onChange,
}: {
  condition: FilterCondition;
  label: string;
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  projects: readonly Project[];
  onChange: (value: FilterValue) => void;
}) {
  const { field, value } = condition;
  const kind = FIELD_KINDS[field];

  if (kind === 'text') {
    return (
      <input
        value={typeof value === 'string' ? value : ''}
        aria-label={label}
        placeholder="文字を入力"
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={`${controlClass} min-w-0 flex-1`}
      />
    );
  }

  if (kind === 'date') {
    const text = typeof value === 'string' ? value : '';
    const mode = isRelativeDate(text) ? text : 'custom';
    return (
      <div className="flex flex-1 flex-wrap gap-1.5">
        <select
          value={mode}
          aria-label={label}
          onChange={(event) => {
            const next = event.target.value;
            onChange(next === 'custom' ? '' : next);
          }}
          className={controlClass}
        >
          {Object.keys(RELATIVE_DATES).map((key) =>
            isRelativeDate(key) ? (
              <option key={key} value={key}>
                {RELATIVE_DATE_LABELS[key]}
              </option>
            ) : null,
          )}
          <option value="custom">日付を指定</option>
        </select>
        {mode === 'custom' && (
          <input
            type="date"
            value={text}
            aria-label={`${label}（日付）`}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            className={controlClass}
          />
        )}
      </div>
    );
  }

  const selected = Array.isArray(value) ? value : [];
  const choices = choicesFor(field, statuses, tags, projects);
  return (
    <fieldset className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
      <legend className="sr-only">{label}</legend>
      {choices.length === 0 && <span className="text-xs text-ink-muted">選べる値がありません</span>}
      {choices.map((choice) => (
        <label key={choice.value} className="inline-flex min-h-8 items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={selected.includes(choice.value)}
            onChange={(event) => {
              onChange(
                event.target.checked
                  ? [...selected, choice.value]
                  : selected.filter((v) => v !== choice.value),
              );
            }}
            className="size-4 accent-ai"
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
}

/** 詳細なフィルター（項目・判定・値を自由に組み合わせる。すべての条件に合うタスクだけを表示） */
export function FilterMenu({
  filters,
  statuses,
  tags,
  projects,
  onChange,
  compact,
}: {
  filters: readonly FilterCondition[];
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  projects: readonly Project[];
  onChange: (filters: FilterCondition[]) => void;
  /** 狭い幅のとき：ステータスなどの選択も、この欄の上に入れる */
  compact?: {
    quick: ReactNode;
    /** ボタンで選んだものも含む、条件の数 */
    count: number;
    onClear: () => void;
  };
}) {
  const headingId = useId();
  const name = compact ? 'フィルター' : '詳細なフィルター';
  const count = compact ? compact.count : filters.length;

  function update(id: string, patch: Partial<FilterCondition>) {
    onChange(filters.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  return (
    <Popover.Root>
      {/* アイコンだけのボタン。条件の数を横に小さく出す。名前は中身の文字から決める
          （aria-label にすると、見えている数字と名前が食い違うと判定される） */}
      <Popover.Trigger asChild>
        <Button
          variant={count > 0 ? 'primary' : 'secondary'}
          title={name}
          className="shrink-0 px-2.5"
        >
          <ListFilter aria-hidden="true" className="size-4" />
          <span className="sr-only">{name}</span>
          {count > 0 && (
            <span className="text-xs tabular-nums">
              <span className="sr-only">（</span>
              {count}
              <span className="sr-only">）</span>
            </span>
          )}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-labelledby={headingId}
          className="z-30 w-[min(40rem,calc(100vw-1.5rem))] max-h-(--radix-popover-content-available-height) space-y-3 overflow-y-auto rounded-lg bg-paper-raised p-3 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <div className="flex items-center justify-between gap-2">
            <p id={headingId} className="text-xs font-medium text-ink-muted">
              {name}（すべての条件に合うタスクを表示）
            </p>
            <Popover.Close aria-label="フィルターの設定を閉じる" className={CLOSE_BUTTON_CLASS}>
              <X aria-hidden="true" className="size-4" />
            </Popover.Close>
          </div>
          {compact?.quick}
          {!compact && filters.length === 0 && (
            <p className="text-sm text-ink-muted">条件はまだありません。</p>
          )}
          <ol className="space-y-2.5">
            {filters.map((condition, index) => {
              const n = String(index + 1);
              const kind = FIELD_KINDS[condition.field];
              return (
                <li
                  key={condition.id}
                  className="flex flex-wrap items-start gap-1.5 border-b border-line/60 pb-2.5 last:border-0"
                >
                  <select
                    value={condition.field}
                    aria-label={`条件 ${n} の項目`}
                    onChange={(event) => {
                      const field = QUERY_FIELDS.find((f) => f === event.target.value);
                      if (field)
                        onChange(
                          filters.map((f) =>
                            f.id === condition.id ? { ...newCondition(field), id: f.id } : f,
                          ),
                        );
                    }}
                    className={controlClass}
                  >
                    {QUERY_FIELDS.map((field) => (
                      <option key={field} value={field}>
                        {COLUMN_LABELS[field]}
                      </option>
                    ))}
                  </select>
                  <select
                    value={condition.operator}
                    aria-label={`条件 ${n} の判定`}
                    onChange={(event) => {
                      const operator = OPERATORS_BY_KIND[kind].find(
                        (o) => o === event.target.value,
                      );
                      if (!operator) return;
                      const keepValue =
                        isValuelessOperator(operator) === isValuelessOperator(condition.operator);
                      update(condition.id, {
                        operator,
                        value: keepValue
                          ? condition.value
                          : defaultValue(condition.field, operator),
                      });
                    }}
                    className={controlClass}
                  >
                    {OPERATORS_BY_KIND[kind].map((operator) => (
                      <option key={operator} value={operator}>
                        {OPERATOR_LABELS[kind][operator]}
                      </option>
                    ))}
                  </select>
                  {!isValuelessOperator(condition.operator) && (
                    <ValueEditor
                      condition={condition}
                      label={`条件 ${n} の値`}
                      statuses={statuses}
                      tags={tags}
                      projects={projects}
                      onChange={(value) => {
                        update(condition.id, { value });
                      }}
                    />
                  )}
                  <button
                    type="button"
                    aria-label={`条件 ${n} を削除`}
                    onClick={() => {
                      onChange(filters.filter((f) => f.id !== condition.id));
                    }}
                    title="この条件を削除"
                    className={REMOVE_ROW_BUTTON_CLASS}
                  >
                    <Trash aria-hidden="true" className="size-4" />
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                onChange([...filters, newCondition()]);
              }}
            >
              <Plus aria-hidden="true" className="size-4" />
              条件を追加
            </Button>
            {count > 0 && (
              <Button
                variant="ghost"
                onClick={() => {
                  if (compact) compact.onClear();
                  else onChange([]);
                }}
              >
                すべて削除
              </Button>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
