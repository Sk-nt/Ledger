import { format } from 'date-fns';
import { useMemo } from 'react';
import { eventColor, shownEvents } from '../../domain/calendarLists';
import { eventTitle, occurrencesBetween } from '../../domain/events';
import { todayEvents } from '../../domain/todayList';
import type { DateOnly } from '../../domain/types';
import { DEFAULT_CALENDAR_SETTINGS } from '../../domain/workdays';
import { barProps } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { useNow } from '../../state/clock';
import { useHiddenListIds } from '../../state/hiddenLists';
import { useCalendarLists, useCalendarSettings, useEvents } from '../../state/liveData';
import { EventContextMenu } from '../calendar/EventContextMenu';
import { openEventOnClick } from '../calendar/eventClick';
import { InboxSection } from './InboxSection';

/** 今日の予定（2026-12-25 の依頼）。「今日やること」の下に出し、予定のない日は出さない */
export function TodayEventsCard({ today }: { today: DateOnly }) {
  const events = useEvents();
  const lists = useCalendarLists();
  const settings = useCalendarSettings();
  const hidden = useHiddenListIds();
  const now = format(useNow(), 'HH:mm');
  const all = events.status === 'ready' ? events.data : undefined;
  const listData = lists.status === 'ready' ? lists.data : undefined;
  const calendarSettings = settings.status === 'ready' ? settings.data : DEFAULT_CALENDAR_SETTINGS;
  // 繰り返しを展開するのは、予定か日付が変わったときだけ（時刻が進むたびには数え直さない）
  const occurrences = useMemo(() => {
    if (all === undefined || listData === undefined) return [];
    // カレンダーで隠したリストの予定は、ここでも出さない
    return occurrencesBetween(shownEvents(all, listData, hidden), today, today, calendarSettings);
  }, [all, listData, hidden, today, calendarSettings]);
  const rows = todayEvents(occurrences, today, now);
  if (rows.length === 0) return null;

  return (
    <InboxSection title="今日の予定" note={`${String(rows.length)} 件`}>
      <ul aria-label="今日の予定">
        {rows.map(({ occurrence, time, past }) => {
          const { event } = occurrence;
          const bar = barProps(eventColor(event));
          // 前の日から続いて今日終わる予定は、終わりの時刻を出す
          const endsToday = !event.allDay && occurrence.endDate === today;
          return (
            <li
              key={`${event.id}:${occurrence.startDate}`}
              className="border-t border-line first:border-t-0"
            >
              <EventContextMenu event={event}>
                <button
                  type="button"
                  onClick={(click) => {
                    openEventOnClick(click, event.id);
                  }}
                  className="-mx-2 flex min-h-9 w-[calc(100%+1rem)] items-center gap-2.5 rounded-md px-2 text-left text-sm hover:bg-paper-sunken"
                >
                  <span className="w-14 shrink-0 text-ink-muted tabular-nums">
                    {time ?? (endsToday ? `〜${event.endTime}` : '終日')}
                  </span>
                  <span
                    aria-hidden="true"
                    style={bar.style}
                    className={cx(
                      'h-5 w-1 shrink-0 rounded-full',
                      bar.className,
                      past && 'opacity-50',
                    )}
                  />
                  <span className={cx('min-w-0 truncate', past ? 'text-ink-muted' : 'text-ink')}>
                    {eventTitle(event)}
                  </span>
                  {event.location !== '' && (
                    <span className="max-w-[40%] shrink-0 truncate text-xs text-ink-muted">
                      {event.location}
                    </span>
                  )}
                  {past && <span className="shrink-0 text-xs text-ink-muted">終わりました</span>}
                </button>
              </EventContextMenu>
            </li>
          );
        })}
      </ul>
    </InboxSection>
  );
}
