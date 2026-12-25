import * as ContextMenu from '@radix-ui/react-context-menu';
import type { ReactElement } from 'react';
import {
  CaretRightIcon as ChevronRight,
  CheckIcon as Check,
  ClipboardCopyIcon as ClipboardCopy,
  CopyIcon as Copy,
  PencilSimpleIcon as Pencil,
  TrashIcon as Trash2,
} from '../../components/icons';
import { listColor } from '../../domain/calendarLists';
import { ownColor } from '../../domain/taskColor';
import { eventTitle } from '../../domain/events';
import { COLOR_TOKENS, type CalendarEvent, type ColorToken } from '../../domain/types';
import { COLOR_STYLES, fillStyle } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { openEvent } from '../../state/eventDialog';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { showToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';
import { eventClipboard } from './eventCopy';
import { requestRemoveEvent } from './eventDelete';
import { useCalendarLists, useEvents } from '../../state/liveData';
import {
  blockKeyboardContextMenu,
  blockKeyboardContextMenuKey,
} from '../../lib/keyboardContextMenu';

const CONTENT_CLASS = 'z-[60] min-w-48 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line';
const ITEM_CLASS =
  'flex min-h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm text-ink outline-none select-none data-[highlighted]:bg-paper-sunken';

/** メニューの中身。開いたときだけ作る */
function MenuItems({ event }: { event: CalendarEvent }) {
  const repositories = useRepositories();
  const events = useEvents();
  const title = eventTitle(event);
  const lists = useCalendarLists();
  const own = ownColor(event);
  const placeColor = listColor(event.listId, lists.status === 'ready' ? lists.data : []);

  function setColor(color: ColorToken | null) {
    repositories.events.update(event.id, { color }).catch((error: unknown) => {
      reportActionError(error, '色を変えられませんでした。もう一度お試しください');
    });
  }

  function duplicate() {
    repositories.events
      .create({
        title: `${event.title}（コピー）`,
        allDay: event.allDay,
        startDate: event.startDate,
        startTime: event.startTime,
        endDate: event.endDate,
        endTime: event.endTime,
        color: own,
        listId: event.listId ?? null,
        location: event.location,
        memo: event.memo,
        recurrence: event.recurrence,
        recurrenceUntil: event.recurrenceUntil,
        dateRule: event.dateRule ?? null,
      })
      .then(() => {
        showToast({ message: `予定「${title}」を複製しました` });
      })
      .catch((error: unknown) => {
        reportActionError(error, '予定を複製できませんでした。もう一度お試しください');
      });
  }

  function remove() {
    // 一緒に作った予定があれば、「この予定だけ／すべて」を選ぶ小窓を出す
    requestRemoveEvent(
      repositories.events,
      event,
      events.status === 'ready' ? events.data : [event],
    ).catch((error: unknown) => {
      reportActionError(error, '予定を削除できませんでした。もう一度お試しください');
    });
  }

  const colorItem = (value: ColorToken | null, label: string) => {
    return (
      <ContextMenu.Item
        key={value ?? 'auto'}
        onSelect={() => {
          // リストと同じ色なら、リストの色に合わせる（小窓の色の一覧と同じ）
          setColor(value === placeColor ? null : value);
        }}
        className={ITEM_CLASS}
      >
        <span
          aria-hidden="true"
          style={fillStyle(value ?? placeColor)}
          className="size-3.5 shrink-0 rounded-full"
        />
        <span className="flex-1">{label}</span>
        {own === value && <Check aria-hidden="true" className="size-4" />}
        {own === value && <span className="sr-only">（選択中）</span>}
      </ContextMenu.Item>
    );
  };

  return (
    <>
      <ContextMenu.Item
        onSelect={() => {
          openEvent(event.id);
        }}
        className={ITEM_CLASS}
      >
        <Pencil aria-hidden="true" className="size-4" />
        開いて編集
      </ContextMenu.Item>
      <ContextMenu.Item onSelect={duplicate} className={ITEM_CLASS}>
        <Copy aria-hidden="true" className="size-4" />
        複製
      </ContextMenu.Item>
      <ContextMenu.Item
        onSelect={() => {
          eventClipboard.getState().copy(event);
          showToast({
            message: `予定「${title}」をコピーしました。カレンダーの日を右クリックして貼り付けます`,
          });
        }}
        className={ITEM_CLASS}
      >
        <ClipboardCopy aria-hidden="true" className="size-4" />
        コピー
      </ContextMenu.Item>
      <ContextMenu.Sub>
        <ContextMenu.SubTrigger className={ITEM_CLASS}>
          <span
            aria-hidden="true"
            style={fillStyle(own ?? placeColor)}
            className="size-4 shrink-0 rounded-full"
          />
          <span className="flex-1">色</span>
          <ChevronRight aria-hidden="true" className="size-4" />
        </ContextMenu.SubTrigger>
        <ContextMenu.Portal>
          <ContextMenu.SubContent
            collisionPadding={8}
            className={cx(CONTENT_CLASS, 'max-h-80 overflow-y-auto')}
          >
            {colorItem(null, 'リストの色')}
            {COLOR_TOKENS.map((token) => colorItem(token, COLOR_STYLES[token].label))}
          </ContextMenu.SubContent>
        </ContextMenu.Portal>
      </ContextMenu.Sub>
      <ContextMenu.Separator className="my-1 h-px bg-line" />
      <ContextMenu.Item onSelect={remove} className={cx(ITEM_CLASS, 'text-red-700')}>
        <Trash2 aria-hidden="true" className="size-4" />
        {event.recurrence !== null || event.dateRule != null ? '削除（すべての回）' : '削除'}
      </ContextMenu.Item>
    </>
  );
}

/**
 * カレンダーの予定の右クリックメニュー（開く・複製・コピー・色・削除。2026-12-17）。
 * キーボードでは、予定を選んでもメニューは開かない（右クリックだけ。2026-12-21）。タッチ操作の画面では使わない
 */
export function EventContextMenu({
  event,
  children,
}: {
  event: CalendarEvent;
  children: ReactElement;
}) {
  const coarse = useMediaQuery('(pointer: coarse)');
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        asChild
        disabled={coarse}
        // 日のマスの右クリックメニュー（貼り付け）は開かず、予定のメニューだけを開く
        onContextMenu={(e) => {
          e.stopPropagation();
          // キーボード（Shift＋F10・メニューキー）では開かない（2026-12-21 の依頼）。右クリックだけで開く
          blockKeyboardContextMenu(e);
        }}
        onKeyDown={blockKeyboardContextMenuKey}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          aria-label={`予定「${eventTitle(event)}」の操作`}
          collisionPadding={8}
          // メニューは画面の別の場所に描くが、React の上ではカレンダーの中にある。押した操作が
          // カレンダー（空いた所のドラッグ・マスのクリックで予定を作る）へ伝わらないようにする
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
          }}
          className={CONTENT_CLASS}
        >
          <MenuItems event={event} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
