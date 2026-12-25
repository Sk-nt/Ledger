import { Link } from 'react-router';
import { isWaiting } from '../../domain/capture';
import { cx } from '../../lib/cx';
import { useToday } from '../../state/clock';
import { useUndecidedTasks } from '../../state/liveData';
import { LogoMark } from '../sidebar/LogoMark';

/**
 * Drop の画面の入口（Ledger のロゴ。2026-12-23 の依頼）。
 * Inbox にまだ決めていないもの（あとで聞くものは除く）があるときは、ロゴの右上に灰色の点だけを付ける。
 * 作業中に気にならないよう、数字・目立つ色・動きは使わない（件数はマウスを乗せると分かる）
 */
export function CaptureLink({
  current,
  onNavigate,
}: {
  current: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  const undecided = useUndecidedTasks();
  const today = useToday();
  const count =
    undecided.status === 'ready'
      ? undecided.data.filter((task) => !isWaiting(task, today)).length
      : 0;
  return (
    <Link
      to="/inbox"
      aria-label={count > 0 ? 'Drop（Inbox に、まだ決めていないものがあります）' : 'Drop'}
      title={count > 0 ? `Drop（W）：Inbox に ${String(count)} 件` : 'Drop（W）'}
      aria-current={current ? 'page' : undefined}
      onClick={onNavigate}
      className={cx(
        'relative inline-flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-paper',
        current && 'bg-paper ring-1 ring-line',
      )}
    >
      <LogoMark />
      {count > 0 && (
        <span
          aria-hidden="true"
          data-testid="capture-dot"
          className="absolute top-0.5 right-0.5 size-2.5 rounded-full bg-ink-muted ring-2 ring-paper-sunken"
        />
      )}
    </Link>
  );
}
