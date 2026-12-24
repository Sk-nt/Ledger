import * as ContextMenu from '@radix-ui/react-context-menu';
import { useState, type MouseEvent, type ReactElement } from 'react';
import { ClipboardPasteIcon as Paste, PlusIcon as Plus } from '../../components/icons';
import { eventTitle } from '../../domain/events';
import type { DateOnly } from '../../domain/types';
import { openNewEvent } from '../../state/eventDialog';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { showUndoToast } from '../../state/toastStore';
import { useStore } from 'zustand';
import { reportActionError } from '../tasks/taskActions';
import { copyInput, eventClipboard } from './eventCopy';

const CONTENT_CLASS = 'z-[60] min-w-56 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line';
const ITEM_CLASS =
  'flex min-h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm text-ink outline-none select-none data-[highlighted]:bg-paper-sunken data-[disabled]:cursor-default data-[disabled]:text-ink-muted';

/**
 * カレンダーの日（空いた所）の右クリックメニュー（2026-12-17）。
 * 予定の右クリックの「コピー」で覚えた予定を、その日に貼り付ける。dateAt で右クリックした場所の日を決める
 */
export function DayContextMenu({
  dateAt,
  children,
}: {
  dateAt: (event: MouseEvent) => DateOnly | null;
  children: ReactElement;
}) {
  const coarse = useMediaQuery('(pointer: coarse)');
  const repositories = useRepositories();
  const copied = useStore(eventClipboard, (state) => state.copied);
  const [date, setDate] = useState<DateOnly | null>(null);

  function paste() {
    if (copied === null || date === null) return;
    const title = eventTitle(copied);
    repositories.events
      .create(copyInput(copied, date))
      .then((created) => {
        showUndoToast(`予定「${title}」を貼り付けました`, () =>
          repositories.events.remove(created.id),
        );
      })
      .catch((error: unknown) => {
        reportActionError(error, '予定を貼り付けられませんでした。もう一度お試しください');
      });
  }

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        asChild
        disabled={coarse}
        onContextMenu={(event) => {
          setDate(dateAt(event));
        }}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          aria-label="カレンダーの日の操作"
          collisionPadding={8}
          // 押した操作が、下のカレンダー（ドラッグで予定を作る・マスのクリック）へ伝わらないようにする
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
          }}
          className={CONTENT_CLASS}
        >
          <ContextMenu.Item disabled={copied === null} onSelect={paste} className={ITEM_CLASS}>
            <Paste aria-hidden="true" className="size-4" />
            {copied === null
              ? '貼り付け（コピーした予定はありません）'
              : `「${eventTitle(copied)}」を貼り付け`}
          </ContextMenu.Item>
          <ContextMenu.Item
            onSelect={() => {
              if (date === null) return;
              openNewEvent({
                allDay: true,
                startDate: date,
                startTime: '09:00',
                endDate: date,
                endTime: '09:30',
              });
            }}
            className={ITEM_CLASS}
          >
            <Plus aria-hidden="true" className="size-4" />
            この日に予定を作成
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
