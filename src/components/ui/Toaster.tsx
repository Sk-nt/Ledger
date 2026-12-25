import { XIcon as X } from '../icons';
import { useEffect, useState } from 'react';
import { cx } from '../../lib/cx';
import { dismissToast, runToastAction, useToasts, type Toast } from '../../state/toastStore';

function ToastItem({ toast }: { toast: Toast }) {
  // マウスを乗せている間・フォーカスがある間は消えない（読み終わる前に消えないように）
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      dismissToast(toast.id);
    }, toast.durationMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [paused, toast.id, toast.durationMs]);

  return (
    <li
      className={cx(
        'pointer-events-auto flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm shadow-lg ring-1',
        toast.tone === 'error'
          ? 'bg-red-50 text-red-900 ring-red-200'
          : 'bg-ink text-paper ring-black/10',
      )}
      onMouseEnter={() => {
        setPaused(true);
      }}
      onMouseLeave={() => {
        setPaused(false);
      }}
      onFocus={() => {
        setPaused(true);
      }}
      onBlur={() => {
        setPaused(false);
      }}
    >
      <p className="flex-1 leading-relaxed">{toast.message}</p>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            runToastAction(toast);
          }}
          className={cx(
            'shrink-0 rounded px-2 py-1 font-medium underline-offset-2 hover:underline',
            toast.tone === 'error' ? 'text-red-900' : 'text-ai-soft',
          )}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="通知を閉じる"
        onClick={() => {
          dismissToast(toast.id);
        }}
        className="shrink-0 rounded p-1 opacity-70 hover:opacity-100"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

/**
 * 画面下に出る短い通知。新しい通知は読み上げられる。
 * hidden のときは出さない（全画面のタスクの詳細を開いている間は、詳細の中の Toaster が代わりに出す。
 * 外に出すと、通知を押したことが詳細の外の操作とみなされ、詳細が閉じてしまうため）
 */
export function Toaster({ hidden = false }: { hidden?: boolean }) {
  const toasts = useToasts();
  if (hidden) return null;
  return (
    <section
      aria-label="通知"
      data-toaster
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center p-4 sm:justify-end"
    >
      <ol aria-live="polite" className="flex w-full max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} />
        ))}
      </ol>
    </section>
  );
}
