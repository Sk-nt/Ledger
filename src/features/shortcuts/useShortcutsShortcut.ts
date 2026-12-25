import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { isPlainShortcut, isUndoShortcut, keyTargetOf } from '../../lib/keyboard';
import { openShortcuts } from '../../state/shortcutsStore';
import { undoLatest } from '../../state/toastStore';

/**
 * ショートカットの一覧を開くキー：入力欄の外の ?、どこでも Ctrl（Mac は ⌘）＋/。
 * Ctrl＋, で設定を開く。ほかのダイアログが開いているときは使わない。
 * Ctrl＋Z は、出ている「元に戻す」の知らせを新しいものから押したのと同じ（2026-12-25）。
 * タスクの詳細の中にも知らせが出るので、これだけはダイアログが開いていても使える
 */
export function useShortcutsShortcut(): void {
  const navigate = useNavigate();
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if (isUndoShortcut(event, keyTargetOf(event))) {
        if (undoLatest()) event.preventDefault();
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      const mod = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (mod && event.key === '/') {
        event.preventDefault();
        openShortcuts();
        return;
      }
      if (mod && event.key === ',') {
        event.preventDefault();
        void navigate('/settings');
        return;
      }
      if (!isPlainShortcut(event, '?', keyTargetOf(event))) return;
      event.preventDefault();
      openShortcuts();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [navigate]);
}
