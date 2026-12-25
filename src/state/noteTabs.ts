import { useStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import type { ID } from '../domain/types';

/** 開いているノートのタブ 1 枚。ページ（サブページ）は親のノートのタブにまとめる */
export interface NoteTab {
  /** 親のノート */
  rootId: ID;
  /** そのタブで最後に見ていたノートかページ */
  noteId: ID;
}

/** これより多く開いたら、古いタブから閉じる（消したノートのタブがたまり続けないようにもなる） */
const MAX_TABS = 30;

interface NoteTabsState {
  tabs: NoteTab[];
  open: (rootId: ID, noteId: ID) => void;
  /** メインページを入れ替えたノートのタブを、同じ場所のまま新しいメインページのものにする */
  moveRoot: (from: ID, to: ID) => void;
  close: (rootId: ID) => void;
}

function isTab(value: unknown): value is NoteTab {
  return (
    typeof value === 'object' &&
    value !== null &&
    'rootId' in value &&
    typeof value.rootId === 'string' &&
    'noteId' in value &&
    typeof value.noteId === 'string'
  );
}

/** ノートの上に並べるタブ（2026-12-23 の依頼）。この端末での見た目なので localStorage に保存する */
export const noteTabsStore = createStore<NoteTabsState>()(
  persist(
    (set) => ({
      tabs: [],
      open: (rootId, noteId) => {
        set(({ tabs }) =>
          tabs.some((tab) => tab.rootId === rootId)
            ? { tabs: tabs.map((tab) => (tab.rootId === rootId ? { rootId, noteId } : tab)) }
            : { tabs: [...tabs, { rootId, noteId }].slice(-MAX_TABS) },
        );
      },
      moveRoot: (from, to) => {
        set(({ tabs }) => {
          const kept = tabs.filter((tab) => tab.rootId !== to);
          return { tabs: kept.map((tab) => (tab.rootId === from ? { ...tab, rootId: to } : tab)) };
        });
      },
      close: (rootId) => {
        set(({ tabs }) => ({ tabs: tabs.filter((tab) => tab.rootId !== rootId) }));
      },
    }),
    {
      name: 'ledger:note-tabs',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ tabs: state.tabs }),
      // 壊れた値は読まない
      merge: (persisted, current) => ({
        ...current,
        tabs:
          typeof persisted === 'object' &&
          persisted !== null &&
          'tabs' in persisted &&
          Array.isArray(persisted.tabs)
            ? persisted.tabs.filter(isTab)
            : [],
      }),
    },
  ),
);

export function useNoteTabs(): NoteTab[] {
  return useStore(noteTabsStore, (state) => state.tabs);
}
