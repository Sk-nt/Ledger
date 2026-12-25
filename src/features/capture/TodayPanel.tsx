import { format } from 'date-fns';
import { useMemo, useRef, useState } from 'react';
import { shownEvents } from '../../domain/calendarLists';
import { occurrencesBetween, type EventOccurrence } from '../../domain/events';
import { shortDateLabel } from '../../domain/recurrence';
import { todayEvents, todayPlan, todayTodos, type TimedEntry } from '../../domain/todayList';
import type { DateOnly, StatusDef, Task } from '../../domain/types';
import { DEFAULT_CALENDAR_SETTINGS } from '../../domain/workdays';
import { useNow } from '../../state/clock';
import { useHiddenListIds } from '../../state/hiddenLists';
import { useCalendarLists, useCalendarSettings, useEvents } from '../../state/liveData';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { moveTasksDueWithUndo } from '../tasks/taskActions';
import { quickDates } from './captureActions';
import { InboxSection } from './InboxSection';
import { SmallButton } from './SmallButton';
import { TodayEventRow } from './TodayEventRow';
import { TodayTaskRow } from './TodayTaskRow';

/** 今日にかかる予定（カレンダーで隠したリストの予定は、ここでも出さない） */
function useTodayOccurrences(today: DateOnly): readonly EventOccurrence[] {
  const events = useEvents();
  const lists = useCalendarLists();
  const settings = useCalendarSettings();
  const hidden = useHiddenListIds();
  const all = events.status === 'ready' ? events.data : undefined;
  const listData = lists.status === 'ready' ? lists.data : undefined;
  const calendarSettings = settings.status === 'ready' ? settings.data : DEFAULT_CALENDAR_SETTINGS;
  // 繰り返しを展開するのは、予定か日付が変わったときだけ（時刻が進むたびには数え直さない）
  return useMemo(() => {
    if (all === undefined || listData === undefined) return [];
    return occurrencesBetween(shownEvents(all, listData, hidden), today, today, calendarSettings);
  }, [all, listData, hidden, today, calendarSettings]);
}

const HEADING_CLASS = 'pt-3 pb-0.5 first:pt-0 text-xs font-semibold';

/**
 * 今日（2026-12-25 の依頼。前の「今日やること」と「今日の予定」を 1 本にした）。
 * 期限が過ぎたもの（古い順）、時刻のあるもの（予定とタスクを時刻の順に。「いま」の線を引く）、
 * 時刻のないものの順。過ぎたものが多いときは、今日の分が押し流されないように畳む
 */
export function TodayPanel({
  tasks,
  statuses,
  today,
}: {
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
  today: DateOnly;
}) {
  const repositories = useRepositories();
  const occurrences = useTodayOccurrences(today);
  const now = useNow();
  const clock = format(now, 'HH:mm');
  const [allLate, setAllLate] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const limit = useMediaQuery('(max-width: 699px)') ? 3 : 5;
  const { late, due, finishedSome } = todayTodos(tasks, statuses, today);
  const events = todayEvents(occurrences, today, clock);
  const { wholeDay, before, after, anytime, next } = todayPlan(due, events, clock);
  const count = late.length + due.length;
  const rest = late.length - limit;
  const nextWeek = quickDates(today).at(-1);
  const timed = before.length + after.length > 0;

  // 押した行やボタンは消えるので、キーボードの居場所をなくさないよう見出しへ移す
  function focusHeading() {
    headingRef.current?.focus({ preventScroll: true });
  }

  const taskRow = (task: Task, time?: string) => (
    <TodayTaskRow
      key={task.id}
      task={task}
      time={time}
      today={today}
      now={now}
      statuses={statuses}
      onLeave={focusHeading}
    />
  );
  const timedRow = (entry: TimedEntry) => {
    if (entry.kind === 'task') return taskRow(entry.task, entry.time);
    const { row, time } = entry;
    // 始まっていて、まだ終わっていない予定
    const running = time <= clock && !row.past;
    return (
      <TodayEventRow
        key={`${row.occurrence.event.id}:${row.occurrence.startDate}`}
        row={row}
        today={today}
        tag={running ? 'いまの予定' : row === next ? '次の予定' : undefined}
      />
    );
  };

  const notes = [shortDateLabel(today)];
  if (count > 0) notes.push(`やること ${String(count)}`);
  if (events.length > 0) notes.push(`予定 ${String(events.length)}`);

  return (
    <InboxSection title="今日" note={notes.join('・')} headingRef={headingRef}>
      <div className="px-1">
        {late.length > 0 && (
          <>
            <h3 className="pb-0.5 text-xs font-semibold text-red-700">期限が過ぎています</h3>
            <ul aria-label="期限が過ぎています">
              {(allLate ? late : late.slice(0, limit)).map((task) => taskRow(task))}
            </ul>
            {rest > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 py-1.5">
                <SmallButton
                  aria-expanded={allLate}
                  onClick={() => {
                    setAllLate(!allLate);
                  }}
                >
                  {allLate ? `${String(limit)} 件だけにする` : `ほか ${String(rest)} 件を見る`}
                </SmallButton>
                {nextWeek !== undefined && (
                  <SmallButton
                    title={shortDateLabel(nextWeek.date)}
                    onClick={() => {
                      focusHeading();
                      void moveTasksDueWithUndo(repositories, late, nextWeek.date);
                    }}
                    className="ml-auto"
                  >
                    {`${String(late.length)} 件まとめて来週へ`}
                  </SmallButton>
                )}
              </div>
            )}
          </>
        )}
        {(timed || wholeDay.length > 0) && (
          <>
            <h3 className={`${HEADING_CLASS} text-ink-muted`}>時刻のあるもの</h3>
            <ul aria-label="時刻のあるもの">
              {wholeDay.map((row) => (
                <TodayEventRow
                  key={`${row.occurrence.event.id}:${row.occurrence.startDate}`}
                  row={row}
                  today={today}
                />
              ))}
              {before.map(timedRow)}
              {timed && (
                <li className="flex items-center gap-2 py-0.5 text-xs text-ai tabular-nums after:h-px after:flex-1 after:bg-ai">
                  {`いま ${clock}`}
                </li>
              )}
              {after.map(timedRow)}
            </ul>
          </>
        )}
        {anytime.length > 0 && (
          <>
            <h3 className={`${HEADING_CLASS} text-ink-muted`}>今日のどこかで</h3>
            <ul aria-label="今日のどこかで">{anytime.map((task) => taskRow(task))}</ul>
          </>
        )}
        {count === 0 && (
          <p className="py-2 text-sm text-ink-muted">
            {finishedSome ? '今日の分は、ぜんぶ終わりました。' : '今日までのものはありません。'}
          </p>
        )}
      </div>
    </InboxSection>
  );
}
