import type { ID, Timestamp } from './types';

/**
 * 控えを取ったきっかけ。daily は 1 日 1 回、before… は大きく入れ替わる操作の直前、
 * sync… は初めての同期で「残さなかった方」（この端末・クラウド）
 */
export type SnapshotReason =
  | 'daily'
  | 'beforeImport'
  | 'beforeRestore'
  | 'beforeDelete'
  | 'beforeColors'
  | 'syncDevice'
  | 'syncCloud';

/** 自動の控え 1 つ分の見出し（中身は別に持つ） */
export interface SnapshotInfo {
  id: ID;
  takenAt: Timestamp;
  reason: SnapshotReason;
  /** ゴミ箱に入っていないものの数 */
  counts: { tasks: number; notes: number; events: number };
}

/** 毎日の控えを残す数（7 日分） */
export const DAILY_SNAPSHOTS = 7;
/** 操作の前の控えを残す数 */
export const OPERATION_SNAPSHOTS = 5;
/** 初めての同期で残さなかった方を残す数。ほかに写しがないので、ふだんの操作の控えに押し出させない */
const SYNC_SNAPSHOTS = 2;
/** データが急に減ったとき、減る前の控えを余分に残しておく日数 */
const RICH_SNAPSHOT_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

function sizeOf({ counts }: SnapshotInfo): number {
  return counts.tasks + counts.notes + counts.events;
}

/**
 * 古くなって消してよい控え。毎日・操作の前・同期の 3 つを別々に数え、それぞれ新しい順に決まった数だけ残す。
 * ただし、残る控えがどれも前の半分に満たないとき（不具合などで急に減ったとき）は、
 * 減る前のいちばん新しい控えを 30 日残す。減ったあとの控えで、良い控えを押し出さないため
 */
export function snapshotsToDrop(infos: readonly SnapshotInfo[], now: Date): ID[] {
  const sorted = [...infos].sort((a, b) => b.takenAt.localeCompare(a.takenAt));
  const daily = sorted.filter(({ reason }) => reason === 'daily');
  const sync = sorted.filter(({ reason }) => reason === 'syncDevice' || reason === 'syncCloud');
  const operations = sorted.filter((info) => !daily.includes(info) && !sync.includes(info));
  const kept = new Set([
    ...daily.slice(0, DAILY_SNAPSHOTS),
    ...operations.slice(0, OPERATION_SNAPSHOTS),
    ...sync.slice(0, SYNC_SNAPSHOTS),
  ]);
  const largest = Math.max(0, ...[...kept].map(sizeOf));
  const since = new Date(now.getTime() - RICH_SNAPSHOT_DAYS * DAY_MS).toISOString();
  const rest = sorted.filter((info) => !kept.has(info));
  const rich = rest.find((info) => sizeOf(info) > largest * 2 && info.takenAt >= since);
  return rest.filter((info) => info !== rich).map((info) => info.id);
}
