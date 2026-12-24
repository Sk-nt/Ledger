import * as Popover from '@radix-ui/react-popover';
import {
  ArrowDownIcon as ArrowDown,
  ArrowUpDownIcon as ArrowUpDown,
  ArrowUpIcon as ArrowUp,
  CaretDownIcon as ChevronDown,
  XIcon as X,
} from '../../../components/icons';
import { useId, useState } from 'react';
import type {
  FilterCondition,
  Project,
  SortDirection,
  SortRule,
  StatusDef,
  Tag,
  TaskField,
} from '../../../domain/types';
import { Button } from '../../../components/ui/Button';
import { cx } from '../../../lib/cx';
import { FilterMenu } from './FilterMenu';
import { CLEAR_ROW_BUTTON_CLASS, CLOSE_BUTTON_CLASS } from './queryButtonClasses';
import {
  QUICK_FILTERS,
  choicesFor,
  isQuickFilter,
  quickValues,
  withQuickValues,
  type QuickFilterField,
} from './queryChoices';

const ROW_LABEL_CLASS = 'w-16 shrink-0 text-xs font-semibold text-ink';
const CHIP_BASE =
  'inline-flex min-h-9 items-center gap-1.5 border text-sm transition-colors focus-visible:z-10';
const CHIP_ON = 'border-transparent bg-ai-fill font-medium text-on-ai-fill hover:bg-ai-fill-hover';
const CHIP_OFF = 'border-line bg-paper-raised text-ink hover:bg-paper-sunken';

interface Sources {
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  projects: readonly Project[];
}

