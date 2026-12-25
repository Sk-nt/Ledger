import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import * as Popover from '@radix-ui/react-popover';
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  startOfMonth,
} from 'date-fns';
import { ja } from 'date-fns/locale/ja';
import {
  CaretLeftIcon as ChevronLeft,
  CaretRightIcon as ChevronRight,
} from '../../../components/icons';
import {
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from 'react';
import { Button } from '../../../components/ui/Button';
import { layoutWeek, moveTaskDates, taskSpan, type WeekSegment } from '../../../domain/calendar';
import { activeProjects } from '../../../domain/projects';
import { isTaskDone, type TaskPatch } from '../../../domain/task';
import {
  NO_PROJECT,
  TIMELINE_RANGES,
  daysBetween,
  resizeTaskDates,
  scrollSpan,
  shiftTimeline,
  type TimelineRange,
} from '../../../domain/timeline';
import type { DateOnly, Project, StatusDef, Task } from '../../../domain/types';
import { barStyle } from '../../../lib/colors';
import { cx } from '../../../lib/cx';
import { parseDateOnly, toDateOnly } from '../../../lib/date';
import { textWidth } from '../../../lib/textWidth';
import { useNow, useToday } from '../../../state/clock';
import { useTaskColor } from '../../../state/itemColors';
import { useRepositories } from '../../../state/repositoriesContext';
import { useTaskPanel } from '../../../state/taskPanel';
import { saveTaskPatch } from '../../tasks/taskActions';
import { TaskContextMenu } from '../../tasks/TaskContextMenu';
import { DayTimeline } from './DayTimeline';
import { openTaskOnClick } from '../../tasks/taskClick';
import { ProjectIcon } from '../../projects/ProjectIcon';

const RANGE_LABELS: Record<TimelineRange, string> = {
  day: '日',
  twoWeeks: '2週',
  month: '1か月',
};
const LABEL_WIDTH = 10;
/** 名前を帯の右に出す帯の、いちばん長い日数。これより長い帯は、名前を中に入れて省略する */
const OUTSIDE_NAME_MAX_DAYS = 2;
/** 右に出す名前の、いちばん広い幅（px）と、帯との間・次の帯との間を合わせた幅（px） */
const OUTSIDE_NAME_MAX_PX = 320;
const OUTSIDE_NAME_GAP_PX = 14;
/** 帯の右に出す名前の、左の余白（ml-1.5） */
const OUTSIDE_NAME_MARGIN_PX = 6;
/** 帯の中の、名前の左右の余白と帯どうしのすき間（px） */
const BAR_PADDING_PX = 20;

type DragKind = 'move' | 'start' | 'end';

/** Alt＋矢印キーで動かす向き */
const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowDown: 1,
};

const HINT =
  'Enter キーで詳細を開きます。Alt キーを押しながら、左右の矢印キーで日付を、上下の矢印キーでプロジェクトを動かします。帯の端のつまみは、左右の矢印キーで開始日・期日を 1 日ずつ動かします。';

interface Row {
  key: string;
  name: string;
  icon: string;
  project: Project | null;
}

function displayTitle(task: Task): string {
  return task.title === '' ? '無題' : task.title;
}

function dayLabel(date: DateOnly): string {
  return format(parseDateOnly(date), 'M月d日(E)', { locale: ja });
}

function spanLabel(task: Task): string {
  const span = taskSpan(task);
  if (span === null) return '';
  return span.start === span.end
    ? dayLabel(span.start)
    : `${dayLabel(span.start)}から${dayLabel(span.end)}まで`;
}

/** ドロップ先の id：「行のキー|日付」 */
function cellId(rowKey: string, date: DateOnly): string {
  return `${rowKey}|${date}`;
}

function parseCellId(id: UniqueIdentifier): { rowKey: string; date: DateOnly } {
  const [rowKey = NO_PROJECT, date = ''] = String(id).split('|');
  return { rowKey, date };
}

/** ドラッグする要素の id：「種類:タスク id」 */
function parseDragId(id: UniqueIdentifier): { kind: DragKind; taskId: string } {
  const [kind, taskId = ''] = String(id).split(':');
  return { kind: kind === 'start' || kind === 'end' ? kind : 'move', taskId };
}

const collisionDetection: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : closestCenter(args);
};

/**
 * 名前が帯に入らない短い帯なら、右の外に出す名前がふさぐ列の数。帯の中に入るなら 0
 * （2026-12-25 の依頼：短い帯の名前が読めるように）。
 * 期日を過ぎたばかりで、名前が今日の列にかかるタスクは、今日から先に名前を出せるだけ空ける。
 * 開いたときは今日が左端なので、空けないと名前の頭が切れる
 */
