import { eventTitle } from '../../domain/events';
import type { TodayEvent } from '../../domain/todayList';
import type { DateOnly } from '../../domain/types';
import { fillStyle } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { useEventColor } from '../../state/itemColors';
import { EventContextMenu } from '../calendar/EventContextMenu';
import { openEventOnClick } from '../calendar/eventClick';

/** 「今日」の予定 1 件（1 行）。終わったものは薄くし、いまの予定と次の予定には札を付ける */
export function TodayEventRow({
  row: { occurrence, time, past },
  today,
  tag,
}: {
  row: TodayEvent;
  today: DateOnly;
  tag?: string | undefined;
}) {
  const colorOf = useEventColor();
  const { event } = occurrence;
  // 前の日から続いて今日終わる予定は、終わりの時刻を出す
  const endsToday = !event.allDay && occurrence.endDate === today;
  return (
    <li>
      <EventContextMenu event={event}>
        <button
          type="button"
          onClick={(click) => {
            openEventOnClick(click, event.id);
          }}
          className="-mx-2 flex min-h-9 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-paper-sunken"
        >
          <span className="w-14 shrink-0 text-ink-muted tabular-nums">
            {time ?? (endsToday ? `〜${event.endTime}` : '終日')}
          </span>
          {/* 幅は、タスクの四角とそろえる */}
          <span aria-hidden="true" className="flex w-4 shrink-0 justify-center">
            <span
              style={fillStyle(colorOf(event))}
              className={cx('h-5 w-1 rounded-full', past && 'opacity-50')}
            />
          </span>
          <span
            className={cx(
              'min-w-0 truncate',
              past ? 'text-ink-muted' : 'text-ink',
              tag !== undefined && 'font-semibold',
            )}
          >
            {eventTitle(event)}
          </span>
          {event.location !== '' && (
            <span className="max-w-[35%] shrink-0 truncate text-xs text-ink-muted">
              {event.location}
            </span>
          )}
          {past && <span className="sr-only">終わりました</span>}
          {tag !== undefined && (
            <span className="ml-auto shrink-0 rounded-md bg-ai-fill px-1.5 py-0.5 text-xs text-on-ai-fill">
              {tag}
            </span>
          )}
        </button>
      </EventContextMenu>
    </li>
  );
}
