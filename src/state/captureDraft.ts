import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

/** Inbox の入力欄の、まだカードにしていない中身 */
export interface CaptureDraft {
  title: string;
  memo: string;
}

export const EMPTY_DRAFT: CaptureDraft = { title: '', memo: '' };

interface CaptureDraftState {
  draft: CaptureDraft;
  setDraft: (draft: CaptureDraft) => void;
}

/** ほかの画面へ移っても、書きかけを残しておく（アプリを閉じるまで） */
export const captureDraftStore = createStore<CaptureDraftState>()((set) => ({
  draft: EMPTY_DRAFT,
  setDraft: (draft) => {
    set({ draft });
  },
}));

export function useCaptureDraft(): CaptureDraft {
  return useStore(captureDraftStore, (state) => state.draft);
}