function outsideNameColumns(task: Task, dayPx: number, today: DateOnly): number {
  const span = taskSpan(task);
  if (span === null) return 0;
  const length = differenceInCalendarDays(parseDateOnly(span.end), parseDateOnly(span.start)) + 1;
  if (length > OUTSIDE_NAME_MAX_DAYS) return 0;
  const name = textWidth(displayTitle(task), '500 12px');
  if (name + BAR_PADDING_PX <= length * dayPx) return 0;
  const columns = Math.ceil((Math.min(name, OUTSIDE_NAME_MAX_PX) + OUTSIDE_NAME_GAP_PX) / dayPx);
  const daysLate = differenceInCalendarDays(parseDateOnly(today), parseDateOnly(span.end));
  return daysLate >= 1 && daysLate <= columns ? daysLate - 1 + columns : columns;
}

/** 帯の見た目。色は barStyle で入れる */
function barClass(task: Task, statuses: readonly StatusDef[]) {
  return cx(
    'color-bar flex h-6 min-w-0 items-center rounded px-2 text-left text-xs font-medium',
    isTaskDone(task, statuses) && 'color-bar-done',
  );
}

/** ドラッグ中のゴースト：いま離すとこうなる、という日付と行 */
interface Ghost {
  /** 新しい日付を入れたタスク */
  task: Task;
  rowKey: string;
}

/** ゴーストの段。同じ行なら元の帯の段、ほかの行なら重ならない段（なければ先頭） */
function ghostLane(
  segments: readonly WeekSegment[],
  taskId: string,
  startColumn: number,
  endColumn: number,
): number {
  const own = segments.find((segment) => segment.task.id === taskId);
  if (own) return own.lane;
  const lanes = segments.reduce((max, segment) => Math.max(max, segment.lane + 1), 1);
  for (let lane = 0; lane < lanes; lane += 1) {
    const free = segments.every(
      (s) => s.lane !== lane || s.endColumn < startColumn || s.startColumn > endColumn,
    );
    if (free) return lane;
  }
  return 0;
}

/** 帯を動かしている間、離したあとの位置と長さを点線の枠で見せる */
function GhostBar({
  ghost,
  days,
  segments,
  statuses,
}: {
  ghost: Ghost;
  days: readonly DateOnly[];
  segments: readonly WeekSegment[];
  statuses: readonly StatusDef[];
}) {
  const color = useTaskColor()(ghost.task);
  const [segment] = layoutWeek(days, [ghost.task]);
  if (segment === undefined) return null;
  const lane = ghostLane(segments, ghost.task.id, segment.startColumn, segment.endColumn);
  return (
    <div
      aria-hidden="true"
      data-timeline-ghost=""
      style={{
        ...barStyle(color),
        gridColumn: `${String(segment.startColumn + 2)} / ${String(segment.endColumn + 3)}`,
        gridRow: lane + 1,
      }}
      className={cx(
        barClass(ghost.task, statuses),
        'pointer-events-none relative z-[15] mx-0.5 my-0.5 opacity-75 outline-2 outline-ink outline-dashed',
      )}
    >
      <span className="truncate">{displayTitle(ghost.task)}</span>
    </div>
  );
}

/** 今の時刻の位置の赤い縦線。時計に合わせて描き直すのはここだけ（2026-12-21） */
function NowMarker() {
  const now = useNow();
  const nowRatio = (now.getHours() * 60 + now.getMinutes()) / (24 * 60);
  return (
    <span
      aria-hidden="true"
      style={{ left: `${String(nowRatio * 100)}%` }}
      className="pointer-events-none absolute inset-y-0 z-[5] w-0.5 -translate-x-1/2 bg-red-600"
    />
  );
}

function DayCell({
  rowKey,
  date,
  column,
  isToday,
}: {
  rowKey: string;
  date: DateOnly;
  column: number;
  /** 今日の列（今の時刻の位置に線を出す） */
  isToday: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: cellId(rowKey, date) });
  const weekday = parseDateOnly(date).getDay();
  return (
    <div
      ref={setNodeRef}
      style={{ gridColumn: column + 2, gridRow: '1 / -1' }}
      className={cx(
        'relative border-r border-line/50',
        (weekday === 0 || weekday === 6) && 'bg-stone-200/60',
        isOver && 'bg-ai-soft',
      )}
    >
      {/* 今日：今の時刻の位置に赤い縦線（Google カレンダーの「現在時刻」の線にならう） */}
      {isToday && <NowMarker />}
    </div>
  );
}

/** 帯の端（開始日・期日）を動かすつまみ */
function ResizeHandle({
  task,
  edge,
  onNudge,
}: {
  task: Task;
  edge: 'start' | 'end';
  onNudge: (task: Task, kind: DragKind, days: number) => void;
}) {
  const { setNodeRef, attributes, listeners } = useDraggable({
    id: `${edge}:${task.id}`,
    attributes: { roleDescription: edge === 'start' ? '開始日のつまみ' : '期日のつまみ' },
  });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`「${displayTitle(task)}」の${edge === 'start' ? '開始日' : '期日'}を変える`}
      aria-describedby={undefined}
      title="ドラッグするか、左右の矢印キーで 1 日ずつ動かします"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        event.stopPropagation();
        onNudge(task, edge, event.key === 'ArrowRight' ? 1 : -1);
      }}
      className={cx(
        'absolute top-0 z-20 h-6 w-2 cursor-ew-resize rounded-sm hover:bg-ai/40 focus-visible:bg-ai/40',
        edge === 'start' ? 'left-0' : 'right-0',
      )}
    />
  );
}

