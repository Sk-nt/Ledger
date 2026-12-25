import { calendarWeeks, layoutSpans, type SpanLayout } from '../../domain/calendar';
import { occurrencesBetween } from '../../domain/events';
import { WEEKDAY_LABELS } from '../../domain/recurrence';
import type { CalendarEvent, DateOnly, Task } from '../../domain/types';
import { parseDateOnly } from '../../lib/date';
import { cx } from '../../lib/cx';
import { hasInfoRow, visibleLanes } from '../../domain/monthLanes';
import { useLayoutEffect, useRef, useState } from 'react';
import { useCalendarSettings } from '../../state/liveData';
import { DEFAULT_CALENDAR_SETTINGS, holidayName } from '../../domain/workdays';
import { EventChip, TaskChip } from './CalendarChip';
import { DayListDialog } from './DayListDialog';
import { DayContextMenu } from './DayContextMenu';
import { dayAtPointer, useEventDrop } from './useEventDrop';
import { multiDaySpans, singleDaySpans, type CalendarItem } from './spanItems';

/** 帯 1 段の高さ（予定・タスクの 1 行と同じ） */
const LANE_CLASS = 'relative h-5 shrink-0';
/** マスの左右の余白（p-1 で 4px ずつ）と右の線（1px）。帯を次のマスへ伸ばすときに足す */
const CELL_GAP_PX = 9;
/** 日付の数字の幅（size-6） */
const DATE_PX = 24;
/** マスの中の幅がこれより狭いと、日付の横に祝日の名前などが入らないので、行を分ける */
const NARROW_CELL_PX = 100;
/** 日付の横の幅がこれより狭いと「ほか 12 件」が入らないので、「+12」と短く出す */
const MORE_LABEL_PX = 54;

/** 何日かにまたがる帯。始まりのマスに置き、横幅を続く日の数だけ伸ばす */
function SpanBar({
  span,
  onOpenTask,
}: {
  span: SpanLayout<CalendarItem>;
  onOpenTask: (id: string, mode?: 'view' | 'edit') => void;
}) {
  const days = span.endColumn - span.startColumn + 1;
  const edges = cx(
    span.continuesBefore && 'rounded-l-none',
    span.continuesAfter && 'rounded-r-none',
  );
  return (
    <div
      className="absolute inset-y-0 left-0 z-10"
      style={{ width: `calc(${String(days * 100)}% + ${String((days - 1) * CELL_GAP_PX)}px)` }}
    >
      {span.item.kind === 'event' ? (
        <EventChip occurrence={span.item.occurrence} className={edges} />
      ) : (
        <TaskChip task={span.item.task} onOpen={onOpenTask} className={edges} />
      )}
    </div>
  );
}

/** ホイールの量がこれを超えたら月を 1 つ動かす（トラックパッドの小さな動きでは動かさない） */
const WHEEL_THRESHOLD = 40;
/**
 * 月を動かしたあと、次に動かせるまでの時間（1 回のスクロールで何か月も飛ばないように）。
 * 2026-12-18 の依頼で、回し続けたときの間を 450ms → 200ms → 133ms（200ms の 2/3）→ 50ms（2026-12-21）と縮めた
 */
const WHEEL_COOLDOWN_MS = 50;

/**
 * ホイールで月を移ったときの動き（2026-12-24 の依頼）。次の月は右から、前の月は左から、少しだけすべって出る。
 * 日付が読めるようになってから動いているとぼやけて見えるので、短く、最後をのばさない曲線にする（小窓と同じ）
 */
const MONTH_SLIDE_PX = 24;
const MONTH_SLIDE_MS = 200;
const MONTH_SLIDE_EASING = 'cubic-bezier(0.35, 0.35, 0.3, 1)';

/**
 * 月の表示。日付のマスに、その日の予定とタスクを並べる。何日かにまたがる予定・タスクは、
 * 週ごとに段をそろえて 1 本の帯にする（2026-12-17。前は日ごとに別のものとして並べていた）。
 * マスの高さに入るだけ出し、入りきらない分だけ「ほか N 件」にする（2026-12-24 の依頼。前は 3 件まで）。
 * 祝日の名前と「ほか N 件」は日付と同じ行に出す（2026-12-25。前は下に足していて、次の週に重なっていた）。
 * マスの空いた所（か「ほか N 件」）を押すと、その日の予定とタスクの一覧を小窓で出す（2026-12-17 の依頼。
 * 前は終日の予定を作っていた。予定は一覧の「この日に予定を作成」で作る）
 */
