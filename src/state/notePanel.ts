import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

/** 右のパネルの中の、折りたためる項目。はじめは閉じておく（2026-12-25 の依頼） */
export type NotePanelFold = 'folder' | 'tasks';

/**
 * 広い画面で、ノートの右のパネル（ノートの設定）を出しているか。はじめは出す。
 * ノートを移るたびに画面は作り直されるので、画面の外で覚える（タブで切り替えても閉じたままにする。
 * アプリを開き直すと、また出す）
 */
const notePanelStore = createStore<{ open: boolean; unfolded: readonly NotePanelFold[] }>()(() => ({
  open: true,
  unfolded: [],
}));

export function setNotePanelOpen(open: boolean): void {
  notePanelStore.setState({ open });
}

export function useNotePanelOpen(): boolean {
  return useStore(notePanelStore, (state) => state.open);
}

export function toggleNotePanelFold(name: NotePanelFold): void {
  notePanelStore.setState(({ unfolded }) => ({
    unfolded: unfolded.includes(name)
      ? unfolded.filter((item) => item !== name)
      : [...unfolded, name],
  }));
}

/** その項目を開いているか */
export function useNotePanelFold(name: NotePanelFold): boolean {
  return useStore(notePanelStore, (state) => state.unfolded.includes(name));
}