/** 1 つの項目の、選べる値のチェックの一覧 */
function QuickChoices({
  field,
  legend,
  filters,
  sources,
  onChange,
  inline = false,
}: {
  field: QuickFilterField;
  legend: string;
  filters: readonly FilterCondition[];
  sources: Sources;
  onChange: (filters: FilterCondition[]) => void;
  /** 項目の名前を見せて、値を横に並べる（狭い幅の、まとめた欄の中） */
  inline?: boolean;
}) {
  const choices = choicesFor(field, sources.statuses, sources.tags, sources.projects);
  const selected = quickValues(filters, field);
  if (choices.length === 0) {
    return inline ? null : (
      <p className="px-1 py-1.5 text-sm text-ink-muted">選べる値がありません</p>
    );
  }
  return (
    <fieldset className={cx(inline && 'flex flex-wrap gap-x-2')}>
      <legend className={inline ? 'mb-1 text-xs font-semibold text-ink' : 'sr-only'}>
        {legend}
      </legend>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className="flex min-h-8 max-w-full cursor-pointer items-center gap-2 rounded px-1.5 text-sm text-ink hover:bg-paper-sunken"
        >
          <input
            type="checkbox"
            checked={selected.includes(choice.value)}
            onChange={(event) => {
              onChange(
                withQuickValues(
                  filters,
                  field,
                  event.target.checked
                    ? [...selected, choice.value]
                    : selected.filter((v) => v !== choice.value),
                ),
              );
            }}
            className="size-4 shrink-0 accent-ai"
          />
          <span className="min-w-0 flex-1 truncate">{choice.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** ステータスなどのボタン 1 つ。押すと、選べる値のチェックの一覧を出す */
function QuickFilterButton({
  field,
  label,
  filters,
  sources,
  onChange,
  className,
}: {
  field: QuickFilterField;
  label: string;
  filters: readonly FilterCondition[];
  sources: Sources;
  onChange: (filters: FilterCondition[]) => void;
  className?: string | undefined;
}) {
  const headingId = useId();
  const choices = choicesFor(field, sources.statuses, sources.tags, sources.projects);
  const selected = quickValues(filters, field);
  const first = choices.find((c) => c.value === selected[0]);
  const text =
    selected.length === 0
      ? label
      : selected.length === 1 && first
        ? `${label}：${first.label}`
        : `${label}（${String(selected.length)}）`;

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cx(
            CHIP_BASE,
            'max-w-60 rounded-md px-3',
            selected.length > 0 ? CHIP_ON : CHIP_OFF,
            className,
          )}
        >
          <span className="truncate">{text}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-labelledby={headingId}
          className="z-30 max-h-80 w-64 overflow-y-auto rounded-lg bg-paper-raised p-2 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <div className="mb-1 flex items-center justify-between gap-2 pl-1">
            <p id={headingId} className="text-xs font-medium text-ink-muted">
              {label}で絞り込む
            </p>
            <Popover.Close aria-label={`${label}の選択を閉じる`} className={CLOSE_BUTTON_CLASS}>
              <X aria-hidden="true" className="size-4" />
            </Popover.Close>
          </div>
          <QuickChoices
            field={field}
            legend={label}
            filters={filters}
            sources={sources}
            onChange={onChange}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

interface FilterBarProps extends Sources {
  filters: readonly FilterCondition[];
  onChange: (filters: FilterCondition[]) => void;
}

/**
 * フィルターの行：ステータス・プロジェクト・タグのボタン、詳細なフィルター（アイコン）、
 * 右端の × でまとめて解除（2026-12-17 の依頼）
 */
export function FilterBar({ filters, statuses, tags, projects, onChange }: FilterBarProps) {
  const sources = { statuses, tags, projects };
  const quick = filters.filter(isQuickFilter);
  const detail = filters.filter((f) => !isQuickFilter(f));
  return (
    <div role="group" aria-label="フィルター" className="flex flex-wrap items-center gap-2">
      <span aria-hidden="true" className={ROW_LABEL_CLASS}>
        フィルター
      </span>
      {QUICK_FILTERS.map((q) => (
        <QuickFilterButton
          key={q.field}
          field={q.field}
          label={q.label}
          filters={filters}
          sources={sources}
          onChange={onChange}
        />
      ))}
      <FilterMenu
        filters={detail}
        statuses={statuses}
        tags={tags}
        projects={projects}
        onChange={(next) => {
          onChange([...quick, ...next]);
        }}
      />
      {filters.length > 0 && (
        <button
          type="button"
          aria-label="フィルターを解除"
          title="フィルターをすべて解除"
          onClick={() => {
            onChange([]);
          }}
          className={CLEAR_ROW_BUTTON_CLASS}
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      )}
    </div>
  );
}

const SORT_KEYS = [
  { field: 'title', label: 'タイトル' },
  { field: 'dueDate', label: '期日' },
  { field: 'createdAt', label: '作成日時' },
  { field: 'updatedAt', label: '更新日時' },
] as const satisfies readonly { field: TaskField; label: string }[];

type SortKey = (typeof SORT_KEYS)[number]['field'];

const DIRECTION_TEXT: Record<SortDirection, string> = { asc: '昇順', desc: '降順' };

interface SortBarProps {
  sorts: readonly SortRule[];
  onChange: (sorts: SortRule[]) => void;
}

/**
 * 並び替えの行：タイトル・期日・作成日時・更新日時のボタン（押した 1 つで並べる）と、
 * それぞれの右の昇順・降順の切り替え（押すたびに入れ替わる）、右端の × で解除（2026-12-17 の依頼）
 */
export function SortBar({ sorts, onChange }: SortBarProps) {
  // 並べていない項目の向きも覚えておく（切り替えてから押しても、その向きで並ぶ）
  const [preferred, setPreferred] = useState<Record<SortKey, SortDirection>>(() => ({
    title: 'asc',
    dueDate: 'asc',
    createdAt: 'desc',
    updatedAt: 'desc',
  }));
  const active = sorts[0];

  return (
    <div role="group" aria-label="並び替え" className="flex flex-wrap items-center gap-2">
      <span aria-hidden="true" className={ROW_LABEL_CLASS}>
        並び替え
      </span>
      {SORT_KEYS.map((key) => {
        const activeDirection = active?.field === key.field ? active.direction : undefined;
        const on = activeDirection !== undefined;
        const direction = activeDirection ?? preferred[key.field];
        const flipped: SortDirection = direction === 'asc' ? 'desc' : 'asc';
        return (
          <div key={key.field} className="inline-flex">
            <button
              type="button"
              aria-pressed={on}
              onClick={() => {
                onChange(on ? [] : [{ field: key.field, direction }]);
              }}
              className={cx(CHIP_BASE, 'rounded-l-md px-3', on ? CHIP_ON : CHIP_OFF)}
            >
              {key.label}
            </button>
            <button
              type="button"
              aria-label={`${key.label}の向き：${DIRECTION_TEXT[direction]}`}
              title={`押すと${DIRECTION_TEXT[flipped]}に切り替え`}
              onClick={() => {
                setPreferred((current) => ({ ...current, [key.field]: flipped }));
                if (on) onChange([{ field: key.field, direction: flipped }]);
              }}
              className={cx(
                CHIP_BASE,
                '-ml-px rounded-r-md px-2',
                on ? cx(CHIP_ON, 'border-l-on-ai-fill/30') : CHIP_OFF,
              )}
            >
              {direction === 'asc' ? (
                <ArrowUp aria-hidden="true" className="size-4" />
              ) : (
                <ArrowDown aria-hidden="true" className="size-4" />
              )}
            </button>
          </div>
        );
      })}
      {sorts.length > 0 && (
        <button
          type="button"
          aria-label="並び替えを解除"
          title="並び替えを解除"
          onClick={() => {
            onChange([]);
          }}
          className={CLEAR_ROW_BUTTON_CLASS}
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      )}
    </div>
  );
}

/** 欄の幅が広がるにつれて出すボタン（ステータスはいつも出す） */
const COMPACT_CHIP_CLASS: Record<QuickFilterField, string> = {
  status: '',
  project: '@max-sm:hidden',
  tags: '@max-[29rem]:hidden',
};

/** 狭い幅の 1 行：入るだけのフィルターのボタンと、すべてを操作できるフィルター・並び替えのアイコン */
export function CompactBar({
  filter,
  sort,
}: {
  filter: FilterBarProps;
  sort: SortBarProps | null;
}) {
  const { filters, statuses, tags, projects, onChange } = filter;
  const sources = { statuses, tags, projects };
  const quick = filters.filter(isQuickFilter);
  const active = sort?.sorts[0];
  const activeKey = SORT_KEYS.find((key) => key.field === active?.field);
  const sortName =
    active && activeKey
      ? `並び替え（${activeKey.label}・${DIRECTION_TEXT[active.direction]}）`
      : '並び替え';

  return (
    <div role="group" aria-label="フィルターと並び替え" className="flex items-center gap-2">
      {QUICK_FILTERS.map((q) => (
        <QuickFilterButton
          key={q.field}
          field={q.field}
          label={q.label}
          filters={filters}
          sources={sources}
          onChange={onChange}
          className={cx('min-w-0', COMPACT_CHIP_CLASS[q.field])}
        />
      ))}
      <FilterMenu
        filters={filters.filter((f) => !isQuickFilter(f))}
        statuses={statuses}
        tags={tags}
        projects={projects}
        onChange={(next) => {
          onChange([...quick, ...next]);
        }}
        compact={{
          quick: QUICK_FILTERS.map((q) => (
            <QuickChoices
              key={q.field}
              inline
              field={q.field}
              legend={q.label}
              filters={filters}
              sources={sources}
              onChange={onChange}
            />
          )),
          count: filters.length,
          onClear: () => {
            onChange([]);
          },
        }}
      />
      {sort && (
        <Popover.Root>
          <Popover.Trigger asChild>
            <Button
              variant={active ? 'primary' : 'secondary'}
              aria-label={sortName}
              title={sortName}
              className="shrink-0 px-2.5"
            >
              <ArrowUpDown aria-hidden="true" className="size-4" />
            </Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={6}
              collisionPadding={8}
              aria-label="並び替え"
              className="z-30 w-80 max-w-[calc(100vw-1.5rem)] rounded-lg bg-paper-raised p-3 shadow-xl ring-1 ring-line focus:outline-none"
            >
              <SortBar {...sort} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}
