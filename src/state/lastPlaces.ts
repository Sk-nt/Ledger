import { useEffect } from 'react';
import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import { areaOf } from '../features/sidebar/area';
import type { CalendarMode } from '../domain/calendar';

/** カレンダーの表示：日・週・月と、予定のリストの「スケジュール」 */
export type CalendarView = CalendarMode | 'schedule';

/** 前回開いていたページを覚える種類（設定は覚えない） */
export type PlaceArea = 'tasks' | 'notes' | 'calendar';

interface LastPlacesState {
  /** 種類ごとの、最後に開いていたページのパス（例：/notes/abc） */
  pages: Partial<Record<PlaceArea, string>>;
  /** カレンダーの最後の表示（日・週・月・スケジュール） */
  calendarMode: CalendarView;
  setPage: (area: PlaceArea, path: string) => void;
  setCalendarMode: (mode: CalendarView) => void;
}

const MODES: readonly CalendarView[] = ['day', 'week', 'month', 'schedule'];

function isPath(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('/');
}

/**
 * 前回開いていたページとカレンダーの表示（2026-12-17 の依頼）。左のアイコンで種類を切り替えたとき、
 * リロードしたあとも、前回のページ・表示で開く。この端末での見た目なので localStorage に保存する
 */
export const lastPlacesStore = createStore<LastPlacesState>()(
  persist(
    (set) => ({
      pages: {},
      calendarMode: 'week',
      setPage: (area, path) => {
        set((state) =>
          state.pages[area] === path ? state : { pages: { ...state.pages, [area]: path } },
        );
      },
      setCalendarMode: (calendarMode) => {
        set({ calendarMode });
      },
    }),
    {
      name: 'ledger:last-places',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ pages: state.pages, calendarMode: state.calendarMode }),
      // 壊れた値は読まない
      merge: (persisted, current) => {
        if (typeof persisted !== 'object' || persisted === null) return current;
        const record = persisted as { pages?: unknown; calendarMode?: unknown };
        const pages: Partial<Record<PlaceArea, string>> = {};
        if (typeof record.pages === 'object' && record.pages !== null) {
          const raw = record.pages as Record<string, unknown>;
          for (const area of ['tasks', 'notes', 'calendar'] as const) {
            const path = raw[area];
            // 別の種類の画面を覚えてしまった値は捨てる（2026-12-23：Inbox の前のアドレスを
            // タスクのページとして覚え、「タスク」を押すと Inbox が開いていた）
            if (isPath(path) && areaOf(path) === area) pages[area] = path;
          }
        }
        const mode = MODES.find((m) => m === record.calendarMode) ?? current.calendarMode;
        return { ...current, pages, calendarMode: mode };
      },
    },
  ),
);

export function useLastPage(area: PlaceArea): string | undefined {
  return useStore(lastPlacesStore, (state) => state.pages[area]);
}

export function useCalendarMode(): CalendarView {
  return useStore(lastPlacesStore, (state) => state.calendarMode);
}

/** いまのページを、その種類の「前回のページ」として覚える（設定・Inbox の画面は覚えない） */
export function useRememberPage(area: PlaceArea | 'settings' | 'capture', pathname: string): void {
  useEffect(() => {
    if (area !== 'settings' && area !== 'capture')
      lastPlacesStore.getState().setPage(area, pathname);
  }, [area, pathname]);
}
