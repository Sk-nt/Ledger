import { describe, expect, it } from 'vitest';
import {
  DAILY_SNAPSHOTS,
  OPERATION_SNAPSHOTS,
  snapshotsToDrop,
  type SnapshotInfo,
  type SnapshotReason,
} from './snapshots';

const NOW = new Date('2026-12-25T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function taken(daysAgo: number, tasks = 100, reason: SnapshotReason = 'daily'): SnapshotInfo {
  return {
    id: `${reason}-${String(daysAgo)}`,
    takenAt: new Date(NOW.getTime() - daysAgo * DAY).toISOString(),
    reason,
    counts: { tasks, notes: 0, events: 0 },
  };
}

const days = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

describe('snapshotsToDrop', () => {
  it('毎日の控えは、しばらく開かなかったあとでも 7 つ残す', () => {
    const daily = days(20, DAILY_SNAPSHOTS + 2).map((ago) => taken(ago));
    expect(snapshotsToDrop(daily, NOW)).toEqual(['daily-27', 'daily-28']);
  });

  it('操作の前の控えは別に数え、毎日の控えを押し出さない', () => {
    const daily = days(0, DAILY_SNAPSHOTS).map((ago) => taken(ago));
    const before = days(0, OPERATION_SNAPSHOTS + 1).map((ago) => taken(ago, 100, 'beforeDelete'));
    expect(snapshotsToDrop([...daily, ...before], NOW)).toEqual([
      `beforeDelete-${String(OPERATION_SNAPSHOTS)}`,
    ]);
  });

  it('初めての同期で残さなかった方は、操作の前の控えに押し出されない', () => {
    const before = days(0, OPERATION_SNAPSHOTS).map((ago) => taken(ago, 100, 'beforeRestore'));
    expect(snapshotsToDrop([...before, taken(20, 100, 'syncDevice')], NOW)).toEqual([]);
  });

  it('急に減ったときは、減る前のいちばん新しい控えを残す', () => {
    const small = days(0, DAILY_SNAPSHOTS).map((ago) => taken(ago, 10));
    const good = [taken(7, 100), taken(8, 100)];
    expect(snapshotsToDrop([...small, ...good], NOW)).toEqual(['daily-8']);
  });

  it('30 日たったら、減る前の控えも消す', () => {
    const small = days(0, DAILY_SNAPSHOTS).map((ago) => taken(ago, 10));
    expect(snapshotsToDrop([...small, taken(31, 100)], NOW)).toEqual(['daily-31']);
  });
});
