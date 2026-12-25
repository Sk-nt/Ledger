import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  DAY_MINUTES,
  DEFAULT_EVENT_MINUTES,
  fromMinutes,
  layoutTimed,
  snapMinutes,
  taskTime,
  toMinutes,
} from '../../domain/agenda';
import { layoutSpans } from '../../domain/calendar';
import { eventTitle, occurrencesBetween, type EventOccurrence } from '../../domain/events';
import { WEEKDAY_LABELS } from '../../domain/recurrence';
import { DEFAULT_CALENDAR_SETTINGS, holidayName } from '../../domain/workdays';
import { useCalendarSettings } from '../../state/liveData';
import { eventColor } from '../../domain/calendarLists';
import { taskColor } from '../../domain/taskColor';
import type { CalendarEvent, DateOnly, Task } from '../../domain/types';
import { barProps } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { parseDateOnly } from '../../lib/date';
import { useNow } from '../../state/clock';
import { openNewEvent } from '../../state/eventDialog';
import { useRepositories } from '../../state/repositoriesContext';
import { reportActionError } from '../tasks/taskActions';
import { EventChip, TaskChip } from './CalendarChip';
import { multiDaySpans, singleDaySpans } from './spanItems';
import { DayContextMenu } from './DayContextMenu';
import { showUndoToast } from '../../state/toastStore';
import { copyInput, isRepeating } from './eventCopy';
import { dayAtPointer, useEventDrop, wantsCopy } from './useEventDrop';
import { EventContextMenu } from './EventContextMenu';
import { openTaskOnClick } from '../tasks/taskClick';
import { openEventOnClick } from './eventClick';

/** 1 時間の高さ（px） */
const HOUR_PX = 48;
const PX_PER_MINUTE = HOUR_PX / 60;
/** 時刻のタスクの長さ（分）。タスクには終わりの時刻がないので、この長さで置く */
const TASK_MINUTES = 30;
/** これより低い帯（45 分より短い予定）は、題名と始まりの時刻を 1 行に並べる。2 行では字が切れるため（2026-12-25） */
const TWO_LINES_PX = 45 * PX_PER_MINUTE;
/** 帯の字 1 行の高さ（text-xs）と、帯の上下の余白（py-0.5） */
const LINE_PX = 16;
const BLOCK_PADDING_PX = 4;
/** 開いたときに見せる時刻 */
const SCROLL_TO_HOUR = 8;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

type Drag =
  | { kind: 'create'; day: number; anchor: number; current: number }
  | {
      kind: 'move';
      event: CalendarEvent;
      day: number;
      start: number;
      duration: number;
      grab: number;
      x: number;
      y: number;
      moved: boolean;
    }
  | { kind: 'resize'; event: CalendarEvent; day: number; start: number; end: number };

function isTimed(occurrence: EventOccurrence): boolean {
  return !occurrence.event.allDay && occurrence.startDate === occurrence.endDate;
}

function timeRange(start: number, end: number): string {
  return `${fromMinutes(start)}〜${fromMinutes(end)}`;
}

/** 分の長さを帯の高さ（px）にする。短くても 1 行は読める高さを残す */
function blockHeight(start: number, end: number): number {
  return Math.max(20, (end - start) * PX_PER_MINUTE);
}

/**
 * 予定の帯の中の題名と時刻。高いときは題名を入るだけ折り返し、時刻は 1 行残す。
 * 横に並んで狭いとき（@container の幅）は、始まりの時刻だけにする
 */
