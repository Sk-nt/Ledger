import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import { XIcon as X } from '../components/icons';
import { Button } from '../components/ui/Button';
import { Sidebar } from '../features/sidebar/Sidebar';

/** いまの画面（HashRouter なので # のあと） */
function currentPath(): string {
  return window.location.hash.slice(1).split('?')[0] ?? '';
}

/**
 * スマホの幅のメニュー。閉じている間も描いて隠しておき、押した瞬間に動き始める（2026-12-24 の依頼）。
 * ページも同じ動きで右へ押し出す（AppLayout の menu-page）。外を押す・Esc・× で閉じる
 */
export function MenuDrawer({
  open,
  onClose,
  toggleRef,
}: {
  open: boolean;
  onClose: () => void;
  /** 閉じたときにフォーカスを戻す「メニューを開く」のボタン */
  toggleRef: RefObject<HTMLButtonElement | null>;
}) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // メニューを開いたときの画面（開いていなければ null）
  const openedFromRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      openedFromRef.current = currentPath();
      closeRef.current?.focus({ preventScroll: true });
      return;
    }
    const openedFrom = openedFromRef.current;
    openedFromRef.current = null;
    // 画面が移って閉じたときは戻さない（開いた画面の入力欄からフォーカスを奪わないように）
    if (openedFrom === null || openedFrom !== currentPath()) return;
    const active = document.activeElement;
    // 閉じると同時に開いた小窓などへ、もうフォーカスが移っていたら触らない
    if (active !== null && active !== document.body && !drawerRef.current?.contains(active)) return;
    toggleRef.current?.focus({ preventScroll: true });
  }, [open, toggleRef]);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    // メニューの中で開いた小窓が Esc を使ったときは閉じない
    if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) onClose();
  });
  useEffect(() => {
    if (!open) return;
    const listener = (event: KeyboardEvent) => {
      handleKeyDown(event);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, [open]);

  return (
    <>
      <div
        aria-hidden="true"
        data-open={open || undefined}
        onClick={onClose}
        className="menu-scrim fixed inset-0 z-40 bg-scrim"
      />
      <div
        ref={drawerRef}
        // 閉じている間は小窓として数えない（ほかの所で「小窓が開いているか」を見ているため）
        role={open ? 'dialog' : undefined}
        aria-label={open ? 'メニュー' : undefined}
        aria-hidden={!open}
        inert={!open}
        data-open={open || undefined}
        data-side-panel=""
        data-drawer=""
        className="menu-drawer fixed inset-y-0 left-0 z-50 w-80 max-w-[90vw] bg-paper-sunken shadow-xl"
      >
        <Button
          ref={closeRef}
          variant="ghost"
          aria-label="メニューを閉じる"
          className="absolute top-4 right-3 z-10 px-2"
          onClick={onClose}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
        <Sidebar drawer onNavigate={onClose} />
      </div>
    </>
  );
}
