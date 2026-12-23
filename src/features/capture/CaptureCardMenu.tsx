import * as Popover from '@radix-ui/react-popover';
import { addDays, nextMonday } from 'date-fns';
import { useId, useRef, useState, type ReactNode } from 'react';
import { DatePickerInput } from '../../components/DatePickerInput';
import {
  CalendarDotsIcon as Calendar,
  EllipsisIcon as Ellipsis,
  NoteIcon as Note,
  RotateCwClockIcon as Later,
  TrashIcon as Trash,
} from '../../components/icons';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly } from '../../domain/types';
import { parseDateOnly, toDateOnly } from '../../lib/date';

const TILE_CLASS =
  'min-h-14 w-full rounded-xl border border-ink/20 text-xs text-ink hover:border-ink/40 hover:bg-paper-sunken';
const TILE_FACE_CLASS = 'flex flex-col items-center justify-center gap-1';

/**
 * カードの右上の「…」。上に「いつやりますか？」（今日・明日・来週・日付を選ぶ）、
 * 下に「あとで・ノートにする・ゴミ箱」を並べて出す（2026-12-23 の依頼）
 */
export function CaptureCardMenu({
  title,
  today,
  onDate,
  onLater,
  onNote,
  onTrash,
  onDone,
}: {
  title: string;
  today: DateOnly;
  onDate: (date: DateOnly) => void;
  onLater: () => void;
  onNote: () => void;
  onTrash: () => void;
  /** 選び終わって、入力欄へ戻るとき */
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const chosenRef = useRef(false);
  const headingId = useId();

  const base = parseDateOnly(today);
  const dates: { label: string; date: DateOnly }[] = [
    { label: '今日', date: today },
    { label: '明日', date: toDateOnly(addDays(base, 1)) },
    { label: '来週', date: toDateOnly(nextMonday(base)) },
  ];
  const items: { label: string; icon: ReactNode; run: () => void }[] = [
    { label: 'あとで', icon: <Later />, run: onLater },
    { label: 'ノートにする', icon: <Note />, run: onNote },
    { label: 'ゴミ箱', icon: <Trash />, run: onTrash },
  ];

  function choose(run: () => void) {
    chosenRef.current = true;
    setOpen(false);
    run();
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        chosenRef.current = false;
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`「${title}」を整理する`}
          title="整理する"
          className="relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink data-[state=open]:bg-paper-sunken data-[state=open]:text-ink"
        >
          <Ellipsis aria-hidden="true" className="size-5" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={`「${title}」を整理する`}
          align="end"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            // 選ぶとカードごと消えるので、「…」ではなく入力欄へ戻る
            if (!chosenRef.current) return;
            event.preventDefault();
            onDone();
          }}
          className="z-40 w-96 max-w-[calc(100vw-1rem)] rounded-xl bg-paper-raised p-3 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <p id={headingId} className="mb-2 text-sm font-medium text-ink">
            いつやりますか？
          </p>
          <ul aria-labelledby={headingId} className="grid grid-cols-4 gap-2">
            {dates.map(({ label, date }) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => {
                    choose(() => {
                      onDate(date);
                    });
                  }}
                  className={`${TILE_CLASS} ${TILE_FACE_CLASS}`}
                >
                  <span className="font-medium">{label}</span>
                  <span className="text-ink-muted">{shortDateLabel(date)}</span>
                </button>
              </li>
            ))}
            <li>
              <DatePickerInput
                label="日付を選ぶ"
                value=""
                min={today}
                onChange={(value) => {
                  if (value === '') return;
                  choose(() => {
                    onDate(value);
                  });
                }}
                className={`${TILE_CLASS} justify-center`}
                face={
                  <span className={`${TILE_FACE_CLASS} [&_svg]:size-4`}>
                    <span className="font-medium">日付を選ぶ</span>
                    <Calendar />
                  </span>
                }
              />
            </li>
          </ul>
          <ul className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
            {items.map(({ label, icon, run }) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => {
                    choose(run);
                  }}
                  className={`${TILE_CLASS} ${TILE_FACE_CLASS} [&_svg]:size-5`}
                >
                  <span aria-hidden="true">{icon}</span>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