export function MonthGrid({
  anchor,
  today,
  events,
  tasks,
  onOpenTask,
  onWheelMonth,
}: {
  anchor: DateOnly;
  today: DateOnly;
  events: readonly CalendarEvent[];
  tasks: readonly Task[];
  onOpenTask: (id: string, mode?: 'view' | 'edit') => void;
  /** ホイールで前（-1）・次（1）の月へ移る（2026-12-18 の依頼） */
  onWheelMonth?: (delta: -1 | 1) => void;
}) {
  const wheel = useRef({ total: 0, until: 0 });
  /** ホイールで移った向き。描き直したあとに動かして、null に戻す */
  const slide = useRef<-1 | 1 | null>(null);
  const [listDay, setListDay] = useState<DateOnly | null>(null);
  const { onDragOver, drop } = useEventDrop();
  const weeks = calendarWeeks(anchor, 'month');
  const first = weeks[0]?.[0] ?? anchor;
  const last = weeks.at(-1)?.[6] ?? anchor;
  const live = useCalendarSettings();
  const settings = live.status === 'ready' ? live.data : DEFAULT_CALENDAR_SETTINGS;
  const occurrences = occurrencesBetween(events, first, last, settings);
  const month = parseDateOnly(anchor).getMonth();
  // 表の大きさ。はじめは描く前に測り、窓の大きさが変わったら測り直す
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridHeight, setGridHeight] = useState(0);
  const [gridWidth, setGridWidth] = useState(0);
  useLayoutEffect(() => {
    const element = gridRef.current;
    if (!element) return;
    const measure = () => {
      setGridHeight(element.clientHeight);
      setGridWidth(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  // 新しい月を描いたら、画面に出る前に動かしはじめる。回し続けたときは、前の動きをやめて次を動かす
  useLayoutEffect(() => {
    const delta = slide.current;
    slide.current = null;
    const element = gridRef.current;
    if (delta === null || !element) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motion = element.animate(
      [
        { opacity: 0.3, transform: `translateX(${String(delta * MONTH_SLIDE_PX)}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: MONTH_SLIDE_MS, easing: MONTH_SLIDE_EASING, id: 'month-slide' },
    );
    return () => {
      motion.cancel();
    };
  }, [anchor]);
  const layouts = weeks.map((week) => {
    // 何日かにまたがる帯と、その日だけのもの（1 日ぶんの帯）を一緒に段へ割り当てる。
    // その日だけのものも空いた上の段に入るので、その日に帯がなければ上から詰まる
    const spans = layoutSpans(week, [
      ...multiDaySpans(occurrences, tasks),
      ...singleDaySpans(week, occurrences, tasks, true),
    ]);
    return {
      week,
      spans,
      lanes: spans.reduce((max, span) => Math.max(max, span.lane + 1), 0),
      holiday: week.some((date) => holidayName(date, settings) !== null),
    };
  });
  const cellWidth = gridWidth / 7 - CELL_GAP_PX;
  const narrow = cellWidth < NARROW_CELL_PX;
  const shortMore = narrow || (cellWidth - DATE_PX) / 2 < MORE_LABEL_PX;
  const { shown: shownByWeek, minRow } = visibleLanes(layouts, gridHeight, narrow);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg ring-1 ring-line">
      <div className="grid grid-cols-7 border-b border-line bg-paper-sunken text-center text-xs text-ink-muted">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className="py-1.5">
            {label}
          </div>
        ))}
      </div>
      <div
        ref={gridRef}
        role="grid"
        aria-label="月のカレンダー"
        onWheel={(event) => {
          if (!onWheelMonth || event.deltaY === 0 || event.ctrlKey) return;
          // 表の中がスクロールできる（マスに入りきらない）ときは、端に着くまで表の中をスクロールする
          const el = event.currentTarget;
          const down = event.deltaY > 0;
          const atEdge = down
            ? el.scrollTop + el.clientHeight >= el.scrollHeight - 1
            : el.scrollTop <= 0;
          if (!atEdge) return;
          const state = wheel.current;
          const now = event.timeStamp;
          if (now < state.until) return;
          // 向きが変わったら数え直す
          state.total =
            Math.sign(state.total) === Math.sign(event.deltaY)
              ? state.total + event.deltaY
              : event.deltaY;
          if (Math.abs(state.total) < WHEEL_THRESHOLD) return;
          state.total = 0;
          state.until = now + WHEEL_COOLDOWN_MS;
          slide.current = down ? 1 : -1;
          onWheelMonth(down ? 1 : -1);
        }}
        className="grid min-h-0 flex-1 overflow-y-auto"
        style={{ gridAutoRows: `minmax(${String(minRow)}px, 1fr)` }}
      >
        {layouts.map((layout, index) => {
          const { week, spans, lanes } = layout;
          // マスに出す段の数（それより下の段のものは「ほか N 件」）
          const shownLanes = shownByWeek[index] ?? lanes;
          // 狭いときに分ける行は、週の全部のマスに同じ高さで取る。取らないと、そのマスだけ帯の段が下にずれ、
          // 隣のマスから伸びた帯が祝日の名前に重なって隠れる
          const infoRow = hasInfoRow(layout, shownLanes, narrow);
          return (
            // 右クリックで、コピーした予定を貼り付け。予定をドラッグして落とすと移動（Ctrl・⌘ で複写）
            <DayContextMenu key={week[0]} dateAt={(event) => dayAtPointer(event, week)}>
              <div
                role="row"
                onDragOver={onDragOver}
                onDrop={(event) => {
                  drop(event, dayAtPointer(event, week));
                }}
                className="grid grid-cols-7 border-b border-line last:border-b-0"
              >
                {week.map((date, column) => {
                  const hidden = spans.filter(
                    (span) =>
                      span.lane >= shownLanes &&
                      span.startColumn <= column &&
                      column <= span.endColumn,
                  ).length;
                  const day = parseDateOnly(date);
                  const holiday = holidayName(date, settings);
                  const holidayLabel = holiday !== null && (
                    <span
                      title={holiday}
                      className="block h-4 min-w-0 truncate text-[0.6875rem] leading-4 text-red-700"
                    >
                      {holiday}
                    </span>
                  );
                  const moreButton = hidden > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setListDay(date);
                      }}
                      // 高さは 24px。狭いときの行（h-4）では、上下にはみ出させて押せる所を保つ
                      className="-my-1 h-6 shrink-0 rounded text-xs whitespace-nowrap text-ink-muted hover:bg-paper-sunken hover:text-ink"
                    >
                      {shortMore ? (
                        <>
                          <span aria-hidden="true">{`+${String(hidden)}`}</span>
                          <span className="sr-only">{`ほか ${String(hidden)} 件`}</span>
                        </>
                      ) : (
                        `ほか ${String(hidden)} 件`
                      )}
                    </button>
                  );
                  return (
                    <div
                      key={date}
                      role="gridcell"
                      onClick={() => {
                        setListDay(date);
                      }}
                      className={cx(
                        'flex min-w-0 cursor-pointer flex-col gap-0.5 border-r border-line p-1 last:border-r-0 hover:bg-paper-sunken/60',
                        day.getMonth() !== month && 'bg-paper-sunken/40',
                      )}
                    >
                      {/* マスの名前は中身の文字から決まる（見えている文字と食い違わないよう aria-label は付けない）。
                        先頭で「12月17日」と読み、見た目の日付の数字は読まない */}
                      <span className="sr-only">{`${String(day.getMonth() + 1)}月${String(day.getDate())}日`}</span>
                      <div className="grid h-6 shrink-0 grid-cols-[minmax(0,1fr)_1.5rem_minmax(0,1fr)] items-center">
                        <div className="min-w-0">{!narrow && holidayLabel}</div>
                        <span
                          aria-hidden="true"
                          className={cx(
                            'flex size-6 items-center justify-center rounded-full text-xs',
                            date === today
                              ? 'bg-ai-fill font-semibold text-on-ai-fill'
                              : day.getMonth() === month
                                ? 'text-ink'
                                : 'text-ink-muted',
                          )}
                        >
                          {day.getDate()}
                        </span>
                        <div className="flex min-w-0 justify-end">{!narrow && moreButton}</div>
                      </div>
                      {infoRow && (
                        // 下の余白は、すぐ下の帯と詰まって見えないように空ける（2026-12-22 の依頼）
                        <div className="mb-1 flex h-4 min-w-0 shrink-0 items-center justify-center gap-1">
                          {holidayLabel}
                          {moreButton}
                        </div>
                      )}
                      {/* 帯の段。帯はその週で始まるマスに置いて右へ伸ばし、ほかのマスは同じ高さを空けておく */}
                      {Array.from({ length: shownLanes }, (_, lane) => {
                        const span = spans.find(
                          (item) => item.lane === lane && item.startColumn === column,
                        );
                        return (
                          <div key={`lane-${String(lane)}`} className={LANE_CLASS}>
                            {span && <SpanBar span={span} onOpenTask={onOpenTask} />}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </DayContextMenu>
          );
        })}
      </div>
      <DayListDialog
        date={listDay}
        occurrences={occurrences}
        tasks={tasks}
        onOpenTask={onOpenTask}
        onClose={() => {
          setListDay(null);
        }}
      />
    </div>
  );
}
