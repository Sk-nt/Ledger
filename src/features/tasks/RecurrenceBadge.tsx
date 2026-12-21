import { RepeatIcon as Repeat } from '../../components/icons';
import { describeDateRule } from '../../domain/dateRule';
import { describeRecurrence } from '../../domain/recurrence';
import type { DateRule, Recurrence } from '../../domain/types';

/** 繰り返しタスクの印（🔁）。読み上げでは「繰り返し：毎週 月」。日付のルール（式など）も同じ印 */
export function RecurrenceBadge({
  recurrence,
  dateRule = null,
}: {
  recurrence: Recurrence | null;
  dateRule?: DateRule | null;
}) {
  const label =
    dateRule !== null
      ? describeDateRule(dateRule)
      : recurrence !== null
        ? describeRecurrence(recurrence)
        : null;
  if (label === null) return null;
  return (
    <span title={`繰り返し：${label}`} className="inline-flex shrink-0 items-center text-ink-muted">
      <Repeat aria-hidden="true" className="size-4" />
      <span className="sr-only">繰り返し：{label}</span>
    </span>
  );
}
