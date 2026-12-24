import { openByClick, type ClickPoint } from '../../lib/clickOpen';
import { openEvent } from '../../state/eventDialog';

/** 予定を押したとき：1 回で見るだけの表示、ダブルクリックで編集（2026-12-21 の依頼） */
export function openEventOnClick(event: ClickPoint, id: string): void {
  openByClick(
    event,
    () => {
      openEvent(id);
    },
    () => {
      openEvent(id, 'edit');
    },
  );
}
