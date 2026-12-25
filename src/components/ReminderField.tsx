import * as Popover from '@radix-ui/react-popover';
import { useState } from 'react';
import {
  REMINDER_ALL_DAY_OPTIONS,
  REMINDER_TIMED_OPTIONS,
  reminderLabel,
  remindersSummary,
} from '../domain/reminders';
import { NotificationPrompt } from '../features/notifications/NotificationPrompt';
import { useReminderPrefs } from '../state/reminderPrefs';
import { CaretDownIcon as CaretDown } from './icons';

/**
 * リマインドを選ぶ行の値（2026-12-21 の依頼）。押すと「何分前」を、いくつでもチェックで選べる。
 * 決めていない（null）なら設定の既定で知らせる。全部外すと知らせない
 */
export function ReminderField({
  id,
  value,
  allDay,
  onChange,
  allowDefault = true,
}: {
  id?: string;
  /** 「設定の既定に戻す」を出す（タスクは既定がなく「しない」から始めるので出さない。2026-12-21） */
  allowDefault?: boolean;
  value: readonly number[] | null;
  allDay: boolean;
  onChange: (value: number[] | null) => void;
}) {
  const prefs = useReminderPrefs();
  const [open, setOpen] = useState(false);
  const options: readonly number[] = allDay ? REMINDER_ALL_DAY_OPTIONS : REMINDER_TIMED_OPTIONS;
  const defaults = [allDay ? 0 : prefs.leadMinutes];
  const current = value ?? defaults;
  const summary = remindersSummary(value, allDay, prefs);

  function toggle(minutes: number) {
    const next = current.includes(minutes)
      ? current.filter((m) => m !== minutes)
      : [...current, minutes].sort((a, b) => a - b);
    onChange(next);
  }

  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            id={id}
            type="button"
            aria-label={`リマインド：${summary}`}
            className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-md px-2 text-right text-sm text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <span className="truncate">{summary}</span>
            <CaretDown aria-hidden="true" className="size-4 shrink-0 -rotate-90" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="end"
            sideOffset={6}
            collisionPadding={8}
            aria-label="リマインドを選ぶ"
            // 小窓（z-50）の上に出す
            className="z-[60] w-64 rounded-xl bg-paper-raised p-2 shadow-xl ring-1 ring-line focus:outline-none"
          >
            <fieldset>
              <legend className="px-2 pb-1 text-xs text-ink-muted">
                {allDay ? 'その日の通知の時刻から' : '開始の時刻から'}
              </legend>
              {options.map((minutes) => (
                <label
                  key={minutes}
                  className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-ink hover:bg-paper-sunken"
                >
                  <input
                    type="checkbox"
                    checked={current.includes(minutes)}
                    onChange={() => {
                      toggle(minutes);
                    }}
                    className="size-4 accent-ai"
                  />
                  {reminderLabel(minutes, allDay, prefs.allDayTime)}
                </label>
              ))}
            </fieldset>
            <div className="mt-1 flex justify-between gap-2 border-t border-line px-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onChange([]);
                }}
                className="min-h-8 rounded-md px-2 text-xs text-ink-muted hover:bg-paper-sunken hover:text-ink"
              >
                しない
              </button>
              {allowDefault && (
                <button
                  type="button"
                  aria-pressed={value === null}
                  onClick={() => {
                    onChange(null);
                  }}
                  className="min-h-8 rounded-md px-2 text-xs text-ink-muted hover:bg-paper-sunken hover:text-ink aria-pressed:font-medium aria-pressed:text-ink"
                >
                  設定の既定に戻す
                </button>
              )}
            </div>
            {current.length > 0 && (
              <div className="mt-2 px-2 pb-1 empty:hidden">
                <NotificationPrompt />
              </div>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </>
  );
}
