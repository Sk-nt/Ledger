import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { DateOnly, ID, TimeOfDay } from '../domain/types';

/** 新しい予定の、はじめの日時 */
export interface EventDraft {
  allDay: boolean;
  startDate: DateOnly;
  startTime: TimeOfDay;
  endDate: DateOnly;
  endTime: TimeOfDay;
}

export type EventDialogTarget =
  | { kind: 'create'; draft: EventDraft }
  /** mode が 'edit' なら、はじめから編集の形で開く（ダブルクリック。2026-12-21） */
  | { kind: 'edit'; id: ID; mode?: 'view' | 'edit' };

interface EventDialogState {
  target: EventDialogTarget | null;
  /** 開くたびに変わる番号（同じ予定を続けて開いても、入力欄をはじめの値に戻すため） */
  serial: number;
  open: (target: EventDialogTarget) => void;
  close: () => void;
}

/** 予定を作る・変える小窓。カレンダーの画面とサイドパネルの「予定を作成」から開く */
export const eventDialogStore = createStore<EventDialogState>()((set) => ({
  target: null,
  serial: 0,
  open: (target) => {
    set((state) => ({ target, serial: state.serial + 1 }));
  },
  close: () => {
    set({ target: null });
  },
}));

export function openNewEvent(draft: EventDraft): void {
  eventDialogStore.getState().open({ kind: 'create', draft });
}

export function openEvent(id: ID, mode: 'view' | 'edit' = 'view'): void {
  eventDialogStore.getState().open({ kind: 'edit', id, mode });
}

export function useEventDialog(): { target: EventDialogTarget | null; serial: number } {
  const target = useStore(eventDialogStore, (state) => state.target);
  const serial = useStore(eventDialogStore, (state) => state.serial);
  return { target, serial };
}
