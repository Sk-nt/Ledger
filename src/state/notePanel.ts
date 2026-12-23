import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

/**
 * 広い画面で、ノートの右のパネル（ノートの設定）を出しているか。はじめは出す。
 * ノートを移るたびに画面は作り直されるので、画面の外で覚える（タブで切り替えても閉じたままにする。
 * アプリを開き直すと、また出す）
 */
const notePanelStore = createStore<{ open: boolean }>()(() => ({ open: true }));

export function setNotePanelOpen(open: boolean): void {
  notePanelStore.setState({ open });
}

export function useNotePanelOpen(): boolean {
  return useStore(notePanelStore, (state) => state.open);
}
