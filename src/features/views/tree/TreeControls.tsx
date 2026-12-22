import type { SubtaskProgress } from '../../../domain/taskTree';
import { cx } from '../../../lib/cx';

/** 「2/5」のようなサブタスクの進み具合 */
export function ProgressBadge({ progress }: { progress: SubtaskProgress | null }) {
  if (progress === null) return null;
  const complete = progress.done === progress.total;
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-xs tabular-nums',
        complete ? 'bg-emerald-100 text-emerald-800' : 'bg-paper-sunken text-ink-muted',
      )}
    >
      <span className="sr-only">サブタスク </span>
      {`${String(progress.done)}/${String(progress.total)}`}
      <span className="sr-only"> 完了</span>
    </span>
  );
}
