import * as Dialog from '@radix-ui/react-dialog';
import { PlusIcon as Plus, XIcon as X } from '../../components/icons';
import { ACCENT_ROUND_BUTTON_CLASS } from '../../components/ui/accentButton';
import { eventColor } from '../../domain/calendarLists';
import { eventTitle, type EventOccurrence } from '../../domain/events';
import { dayAgenda, dayEvents, mergeAgenda } from '../../domain/quickCalendar';
import { WEEKDAY_LABELS } from '../../domain/recurrence';
import { taskColor } from '../../domain/taskColor';
import type { DateOnly, Task } from '../../domain/types';
import { barProps } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { parseDateOnly } from '../../lib/date';
import { openEvent, openNewEvent } from '../../state/eventDialog';
import { TaskContextMenu } from '../tasks/TaskContextMenu';
import { EventContextMenu } from './EventContextMenu';

const ROW_CLASS =
  'flex w-full items-baseline gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-paper-sunken';

/**
 * 月の表示で日のマスの空いた所を押すと開く、その日の予定とタスクの一覧（2026-12-17 の依頼）。
 * 右上の × で閉じる。＋ の丸いボタン（何もない日は「予定もタスクもありません」の右）でその日に予定を作る
 * 1 行に 1 件、時刻の早い順（終日は後ろ）。押すと、その予定・タスクの編集の小窓へ移る
 */
export function DayListDialog({
  date,
  occurrences,
  tasks,
  onOpenTask,
  onClose,
}: {
  date: DateOnly | null;
  occurrences: readonly EventOccurrence[];
  tasks: readonly Task[];
  onOpenTask: (id: string, mode?: 'view' | 'edit') => void;
  onClose: () => void;
}) {
  const day = date === null ? null : parseDateOnly(date);
  const rows =
    date === null ? [] : mergeAgenda(dayEvents(occurrences, date), dayAgenda(tasks, date));
  const createButton = (
    <button
      type="button"
      aria-label="この日に予定を作成"
      title="この日に予定を作成"
      onClick={() => {
        if (date === null) return;
        onClose();
        openNewEvent({
          allDay: true,
          startDate: date,
          startTime: '09:00',
          endDate: date,
          endTime: '10:00',
        });
      }}
      className={ACCENT_ROUND_BUTTON_CLASS}
    >
      <Plus aria-hidden="true" />
    </button>
  );
  const heading =
    day === null
      ? ''
      : `${String(day.getMonth() + 1)}月${String(day.getDate())}日（${WEEKDAY_LABELS[day.getDay()] ?? ''}）`;

  return (
    <Dialog.Root
      open={date !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[80dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl bg-paper p-5 shadow-2xl ring-1 ring-line focus:outline-none"
        >
          {/* 見出しの右に、予定の作成（一覧があるとき）と、閉じる × */}
          <div className="mb-3 flex items-center gap-2">
            <Dialog.Title className="min-w-0 flex-1 text-base font-semibold text-ink">
              {heading}
            </Dialog.Title>
            {rows.length > 0 && createButton}
            <Dialog.Close
              aria-label="閉じる"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-ink-muted ring-1 ring-line hover:bg-paper-sunken hover:text-ink"
            >
              <X aria-hidden="true" className="size-4" />
            </Dialog.Close>
          </div>
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {rows.length === 0 ? (
              <div className="flex items-center gap-3 py-1">
                <p className="text-sm text-ink-muted">予定もタスクもありません</p>
                {createButton}
              </div>
            ) : (
              <ul aria-label={`${heading}の予定とタスク`} className="space-y-0.5">
                {rows.map((row) => {
                  if (row.kind === 'event') {
                    const { event } = row.occurrence;
                    return (
                      <li key={`e:${event.id}:${row.occurrence.startDate}`}>
                        <EventContextMenu event={event}>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              openEvent(event.id);
                            }}
                            className={ROW_CLASS}
                          >
                            <span className="w-10 shrink-0 text-ink-muted tabular-nums">
                              {row.time ?? '終日'}
                            </span>
                            <span
                              style={barProps(eventColor(event)).style}
                              aria-hidden="true"
                              className={cx(
                                'size-2.5 shrink-0 self-center rounded-full ring-1 ring-ink/20',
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
                  return (
                    <li key={`t:${task.id}`}>
                      <TaskContextMenu task={task}>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenTask(task.id);
                          }}
                          className={ROW_CLASS}
                        >
                          <span className="w-10 shrink-0 text-ink-muted tabular-nums">
                            {time ?? '終日'}
                          </span>
                          <span
                            style={barProps(taskColor(task)).style}
                            aria-hidden="true"
                            className={cx(
                              'h-3 w-1 shrink-0 self-center rounded-full ring-1 ring-ink/20',
                              barProps(taskColor(task)).className,
                            )}
                          />
                          <span className="min-w-0 flex-1 break-words text-ink">
                            {task.title === '' ? '無題' : task.title}
                            <span className="sr-only">（タスク）</span>
                          </span>
                        </button>
                      </TaskContextMenu>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
