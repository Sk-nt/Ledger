import { useStore } from 'zustand';
import { Button } from '../../components/ui/Button';
import { InitialChoicePanel } from './InitialChoicePanel';
import { signInToSync, signOutOfSync, syncStore, type SyncStatus } from '../../sync/session';

const STATUS_LABELS: Record<SyncStatus, string> = {
  unavailable: '',
  loading: '準備しています…',
  signedOut: 'ログインしていません（この端末だけに保存しています）',
  connecting: 'クラウドとつないでいます…',
  synced: '同期済み',
  sending: '変更を送っています…',
  offline: 'オフライン',
  error: '同期できていません',
};

/** ほかの端末と同じデータを使う（Firebase。Google アカウントでログイン） */
export function SyncSettings() {
  const { status, user, problem, asking } = useStore(syncStore);

  if (status === 'unavailable') {
    return (
      <p className="text-sm text-ink-muted">
        このビルドでは同期を使えません（Firebase の接続先が設定されていません）。
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-muted">
        Google
        アカウントでログインすると、タスク・プロジェクト・ステータス・タグ・ノートを、ほかの端末と同じものにそろえます。
        表示の好み（ダークモードなど）は端末ごとです。ログインしていない間は、この端末だけに保存します。
      </p>

      <p role="status" className="text-sm text-ink">
        {user ? `${user.email ?? 'ログイン中'}：` : ''}
        {STATUS_LABELS[status]}
      </p>
      {problem !== null && <p className="text-sm text-red-800">{problem}</p>}

      {asking && <InitialChoicePanel />}

      {user ? (
        <Button
          onClick={() => {
            void signOutOfSync();
          }}
        >
          ログアウト
        </Button>
      ) : (
        <Button
          variant="primary"
          disabled={status === 'loading'}
          onClick={() => {
            void signInToSync();
          }}
        >
          Google でログイン
        </Button>
      )}
    </div>
  );
}
