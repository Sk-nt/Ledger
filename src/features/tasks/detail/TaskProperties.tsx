import { format } from 'date-fns';
import { useId, type ReactNode } from 'react';
import type { TaskPatch } from '../../../domain/task';
import { sortByOrder } from '../../../domain/order';
import type { StatusDef, Tag, Task } from '../../../domain/types';
import { MAIN_LIST, MAIN_LIST_ID, knownListId, taskListId } from '../../../domain/calendarLists';
import { useCalendarLists } from '../../../state/liveData';
import { useRepositories } from '../../../state/repositoriesContext';
import { ProjectSelect } from '../../projects/ProjectSelect';
import { PostponeButton } from '../PostponeButton';
import { saveTaskPatch } from '../taskActions';
import { RecurrenceField } from './RecurrenceField';
import { TagField } from './TagField';
import { DatePickerInput } from '../../../components/DatePickerInput';
import { ReminderField } from '../../../components/ReminderField';
import { FORM_CARD_SELECT_CLASS, FormCard, FormRow } from '../../../components/ui/FormCard';

interface TaskPropertiesProps {
  task: Task;
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  /**
   * 変更を受け取る（省略するとそのまま保存する）。タスクを追加する画面では、
   * まだ保存していない下書きを編集するのに使う（作成・更新の日時や「+1」は出さない）
   */
  onChange?: (patch: TaskPatch) => void;
  /** 既にあるタスクの下書き（詳細の小窓）。作成・更新の日時と「+1」も出す */
  editing?: boolean;
  /** タグの下に置くもの（タスクの編集ではサブタスク） */
  afterTags?: ReactNode;
}

const controlClass =
  'min-h-8 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink hover:border-ink/40 focus:border-ai disabled:opacity-40';

/** 面の中の 1 行（2026-12-21 の依頼：面の中に「項目名　値」の行を並べる形） */
function PropertyRow({
  label,
  labelId,
  htmlFor,
  align,
  children,
}: {
  label: string;
  labelId?: string;
  htmlFor?: string;
  align?: 'end' | 'start';
  children: ReactNode;
}) {
  return (
    <FormRow label={label} labelId={labelId} htmlFor={htmlFor} align={align}>
      {children}
    </FormRow>
  );
}

function DateTimeInputs({
  label,
  date,
  time,
  onDateChange,
  onTimeChange,
  action,
}: {
  label: string;
  /** 日付の横に置くボタン（期日の「+1」など） */
  action?: ReactNode;
  date: string | null;
  time: string | null;
  onDateChange: (value: string | null) => void;
  onTimeChange: (value: string | null) => void;
}) {
  const dateId = useId();
  return (
    <PropertyRow label={label} htmlFor={dateId}>
      <div className="flex flex-wrap items-center gap-1">
        {/* カレンダーから選ぶだけ。空は「----/--/--」（2026-12-21 の依頼） */}
        <DatePickerInput
          id={dateId}
          value={date ?? ''}
          onChange={(value) => {
            onDateChange(value === '' ? null : value);
          }}
        />
        <input
          type="time"
          aria-label={`${label}の時刻`}
          value={time ?? ''}
          disabled={date === null}
          onChange={(event) => {
            onTimeChange(event.target.value === '' ? null : event.target.value);
          }}
          className={controlClass}
        />
        {action}
      </div>
    </PropertyRow>
  );
}

function formatTimestamp(value: string): string {
  return format(new Date(value), 'yyyy年M月d日 HH:mm');
}