function TaskBar({
  segment,
  outsideNamePx,
  dimmed,
  statuses,
  hintId,
  onOpen,
  onNudge,
  onStepRow,
}: {
  segment: WeekSegment;
  /** 名前が帯に入らないときに、帯の右で名前に使える幅（px）。帯の中に出すなら 0 */
  outsideNamePx: number;
  /** 動かしている間は、元の帯を薄くする（端のつまみのときも） */
  dimmed: boolean;
  statuses: readonly StatusDef[];
  /** 操作の説明の id */
  hintId: string;
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
  onNudge: (task: Task, kind: DragKind, days: number) => void;
  onStepRow: (task: Task, step: number) => void;
}) {
  const { task } = segment;
  const nameOutside = outsideNamePx > 0;
  // 名前は、横にスクロールしても、見えている左端に付いてくる
  const nameStick = { left: `calc(${String(LABEL_WIDTH)}rem + 0.5rem)` };
  const color = useTaskColor()(task);
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: `move:${task.id}`,
    attributes: { roleDescription: '移動できる予定' },
  });
  return (
    <TaskContextMenu task={task}>
      <div
        style={{
          gridColumn: `${String(segment.startColumn + 2)} / ${String(segment.endColumn + 3)}`,
          gridRow: segment.lane + 1,
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || isDragging) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            onOpen(task.id);
            return;
          }
          if (!event.altKey) return;
          const step = KEY_STEPS[event.key];
          if (step === undefined) return;
          event.preventDefault();
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') onNudge(task, 'move', step);
          else onStepRow(task, step);
        }}
        className={cx(
          'relative z-10 mx-0.5 my-0.5 min-w-0',
          segment.continuesBefore && 'ml-0',
          segment.continuesAfter && 'mr-0',
        )}
      >
        <div
          ref={setNodeRef}
          style={barStyle(color)}
          data-task-opener={task.id}
          title={displayTitle(task)}
          {...attributes}
          {...listeners}
          aria-describedby={hintId}
          onClick={(event) => {
            openTaskOnClick(event, task.id, onOpen);
          }}
          className={cx(
            barClass(task, statuses),
            'relative cursor-grab hover:brightness-95 active:cursor-grabbing',
            // 切り抜くだけにする（hidden にすると、名前が見えている左端に付いてこない）
            !nameOutside && 'overflow-clip',
            segment.continuesBefore && 'rounded-l-none',
            segment.continuesAfter && 'rounded-r-none',
            (isDragging || dimmed) && 'opacity-40',
          )}
        >
          {nameOutside ? (
            // 名前が動ける範囲。何もない所を押しても、帯は反応しない
            <span
              style={{ width: outsideNamePx }}
              className="pointer-events-none absolute top-0 left-full ml-1.5 leading-6 [text-decoration-line:inherit]"
            >
              <span
                style={{ ...nameStick, maxWidth: `min(100%, ${String(OUTSIDE_NAME_MAX_PX)}px)` }}
                className="pointer-events-auto sticky block w-max truncate"
              >
                {displayTitle(task)}
              </span>
            </span>
          ) : (
            <span style={nameStick} className="sticky max-w-full truncate">
              {displayTitle(task)}
            </span>
          )}
          <span className="sr-only">（{spanLabel(task)}）</span>
        </div>
        {!segment.continuesBefore && <ResizeHandle task={task} edge="start" onNudge={onNudge} />}
        {!segment.continuesAfter && <ResizeHandle task={task} edge="end" onNudge={onNudge} />}
      </div>
    </TaskContextMenu>
  );
}

