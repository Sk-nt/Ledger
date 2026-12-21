import { addDays, addYears, format } from 'date-fns';
import { ja } from 'date-fns/locale/ja';
import { useEffect, useRef } from 'react';
import { CalendarDotsIcon as CalendarDots } from '../../components/icons';
import { EmptyState } from '../../components/ui/States';
import { eventColor } from '../../domain/calendarLists';
import {
  eventTimeLabel,
  eventTitle,
  occurrencesBetween,
  type EventOccurrence,
} from '../../domain/events';
import type { CalendarEvent, CalendarSettings, DateOnly } from '../../domain/types';
import { barProps } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { parseDateOnly, toDateOnly } from '../../lib/date';
import { EventContextMenu } from './EventContextMenu';
import { openEventOnClick } from './eventClick';

/** さかのぼって出す期間の上限（毎日の繰り返しが何年分も並ばないように） */
const PAST_YEARS = 2;
/** 先の期間（繰り返しは 1 年先まで） */
const FUTURE_YEARS = 1;

function dayHeading(date: DateOnly): string {
  return format(parseDateOnly(date), 'yyyy年M月d日（E）', { locale: ja });
}

/** 何日かにまたがる回は「1/8〜1/10」を添える */
function rangeLabel(occurrence: EventOccurrence): string | null {
  if (occurrence.startDate === occurrence.endDate) return null;
  return `${format(parseDateOnly(occurrence.startDate), 'M/d')}〜${format(parseDateOnly(occurrence.endDate), 'M/d')}`;
}

function EventRow({ occurrence }: { occurrence: EventOccurrence }) {
  const { event } = occurrence;
  const range = rangeLabel(occurrence);
  const time = eventTimeLabel(event);
  return (
    <li>
      <EventContextMenu event={event}>
        <button
          type="button"
          onClick={(e) => {
            openEventOnClick(e, event.id);
          }}
          className="flex min-h-10 w-full min-w-0 items-center gap-3 rounded-md px-3 py-1.5 text-left text-sm hover:bg-paper-sunken"
        >
          <span
            style={barProps(eventColor(event)).style}
            aria-hidden="true"
            className={cx(
              'size-2.5 shrink-0 rounded-full ring-1 ring-ink/20',
              barProps(eventColor(event)).className,
            )}
          />
          <span className="w-28 shrink-0 text-xs text-ink-muted tabular-nums">
            {range === null ? time : `${range} ${event.allDay ? '' : time}`.trim()}
          </span>
          <span className="min-w-0 flex-1 truncate text-ink">{eventTitle(event)}</span>
          {event.location.trim() !== '' && (
            <span className="hidden max-w-48 shrink-0 truncate text-xs text-ink-muted sm:block">
              {event.location}
            </span>
          )}
        </button>
      </EventContextMenu>
    </li>
  );
}

/**
 * スケジュール（予定を日付ごとに並べたリスト。2026-12-17 の依頼で、すべての予定の画面の表示の 1 つにした）。
 * 開いたとき・「今日」を押したときは、今日の欄をいちばん上に出す。上へスクロールすると前の予定、
 * 下へスクロールすると先の予定（繰り返しは 1 年先まで）
 */
export function ScheduleList({
  events,
  settings,
  today,
  todaySignal,
}: {
  events: readonly CalendarEvent[];
  settings: CalendarSettings;
  today: DateOnly;
  /** 変わるたびに、今日の欄をいちばん上へスクロールする（「今日」のボタン） */
  todaySignal: number;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef(true);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const node = scroller?.querySelector<HTMLElement>('[data-today]');
    if (!scroller || !node) return;
    // 欄の位置は、スクロールする枠（relative）からの距離
    scroller.scrollTo({ top: node.offsetTop, behavior: firstRef.current ? 'instant' : 'smooth' });
    firstRef.current = false;
  }, [todaySignal, events.length]);

  if (events.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDots />}
        title="予定はまだありません"
        description="右上の「予定を作成」から作れます。"
      />
    );
  }

  const todayDate = parseDateOnly(today);
  const earliest = events.reduce<DateOnly>(
    (min, event) => (event.startDate < min ? event.startDate : min),
    today,
  );
  const limit = toDateOnly(addYears(todayDate, -PAST_YEARS));
  const from = earliest < limit ? limit : earliest;
  const to = toDateOnly(addDays(addYears(todayDate, FUTURE_YEARS), -1));
  const occurrences = occurrencesBetween(events, from, to, settings);

  // 始まる日ごとにまとめる（今日は予定がなくても欄を出す）
  const byDate = new Map<DateOnly, EventOccurrence[]>([[today, []]]);
  for (const occurrence of occurrences) {
    const list = byDate.get(occurrence.startDate) ?? [];
    list.push(occurrence);
    byDate.set(occurrence.startDate, list);
  }
  const dates = [...byDate.keys()].sort();
  for (const list of byDate.values()) {
    list.sort(
      (a, b) =>
        Number(b.event.allDay) - Number(a.event.allDay) ||
        (a.event.startTime < b.event.startTime
          ? -1
          : a.event.startTime > b.event.startTime
            ? 1
            : 0),
    );
  }

  return (
    <div
      ref={scrollerRef}
      role="region"
      aria-label="予定の一覧"
      tabIndex={0}
      className="relative min-h-0 flex-1 overflow-y-auto rounded-lg border border-line bg-paper-raised focus-visible:outline-2 focus-visible:outline-ai"
    >
      {dates.map((date) => {
        const isToday = date === today;
        const items = byDate.get(date) ?? [];
        return (
          <section
            key={date}
            data-today={isToday ? '' : undefined}
            aria-labelledby={`events-${date}`}
            className="border-b border-line last:border-b-0"
          >
            <h2
              id={`events-${date}`}
              className={cx(
                'sticky top-0 z-10 flex items-center gap-2 bg-paper-sunken px-3 py-1.5 text-xs font-semibold',
                date < today ? 'text-ink-muted' : 'text-ink',
              )}
            >
              {dayHeading(date)}
              {isToday && (
                <span className="rounded-full bg-ai-fill px-2 py-0.5 text-[0.6875rem] text-on-ai-fill">
                  今日
                </span>
              )}
            </h2>
            {items.length === 0 ? (
              <p className="px-3 py-2.5 text-sm text-ink-muted">今日の予定はありません。</p>
            ) : (
              <ul className="p-1">
                {items.map((occurrence) => (
                  <EventRow
                    key={`${occurrence.event.id}-${occurrence.startDate}`}
                    occurrence={occurrence}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {/* 先の予定が少なくても、今日の欄をいちばん上まで上げられるように、下に余白を足す */}
      <div aria-hidden="true" className="h-full" />
    </div>
  );
}
