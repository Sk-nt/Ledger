import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

/** コマンドパレットの開閉（ショートカット・検索窓のどちらからでも開けるように共有する） */
const paletteStore = createStore<{ open: boolean }>()(() => ({ open: false }));

export function usePaletteOpen(): boolean {
  return useStore(paletteStore, (state) => state.open);
}

export function setPaletteOpen(open: boolean): void {
  paletteStore.setState({ open });
}

export function togglePalette(): void {
  paletteStore.setState((state) => ({ open: !state.open }));
}
