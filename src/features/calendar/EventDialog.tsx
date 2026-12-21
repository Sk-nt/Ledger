import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState, type SubmitEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { daysBetween, shiftDate } from './eventCopy';
import { MultiDatePicker } from './MultiDatePicker';
import { requestRemoveEvent } from './eventDelete';
import { ColorPicker } from '../../components/ColorPicker';
import { EventView } from './EventView';
import { createId } from '../../lib/id';
import { CaretDownIcon as CaretDown, PlusIcon as Plus } from '../../components/icons';
import { isDomainError } from '../../domain/errors';
import {
  describeRecurrence,
  presetOf,
  presetRecurrence,
  type RecurrencePreset,
} from '../../domain/recurrence';
import type { CalendarEvent, ColorValue, DateOnly } from '../../domain/types';
import { cx } from '../../lib/cx';
import { eventDialogStore, useEventDialog, type EventDraft } from '../../state/eventDialog';
import { useCalendarLists, useEvents } from '../../state/liveData';
import { MAIN_LIST, MAIN_LIST_ID, eventListId } from '../../domain/calendarLists';
import { autoColorOf, pickAutoColor } from '../../domain/taskColor';
import { DateRuleFields } from './DateRuleFields';
import {
  EMPTY_RULE_DRAFT,
  RULE_KIND_LABELS,
  draftOf,
  ruleOf,
  type RuleDraft,
  type RuleKind,
} from './ruleDraft';
import { useRepositories } from '../../state/repositoriesContext';
import {
  EDIT_DIALOG_CLASS,
  EDIT_DIALOG_FOOTER_CLASS,
  EDIT_DIALOG_NAME_INPUT_CLASS,
  EDIT_DIALOG_TITLE_CLASS,
} from '../../components/ui/dialogClasses';

const PRESETS: RecurrencePreset[] = [
  'daily',
  'weekdays',
  'weekly',
  'monthlyDay',
  'monthlyWeekday',
  'yearly',
];

const RULE_KINDS: RuleKind[] = ['monthDays', 'workdays', 'nthWorkday', 'formula'];

/** 繰り返しの欄の値：しない（''）・ふつうの繰り返し・日付のルール（rule:種類） */
type RepeatValue = RecurrencePreset | '' | `rule:${RuleKind}`;

function ruleKindOf(repeat: RepeatValue): RuleKind | null {
  return RULE_KINDS.find((kind) => `rule:${kind}` === repeat) ?? null;
}

const fieldClass =
  'min-h-9 w-full rounded-md border border-line bg-paper-raised px-3 text-sm text-ink';
const labelClass = 'text-xs font-medium text-ink-muted';

interface FormValues extends EventDraft {
  title: string;
  /** null は自動（予定ごとに決まった色） */
  color: ColorValue | null;
  listId: string;
  location: string;
  memo: string;
  repeat: RepeatValue;
  rule: RuleDraft;
  until: string;
}

function valuesOf(event: CalendarEvent): FormValues {
  return {
    title: event.title,
    allDay: event.allDay,
    startDate: event.startDate,
    startTime: event.startTime,
    endDate: event.endDate,
    endTime: event.endTime,
    color: event.color,
    listId: eventListId(event),
    location: event.location,
    memo: event.memo,
    repeat: event.dateRule
      ? `rule:${event.dateRule.kind}`
      : event.recurrence === null
        ? ''
        : presetOf(event.recurrence),
    rule: draftOf(event.dateRule ?? null),
    until: event.recurrenceUntil ?? '',
  };
}

/**
 * 予定を作る・見る・変える小窓。繰り返しの予定は、全部の回をまとめて変える・消す。
 * 既にある予定は、まず見るだけの表示で開き、右上の鉛筆で編集に切り替える（2026-12-18 の依頼）。
 * 編集の「保存」「キャンセル」は、見るだけの表示に戻る
 */
