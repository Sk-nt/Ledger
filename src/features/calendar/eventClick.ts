import { openByClick } from '../../lib/clickOpen';
import { openEvent } from '../../state/eventDialog';

/** 予定を押したとき：1 回で見るだけの表示、ダブルクリックで編集（2026-12-21 の依頼） */
export function openEventOnClick(event: { detail: number }, id: string): void {
  openByClick(
    event.detail,
    () => {
      openEvent(id);
    },
    () => {
      openEvent(id, 'edit');
    },
  );
}
