import { format } from 'date-fns';
import { ja } from 'date-fns/locale/ja';
import {
  CaretLeftIcon as ChevronLeft,
  CaretRightIcon as ChevronRight,
} from '../../components/icons';
import { useMemo, useState } from 'react';
import { calendarWeeks, shiftAnchor } from '../../domain/calendar';
import {
  dayAgenda,
  dayEvents,
  daysWithEvents,
  daysWithTasks,
  mergeAgenda,
} from '../../domain/quickCalendar';
import { eventTitle, occurrencesBetween } from '../../domain/events';
import { taskColor } from '../../domain/taskColor';
import { DEFAULT_CALENDAR_SETTINGS } from '../../domain/workdays';
import { barProps } from '../../lib/colors';
import { openEventOnClick } from '../calendar/eventClick';
import { openTaskOnClick } from '../tasks/taskClick';
import { isTaskDone } from '../../domain/task';
import type { CalendarEvent, DateOnly, Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { parseDateOnly } from '../../lib/date';
import { useToday } from '../../state/clock';
import {
  useCalendarLists,
  useCalendarSettings,
  useEvents,
  useStatuses,
  useTasks,
} from '../../state/liveData';
import { useHiddenListIds } from '../../state/hiddenLists';
import { eventColor, shownEvents, shownTasks } from '../../domain/calendarLists';
import { useTaskPanel } from '../../state/taskPanel';
import { EventContextMenu } from '../calendar/EventContextMenu';

/**
 * 右のクイックカレンダー。上に 1 週間の日付（前後の週へ移れる）、下に選んだ日の予定を時刻順に出す。
 * タスクと予定を一緒に出す。タスクを押すと詳細パネル、予定を押すと予定の小窓が開く
 */
const EMPTY: readonly Task[] = [];
const EMPTY_EVENTS: readonly CalendarEvent[] = [];

export function QuickCalendar() {
  const today = useToday();
  const [selected, setSelected] = useState<DateOnly>(today);
  const tasks = useTasks();
  const statuses = useStatuses();
  const { openTask } = useTaskPanel();

  const lists = useCalendarLists();
  const hidden = useHiddenListIds();
  const allTasks = tasks.status === 'ready' ? tasks.data : EMPTY;
  const listData = lists.status === 'ready' ? lists.data : undefined;
  // 隠したリストのタスクは出さない（リストを読み終えるまでは全部）
  const list = useMemo(
    () => (listData === undefined ? allTasks : shownTasks(allTasks, listData, hidden)),
    [allTasks, listData, hidden],
  );
  const events = useEvents();
  const settingsLive = useCalendarSettings();
  const allEvents = events.status === 'ready' ? events.data : EMPTY_EVENTS;
  const settings = settingsLive.status === 'ready' ? settingsLive.data : DEFAULT_CALENDAR_SETTINGS;
  const eventList = useMemo(
    () => (listData === undefined ? allEvents : shownEvents(allEvents, listData, hidden)),
    [allEvents, listData, hidden],
  );
  // 週の 7 日分と選んだ日の予定は、タスク・予定か選んだ日が変わったときだけ数え直す
  const { week, busy, agenda } = useMemo(() => {
    const days = calendarWeeks(selected, 'week')[0] ?? [selected];
    const occurrences = occurrencesBetween(
      eventList,
      days[0] ?? selected,
      days.at(-1) ?? selected,
      settings,
    );
    const withTasks = daysWithTasks(list, days);
    const withEvents = daysWithEvents(occurrences, days);
    return {
      week: days,
      busy: new Set(days.filter((day) => withTasks.has(day) || withEvents.has(day))),
      agenda: mergeAgenda(dayEvents(occurrences, selected), dayAgenda(list, selected)),
    };
  }, [list, eventList, settings, selected]);
  const statusList = statuses.status === 'ready' ? statuses.data : [];
  const selectedDate = parseDateOnly(selected);

  return (
    <section aria-labelledby="quick-calendar-heading" className="space-y-6">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 id="quick-calendar-heading" className="text-base font-semibold text-ink">
            {format(selectedDate, 'yyyy年M月', { locale: ja })}
          </h2>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="前の週"
              onClick={() => {
                setSelected(shiftAnchor(selected, 'week', -1));
              }}
              className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelected(today);
              }}
              className="min-h-7 rounded-md px-2 text-xs text-ink-muted hover:bg-paper-sunken hover:text-ink"
            >
              今日
            </button>
            <button
              type="button"
              aria-label="次の週"
              onClick={() => {
                setSelected(shiftAnchor(selected, 'week', 1));
              }}
              className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink"
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>
        <div role="group" aria-label="日付を選ぶ" className="grid grid-cols-7 gap-0.5 text-center">
          {week.map((day) => {
            const date = parseDateOnly(day);
            const isSelected = day === selected;
            const isToday = day === today;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                aria-label={`${format(date, 'M月d日（E）', { locale: ja })}${busy.has(day) ? '・予定あり' : ''}`}
                onClick={() => {
                  setSelected(day);
                }}
                className={cx(
                  'flex flex-col items-center gap-1 rounded-lg py-1.5 text-ink hover:bg-paper-sunken',
                  isSelected && 'bg-paper-sunken ring-1 ring-line',
                )}
              >
                <span aria-hidden="true" className="text-[11px] text-ink-muted">
                  {format(date, 'E', { locale: ja })}
                </span>
                <span
                  aria-hidden="true"
                  className={cx(
                    'inline-flex size-7 items-center justify-center rounded-full text-sm',
                    isToday
                      ? 'bg-ai-fill font-semibold text-on-ai-fill'
                      : isSelected && 'font-semibold',
                  )}
                >
                  {format(date, 'd')}
                </span>
                <span
                  aria-hidden="true"
                  className={cx(
                    'size-1 rounded-full',
                    busy.has(day) ? 'bg-ink-muted' : 'bg-transparent',
                  )}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-line pt-5">
        <h3 className="mb-3 text-base font-semibold text-ink">
          {selected === today
            ? '今日の予定'
            : `${format(selectedDate, 'M月d日（E）', { locale: ja })}の予定`}
        </h3>
        {agenda.length === 0 ? (
          <p className="text-sm text-ink-muted">予定はありません</p>
        ) : (
          <ul className="space-y-1">
            {agenda.map((row) => {
              if (row.kind === 'event') {
                const { event } = row.occurrence;
                return (
                  <li key={`e:${event.id}:${row.occurrence.startDate}`}>
                    <EventContextMenu event={event}>
                      <button
                        type="button"
                        // 1 回で見るだけの表示、ダブルクリックで編集（2026-12-21 の依頼。カレンダーと同じ）
                        onClick={(click) => {
                          openEventOnClick(click, event.id);
                        }}
                        className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-paper-sunken"
                      >
                        <span className="w-10 shrink-0 text-ink-muted tabular-nums">
                          {row.time ?? '終日'}
                        </span>
                        <span
                          style={barProps(eventColor(event)).style}
                          aria-hidden="true"
                          className={cx(
                            'size-2.5 shrink-0 self-center rounded-full',
                            barProps(eventColor(event)).className,
                          )}
                        />
                        <span className="min-w-0 flex-1 break-words text-ink">
                          {eventTitle(event)}
                          <span className="sr-only">（予定）</span>
                        </span>
                      </button>
                    </EventContextMenu>
                  </li>
                );
              }
              const { task, time } = row;
              const done = isTaskDone(task, statusList);
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    data-task-opener={task.id}
                    onClick={(click) => {
                      openTaskOnClick(click, task.id, openTask);
                    }}
                    className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-paper-sunken"
                  >
                    <span className="w-10 shrink-0 text-ink-muted tabular-nums">
                      {time ?? '終日'}
                    </span>
                    <span
                      style={barProps(taskColor(task)).style}
                      aria-hidden="true"
                      className={cx(
                        'h-3 w-1 shrink-0 self-center rounded-full',
                        barProps(taskColor(task)).className,
                      )}
                    />
                    <span
                      className={cx(
                        'min-w-0 flex-1 break-words',
                        done ? 'text-ink-muted line-through' : 'text-ink',
                      )}
                    >
                      {task.title}
                      {done && <span className="sr-only">（完了）</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