function BlockText({ title, start, end }: { title: string; start: number; end: number }) {
  const height = blockHeight(start, end);
  if (height < TWO_LINES_PX) {
    return (
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 truncate font-medium">{title}</span>
        <span className="shrink-0 tabular-nums @max-[5rem]:hidden">{fromMinutes(start)}</span>
      </span>
    );
  }
  const titleLines = Math.max(1, Math.floor((height - BLOCK_PADDING_PX) / LINE_PX) - 1);
  return (
    <>
      <span
        className="line-clamp-1 shrink-0 font-medium wrap-anywhere"
        style={{ WebkitLineClamp: titleLines }}
      >
        {title}
      </span>
      <span className="shrink-0 whitespace-nowrap tabular-nums">
        {fromMinutes(start)}
        <span className="@max-[5.75rem]:hidden">{`〜${fromMinutes(end)}`}</span>
      </span>
    </>
  );
}

/**
 * 日・週の表示。上に終日の欄、下に 0〜24 時の目盛りを縦に並べ、時刻のある予定とタスクを置く。
 * マウスで空いた時間をドラッグすると予定を作り、予定をドラッグすると動かし、下の端をドラッグすると終わりを変える。
 * 繰り返しの予定は、時刻だけを変える（日をまたいで動かすと、全部の回の日付がずれるため）
 */
/**
 * 今の時刻の赤い線。時計に合わせて 30 秒ごとに描き直すのはここだけにする
 * （2026-12-21。前は時間の表全体を描き直していた）
 */
function NowLine() {
  const now = useNow();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-red-600"
      style={{ top: nowMinutes * PX_PER_MINUTE }}
    >
      <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-red-600" />
    </div>
  );
}

