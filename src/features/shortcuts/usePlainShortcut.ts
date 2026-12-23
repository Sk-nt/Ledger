import { useEffect } from 'react';
import { isPlainShortcut } from '../../lib/keyboard';

/**
 * 入力欄の外で、修飾キーなしの 1 文字（Q・W など）を押したときに run を呼ぶ（ダイアログが開いているときは除く）。
 * run は描くたびに作り直さない関数を渡す
 */
export function usePlainShortcut(key: string, run: () => void): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const input = target instanceof HTMLInputElement ? target : null;
      const keyTarget = target && {
        tagName: target.tagName,
        isContentEditable: target.isContentEditable,
        type: input?.type,
      };
      if (!isPlainShortcut(event, key, keyTarget)) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      run();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [key, run]);
}
