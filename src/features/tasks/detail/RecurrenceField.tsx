import { useId, useState } from 'react';
import {
  MAX_RECURRENCE_INTERVAL,
  WEEKDAY_LABELS,
  describeRecurrence,
  nextDueDate,
  presetOf,
  presetRecurrence,
  shortDateLabel,
  type RecurrencePreset,
} from '../../../domain/recurrence';
import type { TaskPatch } from '../../../domain/task';
import type { Recurrence, Task, Weekday } from '../../../domain/types';
import { nextDateRuleDate, validateDateRule } from '../../../domain/dateRule';
import { DEFAULT_CALENDAR_SETTINGS } from '../../../domain/workdays';
import { useCalendarSettings } from '../../../state/liveData';
import { DateRuleFields } from '../../calendar/DateRuleFields';
import {
  RULE_KIND_LABELS,
  draftOf,
  ruleOf,
  type RuleDraft,
  type RuleKind,
} from '../../calendar/ruleDraft';
import { cx } from '../../../lib/cx';
import { useToday } from '../../../state/clock';

const controlClass =
  'min-h-8 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink hover:border-ink/40 focus:border-ai disabled:opacity-40';

const PRESETS: RecurrencePreset[] = [
  'daily',
  'weekdays',
  'weekly',
  'monthlyDay',
  'monthlyWeekday',
  'yearly',
];

const UNITS: Record<Recurrence['frequency'], string> = {
  daily: '日',
  weekly: '週',
  monthly: 'か月',
  yearly: '年',
};

const WEEKDAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/** 予定と同じ日付のルール（営業日・祝日を考える。式＝スプレッドシートの関数も使える。2026-12-21） */
const RULE_KINDS: RuleKind[] = ['monthDays', 'workdays', 'nthWorkday', 'formula'];

/** 選択肢の名前（期日から具体的に：「毎月 第2火曜日」など） */
function presetLabel(preset: RecurrencePreset, dueDate: string): string {
  return describeRecurrence(presetRecurrence(preset, dueDate));
}

