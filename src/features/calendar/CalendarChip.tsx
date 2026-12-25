import { CheckSquareIcon as CheckSquare } from '../../components/icons';
import { eventTimeLabel, eventTitle, type EventOccurrence } from '../../domain/events';
import type { Task } from '../../domain/types';
import { barStyle, fillStyle } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { useEventColor, useTaskColor } from '../../state/itemColors';
import { TaskContextMenu } from '../tasks/TaskContextMenu';
import { EventContextMenu } from './EventContextMenu';
import { EVENT_DRAG_TYPE, type EventDragData } from './eventCopy';
import { openTaskOnClick } from '../tasks/taskClick';
import { openEventOnClick } from './eventClick';

/** 月表示のマスや終日の欄に出す、予定 1 つ（押すと編集の小窓） */
export function EventChip({
  occurrence,
  className,
}: {
  occurrence: EventOccurrence;
  /** 帯が前後の週へ続くときの角などを足す */
  className?: string;
}) {
  const { event } = occurrence;
  const color = useEventColor()(event);
  return (
    <EventContextMenu event={event}>
      <button
        // 終日・何日かにまたがる予定だけ帯の色で塗る（時刻のある予定は丸い印だけ）
        style={
          event.allDay || occurrence.startDate !== occurrence.endDate
            ? barStyle(color)
            : undefined
        }
        type="button"
        // 1 回押すと見るだけの表示、ダブルクリックで編集（2026-12-21 の依頼）
        onClick={(e) => {
          e.stopPropagation();
          openEventOnClick(e, event.id);
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
        // ドラッグで別の日へ移動（Ctrl・⌘ を押しながらなら複写）。落とす側は useEventDrop
        draggable
        onDragStart={(e) => {
          const data: EventDragData = { id: event.id, from: occurrence.startDate };
          e.dataTransfer.setData(EVENT_DRAG_TYPE, JSON.stringify(data));
          e.dataTransfer.effectAllowed = 'copyMove';
        }}
        className={cx(
          'flex w-full min-w-0 items-center gap-1 truncate rounded py-0.5 pr-1.5 pl-2 text-left text-xs',
          event.allDay || occurrence.startDate !== occurrence.endDate
            ? 'color-bar'
            : 'text-ink hover:bg-paper-sunken',
          className,
        )}
      >
        {!event.allDay && occurrence.startDate === occurrence.endDate && (
          <span
            style={fillStyle(color)}
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full"
          />
        )}
        {!event.allDay && <span className="shrink-0 tabular-nums">{event.startTime}</span>}
        <span className="truncate">{eventTitle(event)}</span>
        {/* 名前は中身の文字から決める（見えている「10:00 定例」と食い違わないよう aria-label は付けない）。
            時刻の範囲・終日は読み上げにだけ足す */}
        <span className="sr-only">{`、${eventTimeLabel(event)}`}</span>
      </button>
    </EventContextMenu>
  );
}

/** カレンダーに出すタスク 1 つ（押すとタスクの詳細） */
export function TaskChip({
  task,
  onOpen,
  className,
}: {
  task: Task;
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
  className?: string;
}) {
  const colorOf = useTaskColor();
  return (
    <TaskContextMenu task={task}>
      <button
        type="button"
        // 1 回押すと見るだけの表示、ダブルクリックで編集（2026-12-21 の依頼）
        onClick={(e) => {
          e.stopPropagation();
          openTaskOnClick(e, task.id, onOpen);
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
        aria-label={`タスク「${task.title}」`}
        // タスクの帯の枠は残す（2026-12-21：色の印の枠だけ消し、帯の枠は戻した）
        className={cx(
          'flex w-full min-w-0 items-center gap-1 truncate rounded bg-paper-raised px-1.5 py-0.5 text-left text-xs text-ink ring-1 ring-line hover:bg-paper-sunken',
          className,
        )}
      >
        <span
          style={fillStyle(colorOf(task))}
          aria-hidden="true"
          className="h-3 w-1 shrink-0 rounded-full"
        />
        <CheckSquare aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
        {task.dueTime !== null && <span className="shrink-0 tabular-nums">{task.dueTime}</span>}
        <span className="truncate">{task.title}</span>
      </button>
    </TaskContextMenu>
  );
}
