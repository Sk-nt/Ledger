import { openByClick } from '../../lib/clickOpen';
import type { TaskOpenMode } from '../../state/taskPanel';

/**
 * タスクを押したときの開き方（2026-12-21 の依頼。ボード・カレンダー・タイムラインで共通）：
 * 1 回押すと見るだけの表示、ダブルクリックで編集（lib/clickOpen.ts）
 */
export function openTaskOnClick(
  event: { detail: number },
  id: string,
  open: (id: string, mode?: TaskOpenMode) => void,
): void {
  openByClick(
    event.detail,
    () => {
      open(id);
    },
    () => {
      open(id, 'edit');
    },
  );
}
