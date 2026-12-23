import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

interface CaptureDraftState {
  /** 書き出しの欄の、まだ Enter を押していない 1 行 */
  draft: string;
  setDraft: (draft: string) => void;
}

/** ほかの画面へ移っても、書きかけの 1 行を残しておく（アプリを閉じるまで） */
export const captureDraftStore = createStore<CaptureDraftState>()((set) => ({
  draft: '',
  setDraft: (draft) => {
    set({ draft });
  },
}));

export function useCaptureDraft(): string {
  return useStore(captureDraftStore, (state) => state.draft);
}
