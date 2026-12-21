import { format } from 'date-fns';
import { ja } from 'date-fns/locale/ja';
import { useState } from 'react';
import {
  CaretDownIcon as ChevronDown,
  CaretLeftIcon as ChevronLeft,
  CaretRightIcon as ChevronRight,
  CheckIcon as Check,
  PlusIcon as Plus,
} from '../../components/icons';
import { ACCENT_ROUND_BUTTON_CLASS } from '../../components/ui/accentButton';
import { Button } from '../../components/ui/Button';
import { ErrorState, LoadingState } from '../../components/ui/States';
import { agendaTasks } from '../../domain/agenda';
import { calendarWeeks, shiftAnchor, type CalendarMode } from '../../domain/calendar';
import type { DateOnly } from '../../domain/types';
import { MonthGrid } from '../../features/calendar/MonthGrid';
import { MonthJumpDialog } from '../../features/calendar/MonthJumpDialog';
import { TimeGrid } from '../../features/calendar/TimeGrid';
import { cx } from '../../lib/cx';
import { parseDateOnly } from '../../lib/date';
import { useNow, useToday } from '../../state/clock';
import { openNewEvent } from '../../state/eventDialog';
import {
  useCalendarLists,
  useCalendarSettings,
  useEvents,
  useStatuses,
  useTasks,
} from '../../state/liveData';
import { useHiddenListIds } from '../../state/hiddenLists';
import { shownEvents, shownTasks } from '../../domain/calendarLists';
import { useTaskPanel } from '../../state/taskPanel';
import { PageContainer } from './PageContainer';
import { lastPlacesStore, useCalendarMode, type CalendarView } from '../../state/lastPlaces';
import { ScheduleList } from '../../features/calendar/ScheduleList';
import { DEFAULT_CALENDAR_SETTINGS } from '../../domain/workdays';
import * as Popover from '@radix-ui/react-popover';

const MODES: readonly { mode: CalendarMode; label: string; step: string }[] = [
  { mode: 'day', label: '日', step: '日' },
  { mode: 'week', label: '週', step: '週' },
  { mode: 'month', label: '月', step: '月' },
];

const VIEW_LABELS: Record<CalendarView, string> = {
  day: '日',
  week: '週',
  month: '月',
  schedule: 'スケジュール',
};

const VIEW_ITEM_CLASS =
  'flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-sm text-ink hover:bg-paper-sunken';

/**
 * 表示の切り替え（2026-12-17 の依頼で、日・週・月の 3 つのボタンを 1 つにまとめた）。
 * 押すと日・週・月、その下にスケジュール（予定のリスト）を出す
 */
