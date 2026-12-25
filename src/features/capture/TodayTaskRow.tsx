import * as Popover from '@radix-ui/react-popover';
import { differenceInCalendarDays } from 'date-fns';
import { useRef, useState } from 'react';
import { EllipsisIcon as Ellipsis } from '../../components/icons';
import { isOverdue } from '../../domain/completion';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, StatusDef, Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { parseDateOnly } from '../../lib/date';
import { useRepositories } from '../../state/repositoriesContext';
import { useTaskPanel } from '../../state/taskPanel';
import { completeTaskWithUndo, moveTasksDueWithUndo } from '../tasks/taskActions';
import { openTaskOnClick } from '../tasks/taskClick';
import { TaskContextMenu } from '../tasks/TaskContextMenu';
import { quickDates } from './captureActions';
import { Glow } from './Glow';
import { SmallButton } from './SmallButton';

/** 右端の添え書き。過ぎたものは「3日前」（full は「12月25日(金)・3日前まで」）、今日のものは時刻だけ */
function dueNote(task: Task, today: DateOnly): { short: string; full: string } | null {
  if (task.dueDate === null) return null;
  if (task.dueDate >= today) {
    if (task.dueTime === null) return null;
    const text = `${task.dueTime} まで`;
    return { short: text, full: text };
  }
  const days = differenceInCalendarDays(parseDateOnly(today), parseDateOnly(task.dueDate));
  const short = days === 1 ? '昨日' : `${String(days)}日前`;
  return { short, full: `${shortDateLabel(task.dueDate)}・${short}まで` };
}

/** 「…」：今日・明日・来週へ送る */
function MoveMenu({
  title,
  dates,
  onMove,
}: {
  title: string;
  dates: ReturnType<typeof quickDates>;
  onMove: (date: DateOnly) => void;
}) {
  const [open, setOpen] = useState(false);
  // 送ると行が消えるので、閉じたあとに「…」へフォーカスを戻さない
  const movedRef = useRef(false);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        movedRef.current = false;
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <SmallButton square aria-label={`「${title}」の日を変える`} title="日を変える">
          <Ellipsis aria-hidden="true" className="size-4" />
        </SmallButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={`「${title}」の日を変える`}
          align="end"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            if (movedRef.current) event.preventDefault();
          }}
          className="z-40 min-w-40 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line focus:outline-none"
        >
          {dates.map(({ label, date }) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                movedRef.current = true;
                setOpen(false);
                onMove(date);
              }}
              className="flex min-h-8 w-full items-center justify-between gap-4 rounded px-2 text-left text-sm text-ink hover:bg-paper-sunken"
            >
              {label}へ<span className="text-xs text-ink-muted">{shortDateLabel(date)}</span>
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * 「今日」のタスク 1 件（1 行。2026-12-25 の依頼）。チェックで完了、題名でタスクの小窓。
 * 日を送るボタンは、マウスを乗せたときと、キーボードで入ったときに、右端の添え書きと入れ替わる。
 * 指の操作では「…」だけをいつも出す
 */
export function TodayTaskRow({
  task,
  time,
  today,
  now,
  statuses,
  onLeave,
}: {
  task: Task;
  /** 左の時刻の欄に出す時刻（時刻の順に並べる所だけ） */
  time?: string | undefined;
  today: DateOnly;
  now: Date;
  statuses: readonly StatusDef[];
  /** この行が一覧から動く操作をした */
  onLeave: () => void;
}) {
  const repositories = useRepositories();
  const { openTask } = useTaskPanel();
  // 保存が終わって行が消えるまでの間、押したことが分かるようにする
  const [completing, setCompleting] = useState(false);
  const title = task.title === '' ? '無題' : task.title;
  const note = dueNote(task, today);
  const dates = quickDates(today).filter(({ date }) => date !== task.dueDate);
  // 過ぎたものは「今日へ」、今日のものは「明日へ」を、すぐ押せるようにする
  const [first] = dates;

  async function complete() {
    onLeave();
    setCompleting(true);
    await completeTaskWithUndo(repositories, task, statuses);
    setCompleting(false);
  }

  function move(date: DateOnly) {
    onLeave();
    void moveTasksDueWithUndo(repositories, [task], date);
  }

  return (
    <TaskContextMenu task={task}>
      <li className="group/row relative isolate -mx-2 flex min-h-9 items-center gap-2 rounded-md px-2 hover:bg-paper-sunken has-focus-visible:bg-paper-sunken">
        <Glow className="inset-0 rounded-md" />
        {time !== undefined && (
          <span className="w-14 shrink-0 text-sm text-ink-muted tabular-nums">{time}</span>
        )}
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
        <div className="min-w-0 flex-1">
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
        </div>
        {note !== null && (
          <span
            title={note.full}
            className={cx(
              'shrink-0 text-xs',
              isOverdue(task, statuses, now) ? 'text-red-700' : 'text-ink-muted',
            )}
          >
            <span aria-hidden="true">{note.short}</span>
            <span className="sr-only">{note.full}</span>
          </span>
        )}
        <div className="absolute inset-y-0 right-2 flex items-center gap-1 bg-paper-sunken pl-2 opacity-0 group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 has-data-[state=open]:opacity-100 pointer-coarse:static pointer-coarse:bg-transparent pointer-coarse:pl-0 pointer-coarse:opacity-100">
          {first !== undefined && (
            <SmallButton
              aria-label={`「${title}」を${first.label}へ`}
              title={shortDateLabel(first.date)}
              onClick={() => {
                move(first.date);
              }}
              className="pointer-coarse:hidden"
            >
              {first.label}へ
            </SmallButton>
          )}
          <MoveMenu title={title} dates={dates} onMove={move} />
        </div>
      </li>
    </TaskContextMenu>
  );
}