export function TimeGrid({
  days,
  today,
  events,
  tasks,
  onOpenTask,
  onShowDay,
}: {
  days: readonly DateOnly[];
  today: DateOnly;
  events: readonly CalendarEvent[];
  tasks: readonly Task[];
  onOpenTask: (id: string, mode?: 'view' | 'edit') => void;
  onShowDay: (date: DateOnly) => void;
}) {
  const repositories = useRepositories();
  const scrollRef = useRef<HTMLDivElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const { onDragOver, drop } = useEventDrop();

  useEffect(() => {
    const scroller = scrollRef.current;
    if (scroller) scroller.scrollTop = SCROLL_TO_HOUR * HOUR_PX - 8;
  }, []);

  const first = days[0] ?? today;
  const last = days.at(-1) ?? today;
  const live = useCalendarSettings();
  const settings = live.status === 'ready' ? live.data : DEFAULT_CALENDAR_SETTINGS;
  const occurrences = occurrencesBetween(events, first, last, settings);
  // 何日かにまたがる帯と、その日だけの終日のものを一緒に段へ割り当てる（空いた上の段に入る）
  const allDaySpans = layoutSpans(days, [
    ...multiDaySpans(occurrences, tasks),
    ...singleDaySpans(days, occurrences, tasks, false),
  ]);
  const allDayLanes = allDaySpans.reduce((max, span) => Math.max(max, span.lane + 1), 0);

  /** ポインターの位置を、列（日）の番号と 0 時からの分にする */
  function pointAt(clientX: number, clientY: number): { day: number; minutes: number } {
    const rect = columnsRef.current?.getBoundingClientRect();
    if (!rect) return { day: 0, minutes: 0 };
    const width = rect.width / days.length;
    const day = Math.min(days.length - 1, Math.max(0, Math.floor((clientX - rect.left) / width)));
    return { day, minutes: (clientY - rect.top) / PX_PER_MINUTE };
  }

  function capture(event: PointerEvent) {
    columnsRef.current?.setPointerCapture(event.pointerId);
  }

  function handleBackgroundDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    const { day, minutes } = pointAt(event.clientX, event.clientY);
    const start = Math.floor(minutes / 15) * 15;
    capture(event);
    setDrag({ kind: 'create', day, anchor: start, current: start });
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    if (drag === null) return;
    const { day, minutes } = pointAt(event.clientX, event.clientY);
    if (drag.kind === 'create') {
      setDrag({ ...drag, current: Math.min(DAY_MINUTES, Math.max(0, snapMinutes(minutes))) });
    } else if (drag.kind === 'move') {
      const moved =
        drag.moved || Math.abs(event.clientX - drag.x) > 4 || Math.abs(event.clientY - drag.y) > 4;
      const start = Math.min(
        DAY_MINUTES - drag.duration,
        Math.max(0, snapMinutes(minutes - drag.grab)),
      );
      // 繰り返しの予定は、移動では日を変えない（時刻だけ）。Ctrl・⌘ を押しながらの複写なら別の日へも置ける
      const fixedDay = isRepeating(drag.event) && !wantsCopy(event);
      setDrag({ ...drag, moved, start, day: fixedDay ? drag.day : day });
    } else {
      setDrag({
        ...drag,
        end: Math.min(DAY_MINUTES, Math.max(drag.start + 15, snapMinutes(minutes))),
      });
    }
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    if (drag === null) return;
    setDrag(null);
    const date = days[drag.day] ?? first;
    if (drag.kind === 'create') {
      const start = Math.min(drag.anchor, drag.current);
      let end = Math.max(drag.anchor, drag.current);
      // ほとんど動かさずに離したら、30 分の予定にする（2026-12-24 の依頼）
      if (end - start < 15) end = Math.min(DAY_MINUTES - 1, start + DEFAULT_EVENT_MINUTES);
      openNewEvent({
        allDay: false,
        startDate: date,
        startTime: fromMinutes(start),
        endDate: date,
        endTime: fromMinutes(end),
      });
      return;
    }
    if (drag.kind === 'move' && !drag.moved) {
      // 1 回押すと見るだけの表示、ダブルクリックで編集（2026-12-21 の依頼）
      openEventOnClick({ detail: 1 }, drag.event.id);
      return;
    }
    // Ctrl（⌘）を押しながら離したら、動かさずに、置いた日・時刻へ複写する（2026-12-17）
    if (drag.kind === 'move' && wantsCopy(event)) {
      const title = eventTitle(drag.event);
      repositories.events
        .create({
          ...copyInput(drag.event, date),
          startTime: fromMinutes(drag.start),
          endTime: fromMinutes(drag.start + drag.duration),
        })
        .then((created) => {
          showUndoToast(`予定「${title}」を複写しました`, () =>
            repositories.events.remove(created.id),
          );
        })
        .catch((error: unknown) => {
          reportActionError(error, '予定を複写できませんでした。もう一度お試しください');
        });
      return;
    }
    const { id, startDate, endDate, startTime, endTime } = drag.event;
    const title = eventTitle(drag.event);
    const repeating = isRepeating(drag.event);
    const before = { startDate, endDate, startTime, endTime };
    const after =
      drag.kind === 'move'
        ? {
            ...before,
            ...(repeating ? {} : { startDate: date, endDate: date }),
            startTime: fromMinutes(drag.start),
            endTime: fromMinutes(drag.start + drag.duration),
          }
        : { ...before, endTime: fromMinutes(drag.end) };
    // つかんで元の所へ戻したときは、何もしない
    if (
      after.startDate === startDate &&
      after.startTime === startTime &&
      after.endTime === endTime
    ) {
      return;
    }
    // 繰り返しの予定は全部の回が変わるので、そのことと「元に戻す」を出す（2026-12-25）
    const subject = repeating ? `「${title}」のすべての回` : `予定「${title}」`;
    const message =
      drag.kind === 'resize'
        ? `${subject}の終わりを ${after.endTime} に変えました`
        : repeating
          ? `${subject}の時刻を ${after.startTime} に変えました`
          : `${subject}を移動しました`;
    repositories.events
      .update(id, after)
      .then(() => {
        showUndoToast(message, () => repositories.events.update(id, before).then(() => undefined));
      })
      .catch((error: unknown) => {
        reportActionError(error, '予定を動かせませんでした。もう一度お試しください');
      });
  }

  function startMove(event: PointerEvent, calendarEvent: CalendarEvent, day: number) {
    mouseRef.current = event.pointerType === 'mouse';
    event.stopPropagation();
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    const start = toMinutes(calendarEvent.startTime);
    const duration = Math.max(15, toMinutes(calendarEvent.endTime) - start);
    const { minutes } = pointAt(event.clientX, event.clientY);
    capture(event);
    setDrag({
      kind: 'move',
      event: calendarEvent,
      day,
      start,
      duration,
      grab: minutes - start,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    });
  }

  function startResize(event: PointerEvent, calendarEvent: CalendarEvent, day: number) {
    event.stopPropagation();
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    capture(event);
    setDrag({
      kind: 'resize',
      event: calendarEvent,
      day,
      start: toMinutes(calendarEvent.startTime),
      end: toMinutes(calendarEvent.endTime),
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg ring-1 ring-line">
      {/* 曜日と日付。押すとその日の表示へ */}
      <div className="flex border-b border-line bg-paper-sunken [scrollbar-gutter:stable] overflow-y-hidden">
        <div className="w-14 shrink-0" />
        <div
          className="grid flex-1"
          style={{ gridTemplateColumns: `repeat(${String(days.length)}, minmax(0, 1fr))` }}
        >
          {days.map((date) => {
            const day = parseDateOnly(date);
            return (
              <button
                key={date}
                type="button"
                onClick={() => {
                  onShowDay(date);
                }}
                title="この日を 1 日で見る"
                className="flex flex-col items-center py-1.5 text-xs text-ink-muted hover:text-ink"
              >
                {/* 名前は見えている文字から作る（「日曜日、13日の予定を 1 日で見る」と読む） */}
                <span>
                  {WEEKDAY_LABELS[day.getDay()]}
                  <span className="sr-only">曜日、</span>
                </span>
                <span
                  className={cx(
                    'mt-0.5 flex size-7 items-center justify-center rounded-full text-sm',
                    date === today ? 'bg-ai-fill font-semibold text-on-ai-fill' : 'text-ink',
                  )}
                >
                  {day.getDate()}
                </span>
                <span className="sr-only">日</span>
                {holidayName(date, settings) !== null && (
                  <span className="max-w-full truncate px-1 text-[0.6875rem] text-red-700">
                    {holidayName(date, settings)}
                  </span>
                )}
                <span className="sr-only">の予定を 1 日で見る</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 終日の欄（終日・何日かにまたがる予定と、日付だけのタスク） */}
      <div className="flex border-b border-line [scrollbar-gutter:stable] overflow-y-hidden">
        <div className="flex w-14 shrink-0 items-start justify-end px-1.5 py-1 text-[0.6875rem] text-ink-muted">
          終日
        </div>
        {/* 何日かにまたがる予定・タスクは 1 本の帯に、その日だけのものは 1 日ぶんの帯にして、空いた上の段から詰める */}
        <DayContextMenu dateAt={(event) => dayAtPointer(event, days)}>
          <div
            onDragOver={onDragOver}
            onDrop={(event) => {
              drop(event, dayAtPointer(event, days));
            }}
            className="grid max-h-32 flex-1 overflow-y-auto"
            style={{
              gridTemplateColumns: `repeat(${String(days.length)}, minmax(0, 1fr))`,
              // 何もない週でも、終日の段の高さを少し残す
              gridTemplateRows: `repeat(${String(allDayLanes)}, auto) minmax(${allDayLanes === 0 ? '2rem' : '0.25rem'}, auto)`,
            }}
          >
            {days.map((date, column) => (
              <div
                key={`line-${date}`}
                aria-hidden="true"
                style={{ gridColumn: column + 1, gridRow: '1 / -1' }}
                className="border-l border-line"
              />
            ))}
            {allDaySpans.map((span) => (
              <div
                key={span.key}
                style={{
                  gridColumn: `${String(span.startColumn + 1)} / ${String(span.endColumn + 2)}`,
                  gridRow: span.lane + 1,
                }}
                className="min-w-0 px-0.5 pt-0.5"
              >
                {span.item.kind === 'event' ? (
                  <EventChip
                    occurrence={span.item.occurrence}
                    className={cx(
                      span.continuesBefore && 'rounded-l-none',
                      span.continuesAfter && 'rounded-r-none',
                    )}
                  />
                ) : (
                  <TaskChip
                    task={span.item.task}
                    onOpen={onOpenTask}
                    className={cx(
                      span.continuesBefore && 'rounded-l-none',
                      span.continuesAfter && 'rounded-r-none',
                    )}
                  />
                )}
              </div>
            ))}
          </div>
        </DayContextMenu>
      </div>

      {/* 時刻の目盛り */}
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
      >
        <div className="relative w-14 shrink-0" style={{ height: 24 * HOUR_PX }}>
          {HOURS.slice(1).map((hour) => (
            <span
              key={hour}
              className="absolute right-1.5 -translate-y-1/2 text-[0.6875rem] text-ink-muted tabular-nums"
              style={{ top: hour * HOUR_PX }}
            >
              {`${String(hour)}:00`}
            </span>
          ))}
        </div>
        {/* 右クリックで、コピーした予定をその日に貼り付ける（時刻はコピーした予定のまま） */}
        <DayContextMenu dateAt={(event) => days[pointAt(event.clientX, event.clientY).day] ?? null}>
          <div
            ref={columnsRef}
            onPointerDown={handleBackgroundDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            onPointerCancel={() => {
              setDrag(null);
            }}
            className={cx('relative grid flex-1 select-none', drag !== null && 'cursor-grabbing')}
            style={{
              height: 24 * HOUR_PX,
              gridTemplateColumns: `repeat(${String(days.length)}, minmax(0, 1fr))`,
            }}
          >
            {days.map((date, dayIndex) => {
              const timed = occurrences.filter((o) => isTimed(o) && o.startDate === date);
              const timedTasks = tasks.filter((task) => taskTime(task)?.date === date);
              const items = [
                ...timed.map((o) => ({
                  key: `e:${o.event.id}`,
                  start: toMinutes(o.event.startTime),
                  end: toMinutes(o.event.endTime),
                })),
                ...timedTasks.map((task) => {
                  const start = toMinutes(task.dueTime ?? '00:00');
                  return { key: `t:${task.id}`, start, end: start + TASK_MINUTES };
                }),
              ];
              const layout = new Map(layoutTimed(items).map((l) => [l.key, l]));
              const place = (key: string, start: number, end: number) => {
                const slot = layout.get(key) ?? { lane: 0, lanes: 1 };
                return {
                  top: start * PX_PER_MINUTE,
                  height: blockHeight(start, end),
                  left: `calc(${String((slot.lane / slot.lanes) * 100)}% + 2px)`,
                  width: `calc(${String(100 / slot.lanes)}% - 4px)`,
                };
              };
              return (
                <div
                  key={date}
                  aria-label={`${date} の時刻の予定`}
                  role="group"
                  className="relative border-l border-line"
                >
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      aria-hidden="true"
                      className="absolute inset-x-0 border-t border-line/70"
                      style={{ top: hour * HOUR_PX }}
                    />
                  ))}
                  {timed.map((o) => {
                    const ev = o.event;
                    const start = toMinutes(ev.startTime);
                    const end = toMinutes(ev.endTime);
                    const dragging =
                      drag !== null && drag.kind !== 'create' && drag.event.id === ev.id;
                    return (
                      <div
                        key={ev.id}
                        className={cx('@container absolute z-10', dragging && 'opacity-40')}
                        style={place(`e:${ev.id}`, start, end)}
                      >
                        <EventContextMenu event={ev}>
                          <button
                            style={barProps(eventColor(ev)).style}
                            type="button"
                            aria-label={`${eventTitle(ev)}、${timeRange(start, end)}`}
                            onPointerDown={(e) => {
                              startMove(e, ev, dayIndex);
                            }}
                            onClick={(e) => {
                              if (!mouseRef.current) openEventOnClick(e, ev.id);
                            }}
                            className={cx(
                              'flex size-full flex-col overflow-hidden rounded-md px-1.5 py-0.5 text-left text-xs shadow-sm',
                              barProps(eventColor(ev)).className,
                            )}
                          >
                            <BlockText title={eventTitle(ev)} start={start} end={end} />
                          </button>
                        </EventContextMenu>
                        <span
                          aria-hidden="true"
                          onPointerDown={(e) => {
                            startResize(e, ev, dayIndex);
                          }}
                          className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"
                        />
                      </div>
                    );
                  })}
                  {timedTasks.map((task) => {
                    const start = toMinutes(task.dueTime ?? '00:00');
                    return (
                      <div
                        key={task.id}
                        className="absolute z-10"
                        style={place(`t:${task.id}`, start, start + TASK_MINUTES)}
                      >
                        <button
                          type="button"
                          aria-label={`タスク「${task.title}」、${task.dueTime ?? ''}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                          }}
                          onClick={(event) => {
                            openTaskOnClick(event, task.id, onOpenTask);
                          }}
                          // 帯の枠と影は残す（2026-12-21：色の丸の枠だけ消し、帯の枠は戻した）
                          className="flex size-full items-start gap-1 overflow-hidden rounded-md bg-paper-raised px-1.5 py-0.5 text-left text-xs text-ink shadow-sm ring-1 ring-line"
                        >
                          <span
                            style={barProps(taskColor(task)).style}
                            aria-hidden="true"
                            className={cx(
                              'mt-0.5 h-3 w-1 shrink-0 rounded-full',
                              barProps(taskColor(task)).className,
                            )}
                          />
                          <span className="truncate">{task.title}</span>
                        </button>
                      </div>
                    );
                  })}
                  {/* ドラッグ中の予定・作る予定の見本 */}
                  {drag !== null &&
                    drag.day === dayIndex &&
                    drag.kind !== 'resize' &&
                    (drag.kind === 'create' || drag.moved) && (
                      <PreviewBlock
                        start={
                          drag.kind === 'create' ? Math.min(drag.anchor, drag.current) : drag.start
                        }
                        end={
                          drag.kind === 'create'
                            ? Math.max(
                                drag.anchor,
                                drag.current,
                                Math.min(drag.anchor, drag.current) + 15,
                              )
                            : drag.start + drag.duration
                        }
                        title={drag.kind === 'create' ? '新しい予定' : eventTitle(drag.event)}
                      />
                    )}
                  {drag !== null && drag.kind === 'resize' && drag.day === dayIndex && (
                    <PreviewBlock
                      start={drag.start}
                      end={drag.end}
                      title={eventTitle(drag.event)}
                    />
                  )}
                  {date === today && <NowLine />}
                </div>
              );
            })}
          </div>
        </DayContextMenu>
      </div>
    </div>
  );
}

function PreviewBlock({ start, end, title }: { start: number; end: number; title: string }) {
  const height = blockHeight(start, end);
  const oneLine = height < TWO_LINES_PX;
  return (
    <div
      aria-hidden="true"
      className={cx(
        'pointer-events-none absolute inset-x-0.5 z-30 flex overflow-hidden rounded-md bg-ai-fill/85 px-1.5 py-0.5 text-xs text-on-ai-fill shadow-lg',
        oneLine ? 'items-center gap-1.5' : 'flex-col',
      )}
      style={{ top: start * PX_PER_MINUTE, height }}
    >
      <span className="min-w-0 truncate font-medium">{title}</span>
      {/* 動かしている間は、終わりの時刻も見えるようにする */}
      <span className="shrink-0 tabular-nums">{timeRange(start, end)}</span>
    </div>
  );
}