function IntervalInput({
  rule,
  onChange,
}: {
  rule: Recurrence;
  onChange: (interval: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(String(rule.interval));
  const commit = () => {
    const value = Number(draft);
    if (Number.isInteger(value) && value >= 1 && value <= MAX_RECURRENCE_INTERVAL) {
      if (value !== rule.interval) onChange(value);
    } else {
      setDraft(String(rule.interval));
    }
  };
  return (
    <div className="flex items-center gap-1 text-sm text-ink-muted">
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_RECURRENCE_INTERVAL}
        value={draft}
        aria-label="間隔"
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
        className={cx(controlClass, 'w-16')}
      />
      <span>{UNITS[rule.frequency]}ごと</span>
    </div>
  );
}

/**
 * 詳細パネルの「繰り返し」。期日がないときは設定できない。
 * ふつうの繰り返しのほか、予定と同じ日付のルール（5 のつく日・営業日・式など）も選べる（2026-12-21 の依頼）
 */
export function RecurrenceField({
  task,
  onSave,
}: {
  task: Task;
  onSave: (patch: TaskPatch) => void;
}) {
  const selectId = useId();
  // 次の期日の表示に要るのは日付だけ（時刻が進むたびに描き直さない）
  const today = useToday();
  const rule = task.recurrence;
  const dueDate = task.dueDate;
  const preset = rule === null ? '' : presetOf(rule);
  const live = useCalendarSettings();
  const settings = live.status === 'ready' ? live.data : DEFAULT_CALENDAR_SETTINGS;
  // 日付のルールは、入力の途中（まだ正しくない間）も種類と値を覚えておく
  const [ruleKind, setRuleKind] = useState<RuleKind | null>(task.dateRule?.kind ?? null);
  const [ruleDraft, setRuleDraft] = useState<RuleDraft>(() => draftOf(task.dateRule ?? null));

  /** 正しいルールなら保存する（まだ正しくなければ、繰り返しなしにしておく） */
  function saveRule(kind: RuleKind, draft: RuleDraft) {
    try {
      onSave({ dateRule: validateDateRule(ruleOf(kind, draft)), recurrence: null });
    } catch {
      onSave({ dateRule: null, recurrence: null });
    }
  }

  const savedRule = ruleKind === null ? null : (task.dateRule ?? null);
  const nextByRule =
    savedRule !== null && dueDate !== null
      ? nextDateRuleDate(savedRule, dueDate, today, settings)
      : null;

  return (
    // 面の中の 1 行（2026-12-21 の依頼）
    <div className="flex min-h-11 flex-wrap items-start gap-x-3 gap-y-1.5 px-3 py-1.5">
      <label htmlFor={selectId} className="w-24 shrink-0 pt-1.5 text-sm text-ink">
        繰り返し
      </label>
      <div className="min-w-0 flex-1 space-y-1.5">
        <select
          id={selectId}
          value={ruleKind === null ? preset : `rule:${ruleKind}`}
          disabled={dueDate === null}
          aria-describedby={dueDate === null ? `${selectId}-hint` : undefined}
          onChange={(event) => {
            const value = PRESETS.find((p) => p === event.target.value);
            const kind = RULE_KINDS.find((k) => `rule:${k}` === event.target.value);
            if (dueDate === null) return;
            if (kind) {
              setRuleKind(kind);
              saveRule(kind, ruleDraft);
              return;
            }
            setRuleKind(null);
            onSave({ recurrence: value ? presetRecurrence(value, dueDate) : null, dateRule: null });
          }}
          className={controlClass}
        >
          <option value="">しない</option>
          {dueDate !== null &&
            PRESETS.map((p) => (
              <option key={p} value={p}>
                {presetLabel(p, dueDate)}
              </option>
            ))}
          {dueDate !== null && (
            <optgroup label="日付のルール（営業日・祝日を考える）">
              {RULE_KINDS.map((kind) => (
                <option key={kind} value={`rule:${kind}`}>
                  {RULE_KIND_LABELS[kind]}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {dueDate === null && (
          <p id={`${selectId}-hint`} className="px-2 text-xs text-ink-muted">
            期日を入れると設定できます
          </p>
        )}

        {ruleKind !== null && dueDate !== null && (
          <>
            <DateRuleFields
              kind={ruleKind}
              draft={ruleDraft}
              startDate={dueDate}
              onChange={(patch) => {
                const next = { ...ruleDraft, ...patch };
                setRuleDraft(next);
                saveRule(ruleKind, next);
              }}
            />
            {nextByRule !== null && (
              <p className="px-2 text-xs text-ink-muted">
                完了にすると、次回分（{shortDateLabel(nextByRule)}）を作ります
              </p>
            )}
          </>
        )}

        {ruleKind === null && rule !== null && dueDate !== null && (
          <div className="space-y-2 rounded-md bg-paper-sunken px-2 py-2">
            {preset !== 'weekdays' && (
              <IntervalInput
                key={`${rule.frequency}-${String(rule.interval)}`}
                rule={rule}
                onChange={(interval) => {
                  onSave({ recurrence: { ...rule, interval } });
                }}
              />
            )}
            {rule.frequency === 'weekly' && preset !== 'weekdays' && (
              <div role="group" aria-label="曜日" className="flex flex-wrap gap-1">
                {WEEKDAYS.map((weekday) => {
                  const pressed = rule.weekdays.includes(weekday);
                  return (
                    <button
                      key={weekday}
                      type="button"
                      aria-pressed={pressed}
                      aria-label={`${WEEKDAY_LABELS[weekday]}曜日`}
                      disabled={pressed && rule.weekdays.length === 1}
                      onClick={() => {
                        const weekdays = pressed
                          ? rule.weekdays.filter((d) => d !== weekday)
                          : [...rule.weekdays, weekday];
                        onSave({ recurrence: { ...rule, weekdays } });
                      }}
                      className={cx(
                        'size-8 rounded-full text-xs ring-1 transition-colors disabled:cursor-not-allowed',
                        pressed
                          ? 'bg-ai-fill text-on-ai-fill ring-ai'
                          : 'text-ink-muted ring-line hover:text-ink',
                      )}
                    >
                      {WEEKDAY_LABELS[weekday]}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-xs text-ink-muted">
              {describeRecurrence(rule)}。完了にすると、次回分（
              {shortDateLabel(nextDueDate(rule, dueDate, today))}）を作ります
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
