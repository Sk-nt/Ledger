import { Link } from 'react-router';
import { useStore } from 'zustand';
import { CloudSlashIcon as CloudSlash } from '../components/icons';
import { syncNoticeOf } from '../sync/notice';
import { syncStore } from '../sync/session';

/**
 * 同期が止まっているときだけ、画面のいちばん下に出す 1 行（2026-12-25 の依頼）。
 * 設定を開かなくても気づけるように。ふだんは高さも取らない
 */
export function SyncNotice() {
  const state = useStore(syncStore);
  if (state.status === 'unavailable') return null;
  const notice = syncNoticeOf(state);
  return (
    <div
      role="status"
      className="shrink-0 border-t border-line bg-paper-sunken px-4 py-2 text-sm text-ink empty:hidden sm:px-6"
    >
      {notice && (
        <p className="flex items-center gap-2">
          <CloudSlash aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0">{notice.text}</span>
          {notice.link !== null && (
            <Link
              to="/settings"
              className="inline-flex min-h-6 shrink-0 items-center underline underline-offset-2"
            >
              {notice.link}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