/** 日付のないタスクの件数。押すと一覧が開く */
function UndatedMenu({
  row,
  tasks,
  onOpen,
}: {
  row: Row;
  tasks: readonly Task[];
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
}) {
  if (tasks.length === 0) return null;
  return (
    <Popover.Root>
      <Popover.Trigger className="mt-0.5 rounded text-left text-xs text-ink-muted underline-offset-2 hover:text-ink hover:underline">
        <span className="sr-only">{`${row.name}の`}</span>
        {`日付なし ${String(tasks.length)} 件`}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          aria-label={`${row.name}の日付なしのタスク`}
          className="z-30 max-h-72 w-64 overflow-y-auto rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <ul>
            {tasks.map((task) => (
              <li key={task.id}>
                <Popover.Close asChild>
                  <button
                    type="button"
                    data-task-opener={task.id}
                    onClick={(event) => {
                      openTaskOnClick(event, task.id, onOpen);
                    }}
                    className="block min-h-8 w-full truncate rounded px-2 text-left text-sm text-ink hover:bg-paper-sunken"
                  >
                    {displayTitle(task)}
                  </button>
                </Popover.Close>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

interface TaskTimelineViewProps {
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
  projects: readonly Project[];
  label: string;
  /** このプロジェクトの行だけを表示する（null ならすべてのプロジェクトと「プロジェクトなし」） */
  projectId: string | null;
}

type ScrollRange = Exclude<TimelineRange, 'day'>;

/** 画面の幅に入れる日数（この日数がちょうど入る幅を 1 日の幅にする） */
const VISIBLE_DAYS: Record<ScrollRange, number> = { twoWeeks: 14, month: 31 };
/** 1 日の列の最小の幅（px）。狭い画面ではこれより細くせず、横にスクロールする */
const MIN_DAY_PX: Record<ScrollRange, number> = { twoWeeks: 40, month: 24 };

/** 横にスクロールする表示を、外（操作のボタン）から動かす */
interface ScrollHandle {
  /** 前・次の期間へ */
  step: (direction: number) => void;
  /** その日が左端に来るようにする */
  goTo: (date: DateOnly) => void;
  /** いま見えている最初と最後の日 */
  visibleDates: () => { first: DateOnly; last: DateOnly };
}

/**
 * タイムライン。期間は 1 日（時間ごとに縦）・2 週・1 か月（前後へ続けて横にスクロール）。
 * プロジェクトのページの 1 か月は、週ごとに行を分けたカレンダーの形にする
 */
export function TaskTimelineView({
  tasks,
  statuses,
  projects,
  label,
  projectId,
}: TaskTimelineViewProps) {
  const { openTask } = useTaskPanel();
  // 日付が変わったときだけ描き直す（今の時刻の線は NowMarker だけが時計に合わせる。2026-12-21）
  const today = useToday();
  const [range, setRange] = useState<TimelineRange>('month');
  // 1 日・カレンダーの形で表示する日。横にスクロールする表示では、最初に見せる日
  const [anchor, setAnchor] = useState<DateOnly>(today);
  const [scrollTitle, setScrollTitle] = useState('');
  const scrollRef = useRef<ScrollHandle>(null);

  // プロジェクトでも、月はすべてのタスクと同じ横スクロールのタイムライン（前は月間カレンダー。2026-12-21 の依頼で変更）
  const scrolling = range !== 'day';
  const anchorDate = parseDateOnly(anchor);
  // 横スクロールでなければ「日」だけ
  const title = scrolling ? scrollTitle : format(anchorDate, 'yyyy年M月d日(E)', { locale: ja });
  const unit = range === 'day' ? '日' : range === 'twoWeeks' ? '2週' : '月';

  function step(direction: number) {
    if (scrolling) scrollRef.current?.step(direction);
    else setAnchor(shiftTimeline(anchor, range, direction));
  }

  function changeRange(next: TimelineRange) {
    if (next !== 'day') {
      // 2 週・1 か月は、いつも今日を先頭にして開く（2026-12-24 の依頼）
      setAnchor(today);
    } else if (scrolling && scrollRef.current) {
      // 1 日の表示には、いま見ている日を引き継ぐ（今日が見えていれば今日）
      const { first, last } = scrollRef.current.visibleDates();
      setAnchor(first <= today && today <= last ? today : first);
    }
    setRange(next);
  }

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label="タイムラインの操作"
        className="flex flex-wrap items-center gap-2"
      >
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            className="px-2"
            aria-label={`前の${unit}`}
            onClick={() => {
              step(-1);
            }}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              if (scrolling) scrollRef.current?.goTo(today);
              else setAnchor(today);
            }}
          >
            今日
          </Button>
          <Button
            variant="ghost"
            className="px-2"
            aria-label={`次の${unit}`}
            onClick={() => {
              step(1);
            }}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </div>
        <h2 aria-live="polite" className="text-base font-medium text-ink">
          {title}
        </h2>
        <div
          role="group"
          aria-label="タイムラインの期間"
          className="ml-auto flex gap-0.5 rounded-md bg-paper-sunken p-0.5"
        >
          {TIMELINE_RANGES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={range === value}
              onClick={() => {
                changeRange(value);
              }}
              className={cx(
                'inline-flex min-h-8 items-center rounded px-3 text-xs transition-colors',
                range === value
                  ? 'bg-paper-raised text-ink shadow-sm ring-1 ring-line'
                  : 'text-ink-muted hover:text-ink',
              )}
            >
              {RANGE_LABELS[value]}
            </button>
          ))}
        </div>
      </div>

      {range === 'day' ? (
        <DayTimeline
          tasks={tasks}
          statuses={statuses}
          date={anchor}
          label={label}
          onOpen={openTask}
        />
      ) : (
        <ScrollTimeline
          key={range}
          ref={scrollRef}
          range={range}
          initialAnchor={anchor}
          onTitle={setScrollTitle}
          tasks={tasks}
          statuses={statuses}
          projects={projects}
          label={label}
          projectId={projectId}
        />
      )}
    </div>
  );
}

