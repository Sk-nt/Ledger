import { useId, type ReactNode } from 'react';
import type { TaskPatch } from '../../../domain/task';
import { sortByOrder } from '../../../domain/order';
import type { StatusDef, Tag, Task } from '../../../domain/types';
import { MAIN_LIST, MAIN_LIST_ID, knownListId, taskListId } from '../../../domain/calendarLists';
import { useCalendarLists } from '../../../state/liveData';
import { useRepositories } from '../../../state/repositoriesContext';
import { ProjectSelect } from '../../projects/ProjectSelect';
import { saveTaskPatch } from '../taskActions';
import { RecurrenceField } from './RecurrenceField';
import { TagField } from './TagField';
import { DatePickerInput, TimePickerInput } from '../../../components/DatePickerInput';
import { ReminderField } from '../../../components/ReminderField';
import { FORM_CARD_SELECT_CLASS, FormCard, FormRow } from '../../../components/ui/FormCard';

interface TaskPropertiesProps {
  task: Task;
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  /**
   * 変更を受け取る（省略するとそのまま保存する）。タスクの追加と編集では、
   * まだ保存していない下書きを変えるのに使う。
   * 追加と編集は同じ形（2026-12-21 の依頼）。「+1」は右クリックのメニューだけにし、
   * 作成・更新の日時は見るだけの表示の下の欄に出す
   */
  onChange?: (patch: TaskPatch) => void;
}

/** 面の中の 1 行（2026-12-21 の依頼：面の中に「項目名と値」の行を並べる形） */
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
}: {
  label: string;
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
        <TimePickerInput
          label={`${label}の時刻`}
          value={time ?? ''}
          disabled={date === null}
          onChange={(value) => {
            onTimeChange(value === '' ? null : value);
          }}
        />
      </div>
    </PropertyRow>
  );
}

/** ステータス・日付・タグなど、タスクの項目の編集欄 */
export function TaskProperties({ task, statuses, tags, onChange }: TaskPropertiesProps) {
  const repositories = useRepositories();
  const statusId = useId();
  const tagLabelId = useId();
  const projectId = useId();
  const listId = useId();
  const reminderId = useId();
  const listsLive = useCalendarLists();
  const lists = listsLive.status === 'ready' ? listsLive.data : [MAIN_LIST];

  function save(patch: TaskPatch) {
    if (onChange) onChange(patch);
    else saveTaskPatch(repositories, task.id, patch);
  }

  return (
    <div className="space-y-3">
      {/* 並び：カレンダーリスト・プロジェクト → ステータス → 日付 → 繰り返し・リマインド → タグ（2026-12-21 の依頼） */}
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
        {/* リマインド（2026-12-21 の依頼）。期日から何分前か。予定と同じ形（期日がなければ知らせない） */}
        <PropertyRow label="リマインド" htmlFor={reminderId}>
          <ReminderField
            id={reminderId}
            // 選んでいないタスクは「しない」（2026-12-21 の依頼。既定はなく、通知も出さない）
            value={task.reminders ?? []}
            allowDefault={false}
            allDay={task.dueTime === null}
            onChange={(reminders) => {
              save({ reminders });
            }}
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
    </div>
  );
}
