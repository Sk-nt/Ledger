import * as Dialog from '@radix-ui/react-dialog';
import {
  GearSixIcon as Gear,
  ListIcon as Menu,
  MagnifyingGlassIcon as MagnifyingGlass,
  XIcon as X,
} from '../components/icons';
import { lazy, Suspense, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/States';
import { Toaster } from '../components/ui/Toaster';
import { CommandPalette } from '../features/command-palette/CommandPalette';
import { usePaletteShortcut } from '../features/command-palette/usePaletteShortcut';
import { useShortcutsShortcut } from '../features/shortcuts/useShortcutsShortcut';
import { TaskRenameDialog } from '../features/tasks/TaskRenameDialog';
import { CaptureLink } from '../features/capture/CaptureLink';
import { useCaptureShortcut } from '../features/capture/useCaptureShortcut';
import { Sidebar } from '../features/sidebar/Sidebar';
import { areaOf } from '../features/sidebar/area';
import { WelcomeRedirect } from './WelcomeRedirect';
import { QuickCalendar } from '../features/quick-calendar/QuickCalendar';
import { QuickAddDialog } from '../features/tasks/QuickAddDialog';
import { useQuickAddShortcut } from '../features/tasks/useQuickAddShortcut';
import { NoteTabs } from '../features/notes/NoteTabs';
import { useDiscardEmptyNotes } from '../features/notes/useDiscardEmptyNotes';
import { useApplyTheme } from '../state/themeStore';
import { useReminderNotifications } from '../features/notifications/useReminderNotifications';
import { useMediaQuery } from '../state/media';
import { useTaskPanel } from '../state/taskPanel';
import { useShortcutsOpen } from '../state/shortcutsStore';

import { cx } from '../lib/cx';
import { setPaletteOpen } from '../state/paletteStore';
import { useEventDialog } from '../state/eventDialog';
import { AppErrorBoundary } from './AppErrorBoundary';
import { HeaderSlotProvider } from './headerSlot';
import { useRememberPage } from '../state/lastPlaces';
import { EventDeleteDialog } from '../features/calendar/EventDeleteDialog';

// 予定の小窓は、開くときにだけ読み込む（検索やサイドパネルから、どの画面でも開ける）
const EventDialog = lazy(() =>
  import('../features/calendar/EventDialog').then((m) => ({ default: m.EventDialog })),
);
// タスクの詳細・ショートカットの一覧も、開くときにだけ読み込む。
// 開くためのキー操作（? など）は、下の AppLayout で常に受け付ける。
// タスクの追加は、開いてすぐ打った文字を落とさないよう、はじめから読み込んでおく
const TaskDetailPanel = lazy(() =>
  import('../features/tasks/detail/TaskDetailPanel').then((m) => ({
    default: m.TaskDetailPanel,
  })),
);
const ShortcutsDialog = lazy(() =>
  import('../features/shortcuts/ShortcutsDialog').then((m) => ({ default: m.ShortcutsDialog })),
);

/** クイックカレンダーを出す横幅（一覧の幅を確保するため、広い画面だけ） */
const QUICK_CALENDAR_QUERY = '(min-width: 1440px)';

/**
 * 画面上部のバー。左に画面ごとの差し込み口（スマホではその前にメニューとロゴ）、右に検索・設定（スマホだけ。
 * PC では左のサイドバーにある）。表示形式の切り替えは、2026-12-18 の依頼で各タスクの画面の見出しの右（＋の左）へ移した
 */
function AppHeader({ onSlot }: { onSlot: (element: HTMLDivElement | null) => void }) {
  const location = useLocation();
  // メニューは、中のリンクやボタンで別の画面へ移るときに閉じる（Sidebar の onNavigate）。
  // 画面が移っただけで閉じると、メニューの中で開いた確認の小窓と同時に消えて、画面が操作できなくなることがある
  const [open, setOpenState] = useState(false);
  // メニューを開いたときの画面（閉じたときに画面が移っていれば、フォーカスを戻さないため）
  const openedFromRef = useRef<string | null>(null);
  const setOpen = (next: boolean) => {
    if (next) openedFromRef.current = location.pathname;
    setOpenState(next);
  };
  const onNotes = location.pathname.startsWith('/notes');
  // パソコンの幅では、上のバーに出すものがないので、バーごと隠す（中身のない帯が見出しの上の空白に見えるため。
  // 2026-12-17 の依頼。2026-12-18 から表示形式の切り替えも見出しへ移したので、タスクの画面も同じ）。
  // ノートの編集はタイトルを出すので残す
  const editingNote = /^\/notes\/(?!folders\/)[^/]+$/.test(location.pathname);
  return (
    <header
      className={cx(
        'z-20 shrink-0 border-b border-line bg-paper/95 backdrop-blur',
        !editingNote && 'md:hidden',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 flex-1 basis-0 items-center gap-2">
          {/* メニューはモーダルにしない（中で開く確認の小窓と重なっても、閉じたあと画面が操作できなくならないように）。
              外を押す・Esc・フォーカスが外へ出ると閉じる */}
          <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
            <Dialog.Trigger asChild>
              <Button
                variant="ghost"
                aria-label="メニューを開く"
                className="shrink-0 px-2 md:hidden"
              >
                <Menu aria-hidden="true" className="size-5" />
              </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
              {open && <div aria-hidden="true" className="fixed inset-0 z-40 bg-scrim" />}
              <Dialog.Content
                aria-describedby={undefined}
                // 画面が移って閉じたときは、メニューのボタンへフォーカスを戻さない
                // （開いた画面の入力欄、たとえば新しいノートのタイトルからフォーカスを奪わないように）
                onCloseAutoFocus={(event) => {
                  // HashRouter なので、いまの画面は # のあと
                  const hashPath = window.location.hash.slice(1).split('?')[0] ?? '';
                  const current = hashPath === '' ? '/' : hashPath;
                  if (current !== openedFromRef.current) event.preventDefault();
                }}
                className="fixed inset-y-0 left-0 z-50 w-80 max-w-[90vw] bg-paper-sunken shadow-xl focus:outline-none"
              >
                <Dialog.Title className="sr-only">メニュー</Dialog.Title>
                <Dialog.Close asChild>
                  <Button
                    variant="ghost"
                    aria-label="メニューを閉じる"
                    className="absolute top-3 right-3 px-2"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                </Dialog.Close>
                <Sidebar
                  drawer
                  onNavigate={() => {
                    setOpen(false);
                  }}
                />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <span className="flex shrink-0 items-center gap-2 font-semibold text-ink md:hidden">
            <CaptureLink current={location.pathname === '/inbox'} />
            <span className={cx(onNotes ? 'hidden' : 'hidden sm:inline')}>Ledger</span>
          </span>
          {/* ノートを開いているときは、ここにタイトルが入る */}
          <div ref={onSlot} className="flex min-w-0 flex-1 items-center gap-2 empty:hidden" />
        </div>
        <div className="flex shrink-0 items-center justify-end gap-1">
          <button
            type="button"
            aria-label="検索"
            title="検索"
            onClick={() => {
              setPaletteOpen(true);
            }}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink md:hidden"
          >
            <MagnifyingGlass aria-hidden="true" className="size-5" />
          </button>
          <Link
            to="/settings"
            aria-label="設定"
            title="設定"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink md:hidden"
          >
            <Gear aria-hidden="true" className="size-5" />
          </Link>
        </div>
      </div>
    </header>
  );
}

/**
 * 左のサイドバー（アイコンの列＋一覧）＋上のバー＋メイン領域。スマホの幅ではサイドバーをメニュー（ドロワー）に収める
 */
export function AppLayout() {
  const location = useLocation();
  // 左のアイコンで種類を切り替えたとき、前回のページを開けるように覚えておく
  useRememberPage(areaOf(location.pathname), location.pathname);
  useDiscardEmptyNotes(location.pathname);
  // タスクの詳細（全画面）を開いている間は、通知を詳細の中に出す
  const taskOpen = useTaskPanel().openTaskId !== null;
  useQuickAddShortcut();
  useCaptureShortcut();
  usePaletteShortcut();
  const eventDialogOpen = useEventDialog().target !== null;
  const shortcutsOpen = useShortcutsOpen();
  useShortcutsShortcut();
  useApplyTheme();
  // 開いている間、予定・タスクの期限を端末の通知で知らせる（設定の「通知」でオンにしたときだけ）
  useReminderNotifications();
  // 幅が足りないときはクイックカレンダーを描かない（隠すだけだと、見えないまま計算し続ける）
  const wide = useMediaQuery(QUICK_CALENDAR_QUERY);
  const openNoteId = /^\/notes\/(?!folders\/)([^/]+)$/.exec(location.pathname)?.[1];
  const editingNote = openNoteId !== undefined;
  // 設定・Inbox の画面では、右のクイックカレンダーを出さない
  const onInbox = location.pathname === '/inbox';
  const quickCalendar =
    wide && !editingNote && !location.pathname.startsWith('/settings') && !onInbox;
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  return (
    // 画面全体はスクロールさせず、中身の領域だけをスクロールする（タスクの画面は、さらに一覧の中だけ）
    <div className="flex h-dvh overflow-hidden">
      <a
        href="#main"
        onClick={(event) => {
          // HashRouter の URL を書き換えずに、メイン領域へフォーカスを移す
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only z-50 rounded-md bg-ai px-3 py-2 text-sm text-on-ai focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        メインコンテンツへ移動
      </a>

      <aside className="hidden h-full shrink-0 border-r border-line bg-paper-sunken md:block">
        <Sidebar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {openNoteId !== undefined && <NoteTabs noteId={openNoteId} />}
        <AppHeader onSlot={setSlot} />
        {/* Inbox は、白い入力欄とカードが浮かんで見えるよう、画面全体を少し暗いグレーにする */}
        <main
          id="main"
          tabIndex={-1}
          className={cx(
            'min-h-0 flex-1 overflow-y-auto focus:outline-none',
            onInbox && 'bg-paper-deep',
          )}
        >
          <HeaderSlotProvider slot={slot}>
            {/* 画面を移動したらエラー表示をリセットする */}
            <AppErrorBoundary
              key={location.pathname}
              fallback={(reset) => (
                <ErrorState
                  title="この画面を表示できませんでした"
                  description="一時的な問題の可能性があります。もう一度お試しください。"
                  action={<Button onClick={reset}>もう一度表示する</Button>}
                />
              )}
            >
              <Outlet />
            </AppErrorBoundary>
          </HeaderSlotProvider>
        </main>
      </div>

      {/* 右のクイックカレンダー。一覧の幅を確保するため、横幅 1440px 以上のときだけ出す。
          ノートを編集しているとき（右にノートの設定を出す）と設定の画面では出さない */}
      {quickCalendar && (
        <div className="h-full w-80 shrink-0 overflow-y-auto border-l border-line bg-paper px-5 py-6">
          <QuickCalendar />
        </div>
      )}

      {/* 閉じたら外す。閉じたときのフォーカスの戻し先は、小窓が外れるときに Radix が戻す */}
      {taskOpen && (
        <Suspense fallback={null}>
          <TaskDetailPanel />
        </Suspense>
      )}
      <QuickAddDialog />
      <CommandPalette />
      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsDialog />
        </Suspense>
      )}
      <TaskRenameDialog />
      {/* 一緒に作った予定を消すときの「この予定だけ／すべて」（右クリックからも開くので常に置く） */}
      <EventDeleteDialog />
      {eventDialogOpen && (
        <Suspense fallback={null}>
          <EventDialog />
        </Suspense>
      )}
      <Toaster hidden={taskOpen} />
      <WelcomeRedirect />
    </div>
  );
}
