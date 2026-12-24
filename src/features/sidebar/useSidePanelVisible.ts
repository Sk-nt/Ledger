import { useLocation } from 'react-router';
import { useSidePanelOpen } from '../../state/sidePanel';
import { areaOf } from './area';

/**
 * パソコンの幅で、左の一覧（サイドパネル）が出ているか。設定では常に出し、Inbox では閉じておく。
 * パネルとページの両方がこれを見て、同時に動く
 */
export function useSidePanelVisible(): boolean {
  const area = areaOf(useLocation().pathname);
  const open = useSidePanelOpen();
  return area === 'settings' || (open && area !== 'capture');
}
