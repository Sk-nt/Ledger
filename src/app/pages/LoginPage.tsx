import { useStore } from 'zustand';
import { Link, Navigate, useNavigate } from 'react-router';
import { InitialChoicePanel } from '../../features/settings/InitialChoicePanel';
import { LogoMark } from '../../features/sidebar/LogoMark';
import { signInToSync, skipSyncWelcome, syncStore } from '../../sync/session';
import { useApplyTheme } from '../../state/themeStore';

const PILL_CLASS =
  'inline-flex min-h-11 w-full items-center justify-center rounded-full px-5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50';

/**
 * ログインの画面（#/login）。タスク・ノートの画面とは別のページで、サイドバーなどの枠を出さない。
 * ログインしたことも「ログインせずに使う」を選んだこともない端末で開くと、ここへ移る（2026-12-17 の依頼）。
 * ログインしてつながるか、「ログインせずに使う」を選ぶと、Drop の画面へ移る
 */
export function LoginPage() {
  useApplyTheme();
  const navigate = useNavigate();
  const { status, user, problem, asking, welcome } = useStore(syncStore);
  const connecting = status === 'connecting';

  // つながったら（どちらのデータを残すかを聞いている間はここで聞く）、Drop の画面へ
  if (user !== null && !asking && !welcome) return <Navigate to="/inbox" replace />;

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="flex items-center gap-2 px-6 py-5">
        <LogoMark className="size-6" />
        <span className="text-sm font-semibold">Ledger</span>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 pb-24">
        <LogoMark className="size-16" />
        <h1 className="mt-8 text-center text-3xl leading-tight font-medium tracking-tight sm:text-5xl">
          Ledger へようこそ
        </h1>

        <div className="mt-12 w-full max-w-sm space-y-3">
          {status === 'unavailable' ? (
            <>
              <p className="text-center text-sm text-ink-muted">
                このビルドでは同期を使えません。この端末だけに保存して使います。
              </p>
              <Link
                to="/inbox"
                className={`${PILL_CLASS} bg-ai-fill text-on-ai-fill hover:bg-ai-fill-hover`}
              >
                はじめる
              </Link>
            </>
          ) : asking ? (
            <InitialChoicePanel />
          ) : (
            <>
              <button
                type="button"
                disabled={status === 'loading' || connecting}
                onClick={() => {
                  void signInToSync();
                }}
                className={`${PILL_CLASS} bg-ai-fill text-on-ai-fill hover:bg-ai-fill-hover`}
              >
                {connecting ? 'クラウドとつないでいます…' : 'Google でログイン'}
              </button>
              {/* ログインのボタンの下に、ログインする・しないの違いを書く（2026-12-17 の依頼） */}
              <p className="px-1 pb-2 text-center text-xs leading-relaxed text-ink-muted">
                Google
                アカウントでログインすると、ほかの端末と同じタスク・ノート・予定を使えます。ログインせずに使うと、この端末だけに保存します（あとから設定の「アカウント」でログインできます）。
              </p>
              <button
                type="button"
                disabled={connecting}
                onClick={() => {
                  skipSyncWelcome();
                  void navigate('/inbox', { replace: true });
                }}
                className={`${PILL_CLASS} border border-line bg-paper-raised text-ink hover:bg-paper-sunken`}
              >
                ログインせずに使う
              </button>
            </>
          )}
          {problem !== null && (
            <p role="alert" className="text-center text-sm text-red-800">
              {problem}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
