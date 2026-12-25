import { createStore } from 'zustand/vanilla';
import type { CalendarEventRepository } from '../../data/repositories';
import { eventTitle } from '../../domain/events';
import type { CalendarEvent } from '../../domain/types';
import { showUndoToast } from '../../state/toastStore';

interface PendingDelete {
  event: CalendarEvent;
  /** 同じ組（一緒に作った予定）の全部。event も含む */
  group: CalendarEvent[];
  onRemoved?: () => void;
}

/** 組の予定を消すとき、「この予定だけ」か「全部」かを選ぶ小窓の状態 */
export const eventDeleteStore = createStore<{ pending: PendingDelete | null }>()(() => ({
  pending: null,
}));

/** 予定をゴミ箱に入れて、「元に戻す」の通知を出す */
export async function removeEvents(
  repository: CalendarEventRepository,
  targets: readonly CalendarEvent[],
): Promise<void> {
  const ids = targets.map((event) => event.id);
  await repository.softDelete(ids);
  const [first] = targets;
  if (first === undefined) return;
  showUndoToast(
    targets.length === 1
      ? `予定「${eventTitle(first)}」を削除しました`
      : `予定「${eventTitle(first)}」など ${String(targets.length)} 件を削除しました`,
    () => repository.restore(ids),
  );
}

/**
 * 予定を消す（2026-12-18）。一緒に作った予定（groupId が同じ）がほかにもあれば、消す前に
 * 「この予定だけ」か「全部」かを選ぶ小窓を出す。なければそのまま消す
 */
export function requestRemoveEvent(
  repository: CalendarEventRepository,
  event: CalendarEvent,
  allEvents: readonly CalendarEvent[],
  onRemoved?: () => void,
): Promise<void> {
  const groupId = event.groupId ?? null;
  const group = groupId === null ? [event] : allEvents.filter((other) => other.groupId === groupId);
  if (group.length > 1) {
    eventDeleteStore.setState({ pending: { event, group, onRemoved } });
    return Promise.resolve();
  }
  return removeEvents(repository, [event]).then(() => {
    onRemoved?.();
  });
}
