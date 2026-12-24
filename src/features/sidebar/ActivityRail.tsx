import * as Popover from '@radix-ui/react-popover';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  CalendarBlankIcon as Calendar,
  CheckSquareIcon as CheckSquare,
  GearSixIcon as Gear,
  KeyboardIcon as Keyboard,
  ListIcon as Menu,
  MagnifyingGlassIcon as Search,
  NotebookIcon as Notebook,
} from '../../components/icons';
import { cx } from '../../lib/cx';
import { sidePanelStore, useSidePanelOpen } from '../../state/sidePanel';
import { openShortcuts } from '../../state/shortcutsStore';
import { setPaletteOpen } from '../../state/paletteStore';
import type { AppArea } from './area';
import { CaptureLink } from '../capture/CaptureLink';
import { useLastPage, type PlaceArea } from '../../state/lastPlaces';

/** 左のアイコンの列（24px）だけは線を 2px にする（ほかは icons.ts の 1.5px） */
const RAIL_STROKE = 2;

// アイコンで切り替える種類（設定はここに置かないので、前回のページを覚える種類と同じ）
const AREAS: readonly { area: PlaceArea; to: string; label: string; icon: ReactNode }[] = [
  { area: 'tasks', to: '/', label: 'タスク', icon: <CheckSquare strokeWidth={RAIL_STROKE} /> },
  { area: 'notes', to: '/notes', label: 'ノート', icon: <Notebook strokeWidth={RAIL_STROKE} /> },
  {
    area: 'calendar',
    to: '/calendar',
    label: 'カレンダー',
    icon: <Calendar strokeWidth={RAIL_STROKE} />,
  },
];

const RAIL_BUTTON_CLASS =
  'inline-flex size-10 items-center justify-center rounded-xl text-ink transition-colors hover:bg-paper [&_svg]:size-6';

const MENU_ITEM_CLASS =
  'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-ink hover:bg-paper-sunken [&_svg]:size-4 [&_svg]:shrink-0';

/**
 * サイドバーの左端の細い列。上にロゴ（Inbox を開く）、アイコンで「タスク」「ノート」「カレンダー」を切り替え、
 * いちばん下の ≡ で、ショートカット・設定のメニューを出す。
 * パソコンでは、いまの種類のアイコンを押すとサイドパネルを開け閉めし、ほかの種類のアイコンはその画面へ移ってパネルを開く。
 * スマホのメニュー（drawer）の中では、アイコンを押してもメニューは閉じない（右の一覧から選ぶため）
 */
export function ActivityRail({
  area,
  drawer,
  onNavigate,
}: {
  area: AppArea | null;
  drawer: boolean;
  /** ≡ のメニューから別の画面・小窓へ移るとき（スマホではメニューを閉じる） */
  onNavigate: (() => void) | undefined;
}) {
  const panelOpen = useSidePanelOpen();
  const lastPages: Record<PlaceArea, string | undefined> = {
    tasks: useLastPage('tasks'),
    notes: useLastPage('notes'),
    calendar: useLastPage('calendar'),
  };
  return (
    <div className="relative z-10 flex h-full w-16 shrink-0 flex-col items-center gap-1 border-r border-line bg-paper-sunken py-4">
      <div className="mb-4">
        <CaptureLink current={area === 'capture'} onNavigate={onNavigate} />
      </div>
      <ul className="flex flex-col items-center gap-2">
        {AREAS.map((item) => {
          const current = item.area === area;
          // 名前は変えず、開け閉めの状態は aria-expanded で伝える（見た目の説明は title に）
          const hint =
            drawer || !current
              ? item.label
              : `${item.label}（一覧を${panelOpen ? '閉じる' : '開く'}）`;
          return (
            <li key={item.area}>
              <Link
                // ほかの種類へ移るときは、前回開いていたページへ（2026-12-17 の依頼）
                to={(current ? undefined : lastPages[item.area]) ?? item.to}
                aria-label={item.label}
                title={hint}
                aria-current={current ? 'true' : undefined}
                aria-expanded={drawer ? undefined : current && panelOpen}
                onClick={(event) => {
                  if (drawer) return;
                  if (current) {
                    event.preventDefault();
                    sidePanelStore.getState().setOpen(!panelOpen);
                  } else {
                    sidePanelStore.getState().setOpen(true);
                  }
                }}
                className={cx(RAIL_BUTTON_CLASS, current && 'bg-paper text-ink ring-1 ring-line')}
              >
                <span aria-hidden="true">{item.icon}</span>
              </Link>
            </li>
          );
        })}
        <li className="mt-2 border-t border-line pt-3">
          {/* タスク・ノート・予定をまとめて探す小窓（Ctrl+K と同じ） */}
          <button
            type="button"
            aria-label="検索"
            title="検索（Ctrl+K）"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => {
              onNavigate?.();
              setPaletteOpen(true);
            }}
            className={RAIL_BUTTON_CLASS}
          >
            <span aria-hidden="true">
              <Search strokeWidth={RAIL_STROKE} />
            </span>
          </button>
        </li>
      </ul>
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label="その他のメニュー"
            title="その他のメニュー"
            className={cx(RAIL_BUTTON_CLASS, 'mt-auto')}
          >
            <Menu aria-hidden="true" strokeWidth={RAIL_STROKE} />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label="その他のメニュー"
            side="right"
            align="end"
            sideOffset={8}
            collisionPadding={8}
            className="z-50 w-60 rounded-xl bg-paper-raised p-1.5 shadow-xl ring-1 ring-line focus:outline-none"
          >
            <ul className="space-y-0.5">
              <li>
                <Popover.Close asChild>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate?.();
                      openShortcuts();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <Keyboard aria-hidden="true" />
                    <span className="flex-1">キーボードショートカット</span>
                    <kbd aria-hidden="true" className="font-sans text-xs text-ink-muted">
                      Ctrl+/
                    </kbd>
                  </button>
                </Popover.Close>
              </li>
              <li className="border-t border-line pt-0.5">
                <Popover.Close asChild>
                  <Link
                    to="/settings"
                    // スマホのメニューは開いたままにして、設定の区分を選べるようにする（2026-12-24 の依頼）
                    onClick={drawer ? undefined : onNavigate}
                    className={MENU_ITEM_CLASS}
                  >
                    <Gear aria-hidden="true" />
                    <span className="flex-1">設定</span>
                    <kbd aria-hidden="true" className="font-sans text-xs text-ink-muted">
                      Ctrl+,
                    </kbd>
                  </Link>
                </Popover.Close>
              </li>
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