/** ステータス・日付・タグなど、タスクの項目の編集欄 */
export function TaskProperties({
  task,
  statuses,
  tags,
  onChange,
  editing = false,
  afterTags,
}: TaskPropertiesProps) {
  const repositories = useRepositories();
  const statusId = useId();
  const tagLabelId = useId();
  const projectId = useId();
  const listId = useId();
  const reminderId = useId();
  const listsLive = useCalendarLists();
  const lists = listsLive.status === 'ready' ? listsLive.data : [MAIN_LIST];

  // 追加する画面の下書き（まだないタスク）
  const draft = onChange !== undefined && !editing;

  function save(patch: TaskPatch) {
    if (onChange) onChange(patch);
    else saveTaskPatch(repositories, task.id, patch);
  }

  return (
    <div className="space-y-3">
      <FormCard>
        <PropertyRow label="ステータス" htmlFor={statusId}>
          <select
            id={statusId}
            value={task.statusId}
            onChange={(event) => {
              save({ statusId: event.target.value });
            }}
            className={FORM_CARD_SELECT_CLASS}
          >
            {sortByOrder(statuses).map((status) => (
              <option key={status.id} value={status.id}>
                {status.name}
              </option>
            ))}
          </select>
        </PropertyRow>
      </FormCard>

      <FormCard>
        <DateTimeInputs
          label="開始日"
          date={task.startDate}
          time={task.startTime}
          onDateChange={(startDate) => {
            save(startDate === null ? { startDate, startTime: null } : { startDate });
          }}
          onTimeChange={(startTime) => {
            save({ startTime });
          }}
        />
        <DateTimeInputs
          label="期日"
          date={task.dueDate}
          time={task.dueTime}
          action={
            draft ? undefined : (
              <PostponeButton
                task={task}
                className="min-h-9 min-w-9"
                onPostpone={
                  onChange &&
                  ((dueDate) => {
                    onChange({ dueDate });
                  })
                }
              />
            )
          }
          onDateChange={(dueDate) => {
            save(dueDate === null ? { dueDate, dueTime: null } : { dueDate });
          }}
          onTimeChange={(dueTime) => {
            save({ dueTime });
          }}
        />
      </FormCard>

      <FormCard>
        <RecurrenceField task={task} onSave={save} />
        {/* リマインド（2026-12-21 の依頼）。期日から何分前か。期日がなければ使えない */}
        <PropertyRow label="リマインド" htmlFor={reminderId}>
          <ReminderField
            id={reminderId}
            value={task.reminders ?? null}
            allDay={task.dueTime === null}
            disabled={task.dueDate === null}
            disabledHint="期日を入れると使えます"
            onChange={(reminders) => {
              save({ reminders });
            }}
          />
        </PropertyRow>
      </FormCard>

      <FormCard>

        <PropertyRow label="カレンダーリスト" htmlFor={listId}>
          <select
            id={listId}
            value={knownListId(taskListId(task), lists)}
            onChange={(event) => {
              const value = event.target.value;
              save({ calendarListId: value === MAIN_LIST_ID ? null : value });
            }}
            className={FORM_CARD_SELECT_CLASS}
          >
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </PropertyRow>

        <PropertyRow label="プロジェクト" htmlFor={projectId}>
          <ProjectSelect
            id={projectId}
            value={task.projectId}
            onChange={(next) => {
              save({ projectId: next });
            }}
            className={FORM_CARD_SELECT_CLASS}
          />
        </PropertyRow>
      </FormCard>

      <FormCard>
        <PropertyRow label="タグ" labelId={tagLabelId} align="start">
          <TagField
            task={task}
            tags={tags}
            labelId={tagLabelId}
            onChange={
              onChange &&
              ((tagIds) => {
                onChange({ tagIds });
              })
            }
          />
        </PropertyRow>
      </FormCard>

      {/* タグの下に置くもの（タスクの編集ではサブタスク。2026-12-18 の依頼） */}
      {afterTags !== undefined && <div className="py-3">{afterTags}</div>}

      {!draft && (
        <dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 pt-3 text-xs text-ink-muted">
          <dt>作成</dt>
          <dd>{formatTimestamp(task.createdAt)}</dd>
          <dt>更新</dt>
          <dd>{formatTimestamp(task.updatedAt)}</dd>
          {task.completedAt !== null && (
            <>
              <dt>完了</dt>
              <dd>{formatTimestamp(task.completedAt)}</dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
}
