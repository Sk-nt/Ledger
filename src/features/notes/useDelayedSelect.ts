import { useCallback, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

/** 1 回のクリックで選ぶまで、ダブルクリックを待つ時間 */
const SELECT_DELAY_MS = 300;

/**
 * カードを 1 回押したときの選択を、ダブルクリックでないと分かるまで少し待つ（2026-12-24 の依頼。
 * ダブルクリックで開くときに、選んだ見た目が一瞬出ないように）。
 * 待つ間にほかの所を押したりキーを押したりしたら、先に選んでからその操作に進む
 */
export function useDelayedSelect(): {
  schedule: (id: string, select: () => void) => void;
  cancel: () => void;
} {
  const pendingRef = useRef<{ id: string; timer: number; select: () => void } | null>(null);

  const cancel = useCallback(() => {
    if (pendingRef.current === null) return;
    window.clearTimeout(pendingRef.current.timer);
    pendingRef.current = null;
  }, []);

  const schedule = useCallback(
    (id: string, select: () => void) => {
      cancel();
      const timer = window.setTimeout(() => {
        pendingRef.current = null;
        select();
      }, SELECT_DELAY_MS);
      pendingRef.current = { id, timer, select };
    },
    [cancel],
  );

  useEffect(() => {
    const flush = () => {
      const pending = pendingRef.current;
      if (pending === null) return;
      cancel();
      flushSync(pending.select);
    };
    const onPointerDown = (event: PointerEvent) => {
      const card =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-note-id], [data-folder-id]')
          : null;
      const id = card?.dataset.noteId ?? card?.dataset.folderId;
      const plain = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey;
      // 同じカードの 2 回目の押し下げは、ダブルクリックかもしれないので待つ
      if (plain && id !== undefined && id === pendingRef.current?.id) return;
      flush();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', flush, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', flush, true);
      cancel();
    };
  }, [cancel]);

  return { schedule, cancel };
}
