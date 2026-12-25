import { differenceInCalendarDays } from 'date-fns';
import { useRef, useState } from 'react';
import { isOverdue } from '../../domain/completion';
import { shortDateLabel } from '../../domain/recurrence';
import { todayTodos } from '../../domain/todayList';
import type { DateOnly, StatusDef, Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { parseDateOnly } from '../../lib/date';
import { useNow } from '../../state/clock';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { useTaskPanel } from '../../state/taskPanel';
import { completeTaskWithUndo, moveTasksDueWithUndo } from '../tasks/taskActions';
import { openTaskOnClick } from '../tasks/taskClick';
import { TaskContextMenu } from '../tasks/TaskContextMenu';
import { quickDates } from './captureActions';
import { Glow } from './Glow';
import { InboxSection } from './InboxSection';
import { SmallButton } from './SmallButton';

/** 期日の添え書き。過ぎたものは「12月23日(水)・2日前まで」、今日のものは時刻だけ */
function dueNote(task: Task, today: DateOnly): string | null {
  if (task.dueDate === null) return null;
  if (task.dueDate >= today) return task.dueTime === null ? null : `${task.dueTime} まで`;
  const days = differenceInCalendarDays(parseDateOnly(today), parseDateOnly(task.dueDate));
  return `${shortDateLabel(task.dueDate)}・${days === 1 ? '昨日' : `${String(days)}日前`}まで`;
}

function TodoRow({
  task,
  today,
  statuses,
  onLeave,
}: {
  task: Task;
  today: DateOnly;
  statuses: readonly StatusDef[];
  /** この行が一覧から動く操作をした */
  onLeave: () => void;
}) {
  const repositories = useRepositories();
  const { openTask } = useTaskPanel();
  const overdue = isOverdue(task, statuses, useNow());
  // 保存が終わって行が消えるまでの間、押したことが分かるようにする
  const [completing, setCompleting] = useState(false);
  const title = task.title === '' ? '無題' : task.title;
  const note = dueNote(task, today);
  const dates = quickDates(today).filter(({ date }) => date !== task.dueDate);

  async function complete() {
    onLeave();
    setCompleting(true);
    await completeTaskWithUndo(repositories, task, statuses);
    setCompleting(false);
  }

  return (
    <TaskContextMenu task={task}>
      <li className="relative isolate flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-line py-1.5 first:border-t-0">
        <Glow className="-inset-x-2 inset-y-0.5 rounded-lg" />
        <label className="-mx-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            checked={completing}
            disabled={completing}
            onClick={(event) => {
              // 続けて 2 回押したとき、上がってきた次の行まで完了にしない
              if (event.detail > 1) event.preventDefault();
            }}
            onChange={() => {
              void complete();
            }}
            aria-label={`「${title}」を完了にする`}
            className="size-4 cursor-pointer accent-ai"
          />
        </label>
        <div className="min-w-0 flex-1 basis-[calc(100%-2.5rem)] @md:basis-0">
          <button
            type="button"
            data-task-opener={task.id}
            title={title}
            onClick={(event) => {
              openTaskOnClick(event, task.id, openTask);
            }}
            className={cx(
              'block min-h-6 max-w-full truncate rounded text-left text-sm hover:underline hover:underline-offset-4',
              completing ? 'text-ink-muted line-through' : 'text-ink',
            )}
          >
            {title}
          </button>
          {note !== null && (
            <p className={cx('text-xs', overdue ? 'text-red-700' : 'text-ink-muted')}>{note}</p>
          )}
        </div>
        <div className="ml-7 flex gap-1 @md:ml-0">
          {dates.map(({ label, date }) => (
            <SmallButton
              key={label}
              aria-label={`「${title}」を${label}へ`}
              title={shortDateLabel(date)}
              onClick={() => {
                onLeave();
                void moveTasksDueWithUndo(repositories, [task], date);
              }}
            >
              {label}へ
            </SmallButton>
          ))}
        </div>
      </li>
    </TaskContextMenu>
  );
}

/**
 * 今日やること（2026-12-25 の依頼）：期限が過ぎたもの（古い順）と、今日までのもの（時刻順）。
 * その場で完了にするか、別の日へ送る。過ぎたものが多いときは、今日の分が押し流されないように畳む
 */
export function TodayTodoCard({
  tasks,
  statuses,
  today,
}: {
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
  today: DateOnly;
}) {
  const repositories = useRepositories();
  const [allLate, setAllLate] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const limit = useMediaQuery('(max-width: 699px)') ? 3 : 5;
  const { late, due, finishedSome } = todayTodos(tasks, statuses, today);
  const count = late.length + due.length;
  const rest = late.length - limit;
  const nextWeek = quickDates(today).at(-1);

  // 押した行やボタンは消えるので、キーボードの居場所をなくさないよう見出しへ移す
  function focusHeading() {
    headingRef.current?.focus({ preventScroll: true });
  }

  const list = (label: string, items: readonly Task[]) => (
    <ul aria-label={label}>
      {items.map((task) => (
        <TodoRow
          key={task.id}
          task={task}
          today={today}
          statuses={statuses}
          onLeave={focusHeading}
        />
      ))}
    </ul>
  );

  return (
    <InboxSection
      title="今日やること"
      note={count > 0 ? `残り ${String(count)}` : undefined}
      headingRef={headingRef}
    >
      {late.length > 0 && (
        <>
          <h3 className="pt-1.5 text-xs font-semibold text-red-700">期限が過ぎています</h3>
          {list('期限が過ぎています', allLate ? late : late.slice(0, limit))}
          {rest > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line py-2">
              <SmallButton
                aria-expanded={allLate}
                onClick={() => {
                  setAllLate(!allLate);
                }}
              >
                {allLate ? `${String(limit)} 件だけにする` : `ほか ${String(rest)} 件を見る`}
              </SmallButton>
              {nextWeek !== undefined && (
                <SmallButton
                  title={shortDateLabel(nextWeek.date)}
                  onClick={() => {
                    focusHeading();
                    void moveTasksDueWithUndo(repositories, late, nextWeek.date);
                  }}
                  className="ml-auto"
                >
                  {`${String(late.length)} 件まとめて来週へ`}
                </SmallButton>
              )}
            </div>
          )}
        </>
      )}
      {due.length > 0 && (
        <>
          <h3 className="pt-2.5 text-xs font-semibold text-ink-muted">今日まで</h3>
          {list('今日まで', due)}
        </>
      )}
      {count === 0 && (
        <p className="py-2 text-sm text-ink-muted">
          {finishedSome ? '今日の分は、ぜんぶ終わりました。' : '今日までのものはありません。'}
        </p>
      )}
    </InboxSection>
  );
}
