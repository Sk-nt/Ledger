import { format } from 'date-fns';
import { ja } from 'date-fns/locale/ja';
import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { taskSpan } from '../../../domain/calendar';
import { isTaskDone } from '../../../domain/task';
import { taskColor } from '../../../domain/taskColor';
import type { DateOnly, StatusDef, Task } from '../../../domain/types';
import { barProps } from '../../../lib/colors';
import { cx } from '../../../lib/cx';
import { parseDateOnly, toDateOnly } from '../../../lib/date';
import { useNow } from '../../../state/clock';
import { TaskContextMenu } from '../../tasks/TaskContextMenu';
import { openTaskOnClick } from '../../tasks/taskClick';

/** 1 時間の高さ（px） */
const HOUR_HEIGHT = 48;
const DAY_MINUTES = 24 * 60;
/** 時刻が 1 つだけのタスクの長さ（分） */
const DEFAULT_MINUTES = 60;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function displayTitle(task: Task): string {
  return task.title === '' ? '無題' : task.title;
}

function minutesOf(time: string): number {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

function clock(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

interface Block {
  task: Task;
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

/**
 * その日の時刻のあるタスクを、縦の時間の位置に置く。
 * 開始日がその日で開始時刻があればそこから、期日がその日で期日の時刻があればそこまで。
 * 片方しかないときは 1 時間の長さにする。重なるものは横に並べる
 */
function dayBlocks(tasks: readonly Task[], date: DateOnly): Block[] {
  const blocks: Omit<Block, 'lane' | 'lanes'>[] = [];
  for (const task of tasks) {
    const startAt =
      task.startDate === date && task.startTime !== null ? minutesOf(task.startTime) : null;
    const endAt = task.dueDate === date && task.dueTime !== null ? minutesOf(task.dueTime) : null;
    if (startAt === null && endAt === null) continue;
    let start = startAt ?? Math.max(0, (endAt ?? 0) - DEFAULT_MINUTES);
    let end =
      endAt ??
      (task.dueDate !== null && task.dueDate > date
        ? DAY_MINUTES
        : Math.min(DAY_MINUTES, start + DEFAULT_MINUTES));
    if (end <= start) end = Math.min(DAY_MINUTES, start + 30);
    if (end - start < 30) start = Math.max(0, end - 30);
    blocks.push({ task, start, end });
  }
  blocks.sort((a, b) => a.start - b.start || b.end - a.end);

  // 重なるまとまりごとに、横の列を割り当てる
  const result: Block[] = [];
  let cluster: Block[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = cluster.reduce((max, block) => Math.max(max, block.lane + 1), 1);
    for (const block of cluster) result.push({ ...block, lanes });
    cluster = [];
  };
  for (const block of blocks) {
    if (block.start >= clusterEnd && cluster.length > 0) flush();
    const laneEnds: number[] = [];
    for (const placed of cluster)
      laneEnds[placed.lane] = Math.max(laneEnds[placed.lane] ?? 0, placed.end);
    let lane = 0;
    while ((laneEnds[lane] ?? -1) > block.start) lane += 1;
    cluster.push({ ...block, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, block.end);
  }
  if (cluster.length > 0) flush();
  return result;
}

/** 1 日のタイムライン：0 時〜24 時を縦に並べ、縦にスクロールする。時刻のないタスクは上の「終日」に並べる */
export function DayTimeline({
  tasks,
  statuses,
  date,
  label,
  onOpen,
}: {
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
  date: DateOnly;
  label: string;
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
}) {
  // 1 日の表示は小さいので、時計に合わせてそのまま描き直す
  const now = useNow();
  const onDay = tasks.filter((task) => {
    const span = taskSpan(task);
    return span !== null && span.start <= date && date <= span.end;
  });
  const blocks = dayBlocks(onDay, date);
  const timed = new Set(blocks.map((block) => block.task.id));
  const allDay = onDay.filter((task) => !timed.has(task.id));
  const isToday = toDateOnly(now) === date;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // 開いたとき・日を変えたときは、今日なら今の少し前、ほかの日は 8 時のあたりを見せる
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollToStart = useEffectEvent(() => {
    const element = scrollRef.current;
    if (!element) return;
    const hour = isToday ? Math.max(0, now.getHours() - 1) : 8;
    element.scrollTop = hour * HOUR_HEIGHT;
  });
  // 日が変わったときだけ動かす（時計が進むたびに戻さない）
  useLayoutEffect(() => {
    scrollToStart();
  }, [date]);

  return (
    <div
      role="region"
      aria-label={`${label}のタイムライン`}
      className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-paper-raised"
    >
      <div className="flex border-b border-line">
        <div className="w-14 shrink-0 border-r border-line px-1 py-2 text-right text-[11px] text-ink-muted">
          終日
        </div>
        <ul
          aria-label={`${format(parseDateOnly(date), 'M月d日', { locale: ja })}の終日のタスク`}
          className="flex min-w-0 flex-1 flex-wrap gap-1 p-1.5"
        >
          {allDay.length === 0 && <li className="px-1 py-0.5 text-xs text-ink-muted">なし</li>}
          {allDay.map((task) => (
            <li key={task.id} className="min-w-0 max-w-full">
              <TaskContextMenu task={task}>
                <button
                  style={barProps(taskColor(task)).style}
                  type="button"
                  data-task-opener={task.id}
                  onClick={(event) => {
                    openTaskOnClick(event, task.id, onOpen);
                  }}
                  className={cx(
                    'flex h-6 max-w-full items-center truncate rounded px-2 text-xs font-medium',
                    barProps(taskColor(task)).className,
                    isTaskDone(task, statuses) && 'line-through opacity-60',
                  )}
                >
                  {displayTitle(task)}
                </button>
              </TaskContextMenu>
            </li>
          ))}
        </ul>
      </div>
      <div ref={scrollRef} className="max-h-[65vh] min-h-0 overflow-y-auto">
        <div className="relative flex" style={{ height: 24 * HOUR_HEIGHT }}>
          <div aria-hidden="true" className="w-14 shrink-0 border-r border-line">
            {HOURS.map((hour) => (
              <div
                key={hour}
                style={{ height: HOUR_HEIGHT }}
                className="-translate-y-2 pr-2 text-right text-[11px] text-ink-muted tabular-nums"
              >
                {hour === 0 ? '' : `${String(hour)}:00`}
              </div>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            {HOURS.map((hour) => (
              <div
                key={hour}
                aria-hidden="true"
                style={{ top: hour * HOUR_HEIGHT }}
                className="absolute inset-x-0 border-t border-line/60"
              />
            ))}
            {isToday && (
              <span
                aria-hidden="true"
                style={{ top: (nowMinutes / 60) * HOUR_HEIGHT }}
                className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-red-600"
              />
            )}
            <ul aria-label="時刻のあるタスク">
              {blocks.map((block) => {
                const height = Math.max(20, ((block.end - block.start) / 60) * HOUR_HEIGHT - 2);
                const title = displayTitle(block.task);
                const time = `${clock(block.start)}〜${clock(block.end)}`;
                return (
                  <li
                    key={block.task.id}
                    style={{
                      top: (block.start / 60) * HOUR_HEIGHT,
                      height,
                      left: `calc(${String((block.lane / block.lanes) * 100)}% + 2px)`,
                      width: `calc(${String(100 / block.lanes)}% - 4px)`,
                    }}
                    className="absolute z-10"
                  >
                    <TaskContextMenu task={block.task}>
                      <button
                        style={barProps(taskColor(block.task)).style}
                        type="button"
                        data-task-opener={block.task.id}
                        // 名前は中身の文字から決める（見えている文字と食い違わないよう aria-label は付けない）
                        title={`${title} ${time}`}
                        onClick={(event) => {
                          openTaskOnClick(event, block.task.id, onOpen);
                        }}
                        className={cx(
                          'flex size-full min-w-0 flex-col items-start overflow-hidden rounded px-2 py-0.5 text-left text-xs',
                          barProps(taskColor(block.task)).className,
                          isTaskDone(block.task, statuses) && 'line-through opacity-60',
                        )}
                      >
                        <span className="block h-4 w-full min-w-0 shrink-0 truncate font-medium">
                          {title}
                        </span>
                        <span className="sr-only">、</span>
                        {/* 短い帯では時刻を見せず、読み上げにだけ入れる */}
                        <span
                          className={
                            height >= 36
                              ? 'h-4 w-full min-w-0 shrink-0 truncate tabular-nums opacity-80'
                              : 'sr-only'
                          }
                        >
                          {time}
                        </span>
                      </button>
                    </TaskContextMenu>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