/** 見えている範囲（2026年12月24日〜2027年1月23日） */
function scrollTitleOf(first: DateOnly, last: DateOnly): string {
  const firstDate = parseDateOnly(first);
  return `${format(firstDate, 'yyyy年M月d日', { locale: ja })}〜${format(
    parseDateOnly(last),
    first.slice(0, 4) === last.slice(0, 4) ? 'M月d日' : 'yyyy年M月d日',
    { locale: ja },
  )}`;
}

/** 前・後ろへ 1 期間分、描く範囲を広げる */
function extendStart(start: DateOnly, range: ScrollRange): DateOnly {
  const date = parseDateOnly(start);
  return toDateOnly(range === 'twoWeeks' ? addDays(date, -14) : startOfMonth(addMonths(date, -1)));
}

function extendEnd(end: DateOnly, range: ScrollRange): DateOnly {
  const date = parseDateOnly(end);
  return toDateOnly(range === 'twoWeeks' ? addDays(date, 14) : endOfMonth(addMonths(date, 1)));
}

/** プロジェクトごとに行を分け、日付を横に続けて流すタイムライン。帯のドラッグで日付・プロジェクトを、端のつまみで期間を変えられる */
function ScrollTimeline({
  ref,
  range,
  initialAnchor,
  onTitle,
  tasks,
  statuses,
  projects,
  label,
  projectId,
}: TaskTimelineViewProps & {
  ref: Ref<ScrollHandle>;
  range: ScrollRange;
  initialAnchor: DateOnly;
  onTitle: (title: string) => void;
}) {
  const repositories = useRepositories();
  const { openTask } = useTaskPanel();
  const colorOf = useTaskColor();
  const today = useToday();
  const hintId = useId();
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  // 掴んだときにポインター（キーボードなら帯）の下にあった日
  const fromRef = useRef<DateOnly | null>(null);

  // 描いておく日の範囲。端に近づいたら広げる
  const [span, setSpan] = useState(() => scrollSpan(initialAnchor, range));
  const days = useMemo(() => daysBetween(span.start, span.end), [span]);

  // 1 日の幅：画面の幅に、2 週なら 14 日、1 か月なら 31 日がちょうど入る幅
  const regionRef = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(0);
  const labelPx = LABEL_WIDTH * 16;
  const dayPx =
    viewWidth > 0
      ? Math.max(MIN_DAY_PX[range], (viewWidth - labelPx) / VISIBLE_DAYS[range])
      : MIN_DAY_PX[range];
  // 次に描いたあとに合わせるスクロールの位置（その日を左端へ、または今の位置からずらす）
  const pendingRef = useRef<{ date: DateOnly } | { shift: number } | null>({
    date: initialAnchor,
  });

  const indexOf = (date: DateOnly) =>
    differenceInCalendarDays(parseDateOnly(date), parseDateOnly(span.start));

  /** いま左端に見えている日の番号と、見えている日数 */
  function visibleRange() {
    const element = regionRef.current;
    const first = element ? Math.round(element.scrollLeft / dayPx) : 0;
    const count = element ? Math.max(1, Math.floor((element.clientWidth - labelPx) / dayPx)) : 1;
    return { first: Math.min(first, days.length - 1), count };
  }

  function reportTitle() {
    const { first, count } = visibleRange();
    const from = days[first] ?? span.start;
    const to = days[Math.min(first + count - 1, days.length - 1)] ?? span.end;
    onTitle(scrollTitleOf(from, to));
  }

  // 幅を測る。幅が変わったら、いま見ている日を左端のまま保つ
  const measure = useEffectEvent((element: HTMLElement) => {
    const width = element.clientWidth;
    if (width === viewWidth) return;
    if (viewWidth > 0) pendingRef.current ??= { date: days[visibleRange().first] ?? span.start };
    setViewWidth(width);
  });
  // はじめの幅は、画面に描く前に測る（2026-12-21 の依頼：開いたときに 2 か月前が一瞬見えないように）。
  // ResizeObserver は描いたあとに届くので、それだけだと左端（描いている範囲の先頭）が一度見えてしまう
  useLayoutEffect(() => {
    const element = regionRef.current;
    if (element) measure(element);
  }, []);
  useEffect(() => {
    const element = regionRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      measure(element);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const element = regionRef.current;
    const pending = pendingRef.current;
    if (!element || viewWidth === 0) return;
    if (pending !== null) {
      pendingRef.current = null;
      if ('date' in pending) element.scrollLeft = Math.max(0, indexOf(pending.date)) * dayPx;
      else element.scrollLeft += pending.shift;
    }
    reportTitle();
  });

  function handleScroll() {
    const element = regionRef.current;
    if (!element || pendingRef.current !== null) return;
    reportTitle();
    const periodPx = VISIBLE_DAYS[range] * dayPx;
    if (element.scrollLeft < periodPx) {
      // 左の端に近づいたら、前へ 1 期間分を足し、見ている位置がずれないようにする
      const start = extendStart(span.start, range);
      pendingRef.current = {
        shift: differenceInCalendarDays(parseDateOnly(span.start), parseDateOnly(start)) * dayPx,
      };
      setSpan({ start, end: span.end });
    } else if (element.scrollLeft + element.clientWidth > element.scrollWidth - periodPx) {
      pendingRef.current = { shift: 0 };
      setSpan({ start: span.start, end: extendEnd(span.end, range) });
    }
  }

  function goTo(date: DateOnly) {
    const element = regionRef.current;
    if (!element) return;
    const index = indexOf(date);
    const margin = VISIBLE_DAYS[range] * 2;
    if (index >= margin && index <= days.length - margin) {
      element.scrollLeft = index * dayPx;
      return;
    }
    // 描いている範囲から遠い日は、その日のまわりを描き直す
    pendingRef.current = { date };
    setSpan(scrollSpan(date, range));
  }

  useImperativeHandle(ref, () => ({
    step(direction) {
      const from = days[visibleRange().first] ?? span.start;
      // 左端の日から、2 週か 1 か月ずつ動かす
      const date = parseDateOnly(from);
      goTo(
        toDateOnly(
          range === 'twoWeeks' ? addDays(date, direction * 14) : addMonths(date, direction),
        ),
      );
    },
    goTo,
    visibleDates: () => {
      const { first, count } = visibleRange();
      return {
        first: days[first] ?? span.start,
        last: days[Math.min(first + count - 1, days.length - 1)] ?? span.end,
      };
    },
  }));

  const rows = useMemo<Row[]>(() => {
    const toRow = (project: Project): Row => ({
      key: project.id,
      name: project.name,
      icon: project.icon,
      project,
    });
    if (projectId !== null) {
      const project = projects.find((p) => p.id === projectId);
      return project ? [toRow(project)] : [];
    }
    // 「プロジェクトなし」を先頭に（2026-12-21 の依頼）
    return [
      { key: NO_PROJECT, name: 'プロジェクトなし', icon: '', project: null },
      ...activeProjects(projects).map(toRow),
    ];
  }, [projects, projectId]);

  // 行ごとのタスク（アーカイブ済みや見つからないプロジェクトのタスクは「プロジェクトなし」へ）
  const tasksByRow = useMemo(() => {
    const keys = new Set(rows.map((row) => row.key));
    const map = new Map<string, Task[]>(rows.map((row) => [row.key, []]));
    for (const task of tasks) {
      const own = task.projectId !== null && keys.has(task.projectId) ? task.projectId : NO_PROJECT;
      const key = projectId ?? own;
      map.get(key)?.push(task);
    }
    return map;
  }, [tasks, rows, projectId]);

  // 帯の右に出す名前がふさぐ列の数（タスクの id ごと。出さないものは入れない）
  const nameColumns = useMemo(() => {
    const map = new Map<string, number>();
    for (const task of tasks) {
      const columns = outsideNameColumns(task, dayPx, today);
      if (columns > 0) map.set(task.id, columns);
    }
    return map;
  }, [tasks, dayPx, today]);
  // 名前が次の帯に重なるときは、次の帯を下の段に置く
  const layouts = useMemo(
    () =>
      new Map(
        rows.map((row) => [
          row.key,
          layoutWeek(days, tasksByRow.get(row.key) ?? [], (task) => nameColumns.get(task.id) ?? 0),
        ]),
      ),
    [rows, days, tasksByRow, nameColumns],
  );

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const taskOf = (id: UniqueIdentifier) => {
    const { taskId } = parseDragId(id);
    return tasks.find((t) => t.id === taskId);
  };
  const nameOf = (id: UniqueIdentifier) => {
    const task = taskOf(id);
    return task ? displayTitle(task) : '無題';
  };
  const rowName = (key: string) => rows.find((row) => row.key === key)?.name ?? '';
  const placeLabel = (id: UniqueIdentifier) => {
    const { rowKey, date } = parseCellId(id);
    return rows.length > 1 ? `${rowName(rowKey)}の${dayLabel(date)}` : dayLabel(date);
  };
  const verb = (id: UniqueIdentifier) => {
    const { kind } = parseDragId(id);
    return kind === 'start' ? 'の開始日' : kind === 'end' ? 'の期日' : '';
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `「${nameOf(active.id)}」${verb(active.id)}を持ち上げました。`,
    onDragOver: ({ active, over }) =>
      over
        ? `「${nameOf(active.id)}」${verb(active.id)}を${placeLabel(over.id)}へ動かしています。`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `「${nameOf(active.id)}」${verb(active.id)}を${placeLabel(over.id)}に置きました。`
        : `「${nameOf(active.id)}」を元に戻しました。`,
    onDragCancel: ({ active }) => `移動を取り消し、「${nameOf(active.id)}」を元に戻しました。`,
  };

  // キーボードで動かしたときの読み上げと、行が変わったあとに戻すフォーカス
  const [message, setMessage] = useState('');
  const focusAfterRef = useRef<string | null>(null);
  useEffect(() => {
    const id = focusAfterRef.current;
    if (id === null) return;
    const bar = regionRef.current?.querySelector<HTMLElement>(`[data-task-opener="${id}"]`);
    if (bar) {
      focusAfterRef.current = null;
      bar.focus();
    }
  }, [tasks]);

  function rowKeyOf(task: Task): string {
    if (projectId !== null) return projectId;
    return task.projectId !== null && rows.some((row) => row.key === task.projectId)
      ? task.projectId
      : NO_PROJECT;
  }

  /** キーボード：帯（move）か端を days 日動かす */
  function nudge(task: Task, kind: DragKind, days: number) {
    const span = taskSpan(task);
    if (span === null) return;
    const shift = (date: DateOnly) => toDateOnly(addDays(parseDateOnly(date), days));
    const patch =
      kind === 'move'
        ? moveTaskDates(task, span.start, shift(span.start))
        : resizeTaskDates(task, kind, shift(kind === 'start' ? span.start : span.end));
    if (patch === null) return;
    saveTaskPatch(
      repositories,
      task.id,
      patch,
      '予定を変えられませんでした。もう一度お試しください',
    );
    setMessage(`「${displayTitle(task)}」を${spanLabel({ ...task, ...patch })}にしました。`);
  }

  /** キーボード：帯を上下の行（プロジェクト）へ動かす */
  function stepRow(task: Task, step: number) {
    if (projectId !== null) return;
    const index = rows.findIndex((row) => row.key === rowKeyOf(task));
    const next = rows[index + step];
    if (index === -1 || next === undefined) return;
    focusAfterRef.current = task.id;
    saveTaskPatch(
      repositories,
      task.id,
      { projectId: next.key === NO_PROJECT ? null : next.key },
      '予定を変えられませんでした。もう一度お試しください',
    );
    setMessage(`「${displayTitle(task)}」を${next.name}へ動かしました。`);
  }

  function handleDragStart({ active }: DragStartEvent) {
    fromRef.current = null;
    const { kind } = parseDragId(active.id);
    setActiveTaskId(kind === 'move' ? (taskOf(active.id)?.id ?? null) : null);
  }

  /** いま離したときの変更。ゴーストと、離したときの保存の両方で使う */
  function dragPatch(
    task: Task,
    activeId: UniqueIdentifier,
    overId: UniqueIdentifier,
    from: DateOnly | null,
  ): TaskPatch {
    const { kind } = parseDragId(activeId);
    const { rowKey, date: to } = parseCellId(overId);
    if (kind !== 'move') return resizeTaskDates(task, kind, to) ?? {};
    let patch: TaskPatch = {};
    if (from !== null && to !== from) patch = moveTaskDates(task, from, to);
    if (projectId === null && rowKey !== rowKeyOf(task)) {
      patch = { ...patch, projectId: rowKey === NO_PROJECT ? null : rowKey };
    }
    return patch;
  }

  function handleDragOver({ active, over }: DragOverEvent) {
    const task = taskOf(active.id);
    if (!task || !over) {
      setGhost(null);
      return;
    }
    const target = parseCellId(over.id);
    fromRef.current ??= target.date;
    // 端のつまみは期間だけを変えるので、ほかの行の上へ動いても元の行に出す
    const moving = parseDragId(active.id).kind === 'move';
    setGhost({
      task: { ...task, ...dragPatch(task, active.id, over.id, fromRef.current) },
      rowKey: moving ? target.rowKey : rowKeyOf(task),
    });
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveTaskId(null);
    setGhost(null);
    const task = taskOf(active.id);
    const from = fromRef.current;
    fromRef.current = null;
    if (!task || !over) return;
    const patch = dragPatch(task, active.id, over.id, from);
    if (Object.keys(patch).length === 0) return;
    saveTaskPatch(
      repositories,
      task.id,
      patch,
      '予定を変えられませんでした。もう一度お試しください',
    );
  }

  const activeTask = activeTaskId === null ? undefined : tasks.find((t) => t.id === activeTaskId);
  const gridColumns = `${String(LABEL_WIDTH)}rem repeat(${String(days.length)}, ${String(dayPx)}px)`;

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setActiveTaskId(null);
          setGhost(null);
          fromRef.current = null;
        }}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: HINT,
          },
        }}
      >
        <p id={hintId} className="sr-only">
          {HINT}
        </p>
        <p role="status" className="sr-only">
          {message}
        </p>
        <div
          ref={regionRef}
          role="region"
          aria-label={`${label}のタイムライン`}
          tabIndex={0}
          onScroll={handleScroll}
          className="overflow-x-auto rounded-lg border border-line bg-paper-raised focus-visible:outline-2 focus-visible:outline-ai"
        >
          <div
            style={{ width: `calc(${String(LABEL_WIDTH)}rem + ${String(days.length * dayPx)}px)` }}
            // 右に出した名前で、横のスクロールの幅が伸びないようにする
            className="overflow-x-clip"
          >
            <div
              aria-hidden="true"
              style={{ gridTemplateColumns: gridColumns }}
              className="grid border-b border-line text-center text-[11px] text-ink-muted"
            >
              <div className="sticky left-0 z-20 border-r border-line bg-paper-raised" />
              {days.map((date) => {
                const day = parseDateOnly(date);
                return (
                  <div
                    key={date}
                    className={cx(
                      'flex items-center justify-center overflow-hidden border-r border-line/50 py-1 whitespace-nowrap tabular-nums',
                      (day.getDay() === 0 || day.getDay() === 6) && 'bg-stone-200/60',
                      day.getDay() === 0 && 'text-red-700',
                      day.getDay() === 6 && 'text-sky-700',
                    )}
                  >
                    {date === today ? (
                      // 今日の日付は、塗りの丸で示す（Google カレンダーにならう）
                      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ai-fill font-semibold text-on-ai-fill">
                        {String(day.getDate())}
                      </span>
                    ) : (
                      <span className="inline-flex h-6 items-center">
                        {/* 月の初めは月も出す（横に続けて流すので、月の変わり目がわかるように） */}
                        {day.getDate() === 1 ? format(day, 'M/d') : String(day.getDate())}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {rows.length === 0 && (
              <p className="p-4 text-sm text-ink-muted">表示するプロジェクトがありません。</p>
            )}
            {rows.map((row) => {
              const segments = layouts.get(row.key) ?? [];
              const lanes = Math.max(
                1,
                segments.reduce((max, s) => Math.max(max, s.lane + 1), 0),
              );
              const undated = (tasksByRow.get(row.key) ?? []).filter(
                (task) => taskSpan(task) === null,
              );
              const style: CSSProperties = {
                gridTemplateColumns: gridColumns,
                gridTemplateRows: `repeat(${String(lanes)}, minmax(1.75rem, auto))`,
              };
              return (
                <div
                  key={row.key}
                  role="group"
                  aria-label={row.name}
                  style={style}
                  className="grid min-h-14 border-b border-line last:border-b-0"
                >
                  <div
                    style={{ gridColumn: 1, gridRow: '1 / -1' }}
                    className="sticky left-0 z-20 flex flex-col justify-center border-r border-line bg-paper-raised px-3 py-1.5"
                  >
                    <span
                      className={cx(
                        'flex min-w-0 items-center gap-1.5 text-sm font-medium',
                        row.project ? 'text-ink' : 'text-ink-muted',
                      )}
                    >
                      {/* 色の丸と絵文字は並べず、アイコン 1 つだけ（2026-12-21 の依頼） */}
                      {row.project && <ProjectIcon project={row.project} />}
                      <span className="truncate">{row.name}</span>
                    </span>
                    <UndatedMenu row={row} tasks={undated} onOpen={openTask} />
                  </div>
                  {days.map((date, column) => (
                    <DayCell
                      key={date}
                      rowKey={row.key}
                      date={date}
                      column={column}
                      isToday={date === today}
                    />
                  ))}
                  {segments.map((segment) => (
                    <TaskBar
                      key={segment.task.id}
                      segment={segment}
                      outsideNamePx={Math.max(
                        0,
                        (nameColumns.get(segment.task.id) ?? 0) * dayPx - OUTSIDE_NAME_MARGIN_PX,
                      )}
                      dimmed={ghost?.task.id === segment.task.id}
                      statuses={statuses}
                      hintId={hintId}
                      onOpen={openTask}
                      onNudge={nudge}
                      onStepRow={stepRow}
                    />
                  ))}
                  {ghost?.rowKey === row.key && (
                    <GhostBar ghost={ghost} days={days} segments={segments} statuses={statuses} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {/* 離した位置はゴーストで見せているので、元の位置へ戻る動きは付けない */}
        <DragOverlay dropAnimation={null}>
          {activeTask && (
            <div
              style={barStyle(colorOf(activeTask))}
              className={cx(barClass(activeTask, statuses), 'truncate shadow-lg ring-1 ring-ai/40')}
            >
              {displayTitle(activeTask)}
            </div>
          )}
          {/* 変わったあとの日付を、マウスのそばに出す */}
          {ghost && (
            <div
              aria-hidden="true"
              data-timeline-dates=""
              className={cx(
                'w-max rounded-md bg-paper-raised px-2 py-1 text-xs font-medium text-ink shadow-lg ring-1 ring-line',
                activeTask ? 'mt-1' : 'mt-7',
              )}
            >
              {spanLabel(ghost.task)}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </>
  );
}
