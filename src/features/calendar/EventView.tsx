import { DetailRow, DetailViewHeader } from '../../components/ui/DetailView';
import { EDIT_DIALOG_FOOTER_CLASS } from '../../components/ui/dialogClasses';
import { Button } from '../../components/ui/Button';
import { LinkifiedText } from '../../components/LinkifiedText';
import { MAIN_LIST_ID, eventListId } from '../../domain/calendarLists';
import { describeDateRule } from '../../domain/dateRule';
import { eventTitle } from '../../domain/events';
import { describeRecurrence } from '../../domain/recurrence';
import type { CalendarEvent } from '../../domain/types';
import { dateLabel, eventRangeLabel } from '../../lib/dateLabel';
import { useCalendarLists } from '../../state/liveData';
import { remindersSummary } from '../../domain/reminders';
import { useReminderPrefs } from '../../state/reminderPrefs';

/**
 * 予定を見るだけの中身（2026-12-18 の依頼）。入っている項目だけを出し、場所・メモの URL は押すと開く。
 * 右上の鉛筆で編集に切り替える
 */
export function EventView({
  event,
  onEdit,
  onRemove,
}: {
  event: CalendarEvent;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const lists = useCalendarLists();
  const prefs = useReminderPrefs();
  const listId = eventListId(event);
  const list =
    listId === MAIN_LIST_ID || lists.status !== 'ready'
      ? undefined
      : lists.data.find((item) => item.id === listId);
  const repeat = event.dateRule
    ? describeDateRule(event.dateRule)
    : event.recurrence
      ? describeRecurrence(event.recurrence)
      : null;

  return (
    <div className="flex min-h-0 flex-col">
      <DetailViewHeader title={eventTitle(event)} editLabel="予定を編集" onEdit={onEdit} />
      <dl className="-mx-1 min-h-0 flex-1 divide-y divide-line/60 overflow-y-auto px-1">
        <DetailRow label="日時">{eventRangeLabel(event)}</DetailRow>
        {repeat !== null && (
          <DetailRow label="繰り返し">
            {repeat}
            {event.recurrenceUntil !== null && `（${dateLabel(event.recurrenceUntil)}まで）`}
          </DetailRow>
        )}
        {event.reminders != null && event.reminders.length > 0 && (
          <DetailRow label="リマインド">
            {remindersSummary(event.reminders, event.allDay, prefs)}
          </DetailRow>
        )}
        {list && <DetailRow label="カレンダーリスト">{list.name}</DetailRow>}
        {event.location.trim() !== '' && (
          <DetailRow label="場所">
            <LinkifiedText text={event.location} />
          </DetailRow>
        )}
        {(event.url ?? '').trim() !== '' && (
          <DetailRow label="URL">
            <LinkifiedText text={event.url ?? ''} />
          </DetailRow>
        )}
        {event.memo.trim() !== '' && (
          <DetailRow label="メモ">
            <LinkifiedText text={event.memo} />
          </DetailRow>
        )}
      </dl>
      <div className={EDIT_DIALOG_FOOTER_CLASS}>
        <Button variant="ghost" onClick={onRemove} className="text-red-700">
          削除
        </Button>
      </div>
    </div>
  );
}