function ViewMenu({
  view,
  onChange,
}: {
  view: CalendarView;
  onChange: (view: CalendarView) => void;
}) {
  const [open, setOpen] = useState(false);
  const item = (value: CalendarView) => (
    <button
      key={value}
      type="button"
      aria-pressed={view === value}
      onClick={() => {
        onChange(value);
        setOpen(false);
      }}
      className={cx(VIEW_ITEM_CLASS, view === value && 'bg-ai-soft font-medium')}
    >
      <span className="flex-1">{VIEW_LABELS[value]}</span>
      {view === value && <Check aria-hidden="true" className="size-4" />}
    </button>
  );
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button>
          {/* 名前は「表示：週」（見えている文字と食い違わないよう、aria-label は付けない） */}
          <span className="sr-only">表示：</span>
          {VIEW_LABELS[view]}
          <ChevronDown aria-hidden="true" className="size-4" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          aria-label="カレンダーの表示"
          className="z-30 w-48 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line focus:outline-none"
        >
          {MODES.map((m) => item(m.mode))}
          <div aria-hidden="true" className="my-1 h-px bg-line" />
          {item('schedule')}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** 見出し：「2026年12月」「2026年12月13日〜19日」「2026年12月14日(月)」 */
function periodTitle(mode: CalendarMode, anchor: DateOnly): string {
  const date = parseDateOnly(anchor);
  if (mode === 'month') return format(date, 'yyyy年M月');
  if (mode === 'day') return format(date, 'yyyy年M月d日(E)', { locale: ja });
  const week = calendarWeeks(anchor, 'week')[0] ?? [anchor];
  const first = parseDateOnly(week[0] ?? anchor);
  const last = parseDateOnly(week.at(-1) ?? anchor);
  const end =
    first.getFullYear() !== last.getFullYear()
      ? format(last, 'yyyy年M月d日')
      : first.getMonth() !== last.getMonth()
        ? format(last, 'M月d日')
        : format(last, 'd日');
  return `${format(first, 'yyyy年M月d日')}〜${end}`;
}

/**
 * カレンダー（すべての予定）。日・週・月で、予定と日付のある未完了のタスクを出す。
 * 表示の切り替えの「スケジュール」では、予定を日付ごとのリストにする（今日がいちばん上）
 */
export function CalendarPage() {
  const today = useToday();
  const now = useNow();
  const events = useEvents();
  const tasks = useTasks();
  const statuses = useStatuses();
  const lists = useCalendarLists();
  const hidden = useHiddenListIds();
  const { openTask } = useTaskPanel();
  // 日・週・月は前回の表示で開く（2026-12-17 の依頼）
  const view = useCalendarMode();
  const mode: CalendarMode = view === 'schedule' ? 'week' : view;
  const live = useCalendarSettings();
  const [todaySignal, setTodaySignal] = useState(0);
  const setMode = (next: CalendarView) => {
    lastPlacesStore.getState().setCalendarMode(next);
  };
  const [anchor, setAnchor] = useState<DateOnly>(today);

  if (events.status === 'error' || tasks.status === 'error' || statuses.status === 'error') {
    return (
      <PageContainer>
        <ErrorState title="カレンダーを読み込めませんでした" />
      </PageContainer>
    );
  }
  if (events.status === 'loading' || tasks.status === 'loading' || statuses.status === 'loading') {
    return (
      <PageContainer>
        <LoadingState />
      </PageContainer>
    );
  }

  // 隠したリストの予定・タスクは、カレンダーにだけ出さない
  const listData = lists.status === 'ready' ? lists.data : [];
  const agenda = agendaTasks(shownTasks(tasks.data, listData, hidden), statuses.data);
  const visibleEvents = shownEvents(events.data, listData, hidden);
  const step = MODES.find((m) => m.mode === mode)?.step ?? '';
  const showDay = (date: DateOnly) => {
    setAnchor(date);
    setMode('day');
  };

  return (
    <PageContainer fill>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="sr-only">カレンダー</h1>
        {/* 「2026年12月」‹ 今日 › の順に並べ、月の表示だけ右に年と月を選ぶボタン（2026-12-18 の依頼） */}
        {/* 期間の文字の幅を表示ごとに決めておき、すぐ右の ‹ 今日 › が文字の長さで動かないようにする
            （2026-12-18 の依頼。幅は、その表示でいちばん長い文字が入るぎりぎり） */}
        <p
          aria-live="polite"
          className={cx(
            'w-full shrink-0 truncate text-lg font-semibold text-ink tabular-nums',
            view === 'schedule'
              ? 'sm:w-auto'
              : mode === 'month'
                ? 'sm:w-32'
                : mode === 'day'
                  ? 'sm:w-48'
                  : 'sm:w-80',
          )}
        >
          {view === 'schedule' ? 'スケジュール' : periodTitle(mode, anchor)}
        </p>
        <div className="flex items-center gap-1">
          {view !== 'schedule' && (
            <Button
              variant="ghost"
              aria-label={`前の${step}`}
              onClick={() => {
                setAnchor(shiftAnchor(anchor, mode, -1));
              }}
              className="px-2"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
          )}
          <Button
            onClick={() => {
              setAnchor(today);
              setTodaySignal((n) => n + 1);
            }}
          >
            今日
          </Button>
          {view !== 'schedule' && (
            <Button
              variant="ghost"
              aria-label={`次の${step}`}
              onClick={() => {
                setAnchor(shiftAnchor(anchor, mode, 1));
              }}
              className="px-2"
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          )}
          {view === 'month' && <MonthJumpDialog anchor={anchor} today={today} onJump={setAnchor} />}
        </div>
        <span className="flex-1" />
        <ViewMenu view={view} onChange={setMode} />
        <button
          type="button"
          onClick={() => {
            // 新しい予定ははじめ終日（2026-12-21 の依頼）
            openNewEvent({
              allDay: true,
              startDate: anchor,
              startTime: '09:00',
              endDate: anchor,
              endTime: '10:00',
            });
          }}
          // ノートの「新しいノート」と同じ、＋だけの丸いボタン（2026-12-17 の依頼）
          aria-label="予定を作成"
          title="予定を作成"
          className={ACCENT_ROUND_BUTTON_CLASS}
        >
          <Plus aria-hidden="true" />
        </button>
      </div>

      {view === 'schedule' ? (
        <ScheduleList
          events={visibleEvents}
          settings={live.status === 'ready' ? live.data : DEFAULT_CALENDAR_SETTINGS}
          today={today}
          todaySignal={todaySignal}
        />
      ) : mode === 'month' ? (
        <MonthGrid
          anchor={anchor}
          today={today}
          events={visibleEvents}
          tasks={agenda}
          onOpenTask={openTask}
          onWheelMonth={(delta) => {
            setAnchor((current) => shiftAnchor(current, 'month', delta));
          }}
        />
      ) : (
        <TimeGrid
          key={mode}
          days={calendarWeeks(anchor, mode)[0] ?? [anchor]}
          today={today}
          now={now}
          events={visibleEvents}
          tasks={agenda}
          onOpenTask={openTask}
          onShowDay={showDay}
        />
      )}
    </PageContainer>
  );
}