export function EventDialog() {
  const { target, serial } = useEventDialog();
  const events = useEvents();
  const editing =
    target?.kind === 'edit' && events.status === 'ready'
      ? events.data.find((event) => event.id === target.id)
      : undefined;
  const initial: FormValues | null =
    target?.kind === 'create'
      ? {
          ...target.draft,
          title: '',
          color: null,
          listId: MAIN_LIST_ID,
          location: '',
          memo: '',
          repeat: '',
          rule: EMPTY_RULE_DRAFT,
          until: '',
        }
      : editing
        ? valuesOf(editing)
        : null;

  return (
    <Dialog.Root
      open={target !== null && initial !== null}
      onOpenChange={(open) => {
        if (!open) eventDialogStore.getState().close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content aria-describedby={undefined} className={EDIT_DIALOG_CLASS}>
          {initial !== null && (
            <EventDialogBody
              key={serial}
              initial={initial}
              editing={editing ?? null}
              startInEdit={target?.kind === 'edit' && target.mode === 'edit'}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function EventDialogBody({
  initial,
  editing,
  startInEdit,
}: {
  initial: FormValues;
  editing: CalendarEvent | null;
  /** ダブルクリックで開いたときは、既にある予定もはじめから編集（2026-12-21 の依頼） */
  startInEdit: boolean;
}) {
  const repositories = useRepositories();
  const events = useEvents();
  // 既にある予定は見るだけの表示から（作るときは、すぐ入力できるように編集から）
  const [mode, setMode] = useState<'view' | 'edit'>(editing && !startInEdit ? 'view' : 'edit');
  const close = () => {
    eventDialogStore.getState().close();
  };

  if (editing && mode === 'view') {
    return (
      <EventView
        event={editing}
        onEdit={() => {
          setMode('edit');
        }}
        onRemove={() => {
          // 一緒に作った予定があれば、「この予定だけ／すべて」を選ぶ小窓を出す（消したらこの小窓も閉じる）
          void requestRemoveEvent(
            repositories.events,
            editing,
            events.status === 'ready' ? events.data : [editing],
            close,
          );
        }}
      />
    );
  }
  return (
    <>
      <Dialog.Title className={EDIT_DIALOG_TITLE_CLASS}>
        {editing ? '予定を編集' : '予定を作成'}
      </Dialog.Title>
      <EventForm
        // 編集に切り替えるたび、いまの予定の中身から始める
        initial={editing ? valuesOf(editing) : initial}
        editing={editing}
        onDone={
          editing
            ? () => {
                setMode('view');
              }
            : close
        }
      />
    </>
  );
}

function EventForm({
  initial,
  editing,
  onDone,
}: {
  initial: FormValues;
  editing: CalendarEvent | null;
  /** 保存・キャンセルのあと（編集なら見るだけの表示へ、作るときは閉じる） */
  onDone: () => void;
}) {
  const repositories = useRepositories();
  const events = useEvents();
  const [values, setValues] = useState(initial);
  const [pickerOpen, setPickerOpen] = useState(false);
  const listsLive = useCalendarLists();
  const lists = listsLive.status === 'ready' ? listsLive.data : [MAIN_LIST];
  // 自動の色は予定の ID で決まる。作る前の予定は、開いた時点で決めて見せる（2026-12-21 の依頼）
  const [pickedColor] = useState(pickAutoColor);
  const autoColor = editing ? autoColorOf(editing.id) : pickedColor;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // 新しく作るとき、同じ予定をほかの日にも作る（2026-12-17 の依頼。日ごとに別々の予定になる）
  const [extraDates, setExtraDates] = useState<DateOnly[]>([]);
  const canAddDates = !editing && values.repeat === '';
  const ids = useId();
  const set = (patch: Partial<FormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
  };
  const close = () => {
    eventDialogStore.getState().close();
  };

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const ruleKind = ruleKindOf(values.repeat);
    const preset = PRESETS.find((p) => p === values.repeat);
    const input = {
      title: values.title,
      allDay: values.allDay,
      startDate: values.startDate,
      startTime: values.startTime,
      endDate: values.endDate,
      endTime: values.endTime,
      color: values.color ?? (editing ? null : autoColor),
      listId: values.listId === MAIN_LIST_ID ? null : values.listId,
      location: values.location.trim(),
      memo: values.memo,
      recurrence: preset === undefined ? null : presetRecurrence(preset, values.startDate),
      recurrenceUntil: values.repeat === '' || values.until === '' ? null : values.until,
      dateRule: ruleKind === null ? null : ruleOf(ruleKind, values.rule),
    };
    try {
      // 保存できたことは、カレンダーに出ることで分かるので通知は出さない
      if (editing) await repositories.events.update(editing.id, input);
      else {
        const dates = canAddDates
          ? [...new Set(extraDates)].filter((date) => date !== input.startDate)
          : [];
        // ほかの日にも作るときは、全部に同じ組の ID を付けてつなげる（消すときに「すべて」を選べる）
        const groupId = dates.length > 0 ? createId() : null;
        await repositories.events.create({ ...input, groupId });
        if (dates.length > 0) {
          // ほかの日の分は、日数（何日かにまたがる長さ）を保って開始日だけを変える
          const length = daysBetween(input.startDate, input.endDate);
          await Promise.all(
            dates.map((date) =>
              repositories.events.create({
                ...input,
                startDate: date,
                endDate: shiftDate(date, length),
                groupId,
              }),
            ),
          );
        }
      }
      onDone();
    } catch (caught: unknown) {
      setError(
        isDomainError(caught) ? caught.message : '保存できませんでした。もう一度お試しください',
      );
      setSaving(false);
    }
  }

  function remove() {
    if (!editing) return;
    // 一緒に作った予定があれば、「この予定だけ／すべて」を選ぶ小窓を出す（消したらこの小窓も閉じる）
    requestRemoveEvent(
      repositories.events,
      editing,
      events.status === 'ready' ? events.data : [editing],
      close,
    ).catch(() => {
      setError('削除できませんでした。もう一度お試しください');
    });
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="flex min-h-0 flex-col"
    >
      {/* 入力欄だけをスクロールし、下のボタン（削除・キャンセル・保存）は小窓の下に固定する */}
      <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">
        {/* 色はタイトルの左の丸から選ぶ（2026-12-21 の依頼） */}
        <div className="flex items-end gap-2">
          <ColorPicker
            value={values.color}
            autoColor={autoColor}
            onChange={(color) => {
              set({ color });
            }}
          />
          <input
            aria-label="タイトル"
            placeholder="タイトルを追加"
            value={values.title}
            autoFocus
            autoComplete="off"
            onChange={(event) => {
              set({ title: event.target.value });
            }}
            className={EDIT_DIALOG_NAME_INPUT_CLASS}
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={values.allDay}
            onChange={(event) => {
              set({ allDay: event.target.checked });
            }}
            className="size-4 accent-ai"
          />
          終日
        </label>

        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-2">
          <span className={labelClass}>開始</span>
          <input
            type="date"
            aria-label="開始日"
            required
            value={values.startDate}
            onChange={(event) => {
              const startDate = event.target.value;
              // 終了日は、開始日との間隔を保つのではなく、開始日より前にならないようにだけする
              set({
                startDate,
                endDate: values.endDate < startDate ? startDate : values.endDate,
              });
            }}
            className={fieldClass}
          />
          {values.allDay ? (
            <span />
          ) : (
            <input
              type="time"
              aria-label="開始時刻"
              required
              value={values.startTime}
              onChange={(event) => {
                set({ startTime: event.target.value });
              }}
              className={cx(fieldClass, 'w-32')}
            />
          )}
          <span className={labelClass}>終了</span>
          <input
            type="date"
            aria-label="終了日"
            required
            value={values.endDate}
            onChange={(event) => {
              set({ endDate: event.target.value });
            }}
            className={fieldClass}
          />
          {values.allDay ? (
            <span />
          ) : (
            <input
              type="time"
              aria-label="終了時刻"
              required
              value={values.endTime}
              onChange={(event) => {
                set({ endTime: event.target.value });
              }}
              className={cx(fieldClass, 'w-32')}
            />
          )}
        </div>

        {canAddDates && (
          <fieldset className="space-y-1.5">
            <legend className={labelClass}>ほかの日にも作成</legend>
            {/* カレンダーで押した日をまとめて選ぶ（もう一度押すと外す。2026-12-17 の依頼で、1 日ずつ足す形から変更） */}
            {/* カレンダーは「日付を追加」を押したときだけ出す（2026-12-18 の依頼） */}
            <Button
              variant="ghost"
              aria-expanded={pickerOpen}
              aria-controls={`${ids}-picker`}
              onClick={() => {
                setPickerOpen((open) => !open);
              }}
              className="px-2"
            >
              {pickerOpen ? (
                <CaretDown aria-hidden="true" className="size-4 rotate-180" />
              ) : (
                <Plus aria-hidden="true" className="size-4" />
              )}
              {pickerOpen ? 'カレンダーを閉じる' : '日付を追加'}
            </Button>
            {pickerOpen && (
              <div id={`${ids}-picker`}>
                <MultiDatePicker
                  base={values.startDate}
                  selected={extraDates}
                  onChange={setExtraDates}
                />
              </div>
            )}
            <p
              aria-live="polite"
              className={cx(
                'text-xs text-ink-muted',
                !pickerOpen && extraDates.length === 0 && 'sr-only',
              )}
            >
              {extraDates.filter((d) => d !== values.startDate).length === 0
                ? '選んだ日はありません'
                : `ほかに ${String(extraDates.filter((d) => d !== values.startDate).length)} 日：${extraDates
                    .filter((d) => d !== values.startDate)
                    .map(
                      (d) => `${String(Number(d.slice(5, 7)))}/${String(Number(d.slice(8, 10)))}`,
                    )
                    .join('、')}`}
            </p>
          </fieldset>
        )}

        <div className="space-y-1.5">
          <label htmlFor={`${ids}-repeat`} className={labelClass}>
            繰り返し
          </label>
          <select
            id={`${ids}-repeat`}
            value={values.repeat}
            onChange={(event) => {
              const value = event.target.value;
              const preset = PRESETS.find((p) => p === value);
              const kind = RULE_KINDS.find((k) => `rule:${k}` === value);
              set({ repeat: preset ?? (kind ? `rule:${kind}` : '') });
            }}
            className={fieldClass}
          >
            <option value="">しない</option>
            {values.startDate !== '' &&
              PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {describeRecurrence(presetRecurrence(preset, values.startDate))}
                </option>
              ))}
            <optgroup label="日付のルール（営業日・祝日を考える）">
              {RULE_KINDS.map((kind) => (
                <option key={kind} value={`rule:${kind}`}>
                  {RULE_KIND_LABELS[kind]}
                </option>
              ))}
            </optgroup>
          </select>
          {ruleKindOf(values.repeat) !== null && (
            <DateRuleFields
              kind={ruleKindOf(values.repeat) ?? 'workdays'}
              draft={values.rule}
              startDate={values.startDate}
              onChange={(patch) => {
                setValues((current) => ({ ...current, rule: { ...current.rule, ...patch } }));
              }}
            />
          )}
          {values.repeat !== '' && (
            <label className="flex items-center gap-2 text-sm text-ink-muted">
              <span className="shrink-0">終わりの日</span>
              <input
                type="date"
                aria-label="繰り返しの終わりの日"
                value={values.until}
                min={values.startDate}
                onChange={(event) => {
                  set({ until: event.target.value });
                }}
                className={fieldClass}
              />
            </label>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${ids}-list`} className={labelClass}>
            リスト
          </label>
          <select
            id={`${ids}-list`}
            value={values.listId}
            onChange={(e) => {
              set({ listId: e.target.value });
            }}
            className={fieldClass}
          >
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${ids}-location`} className={labelClass}>
            場所
          </label>
          <input
            id={`${ids}-location`}
            value={values.location}
            autoComplete="off"
            onChange={(event) => {
              set({ location: event.target.value });
            }}
            className={fieldClass}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${ids}-memo`} className={labelClass}>
            メモ
          </label>
          <textarea
            id={`${ids}-memo`}
            value={values.memo}
            rows={3}
            onChange={(event) => {
              set({ memo: event.target.value });
            }}
            className={cx(fieldClass, 'py-2')}
          />
        </div>
      </div>

      {(editing?.recurrence ?? editing?.dateRule) && (
        <p className="mt-3 shrink-0 text-xs text-ink-muted">
          繰り返しの予定は、変更・削除がすべての回に反映されます。
        </p>
      )}
      {error !== null && (
        <p role="alert" className="mt-3 shrink-0 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className={EDIT_DIALOG_FOOTER_CLASS}>
        {editing && (
          <Button variant="ghost" onClick={remove} className="text-red-700">
            削除
          </Button>
        )}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onDone}>
          キャンセル
        </Button>
        <Button type="submit" variant="primary" disabled={saving}>
          保存
        </Button>
      </div>
    </form>
  );
}
