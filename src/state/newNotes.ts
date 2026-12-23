import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import type { ID } from '../domain/types';

/** この画面で作ったノート（ほかのウィンドウで書いている途中のものと区別する） */
const createdHere = new Set<ID>();

/**
 * 作ったばかりで、まだ一度も離れていないノート。何も書かずに離れたら消す（2026-12-23 の依頼）。
 * 開いたままアプリを閉じても、次に使うときに片づけられるよう localStorage に保存する
 */
export const newNotesStore = createStore<{ ids: ID[] }>()(
  persist((): { ids: ID[] } => ({ ids: [] }), {
    name: 'ledger:new-notes',
    version: 1,
    storage: createJSONStorage(() => localStorage),
    // 壊れた値は読まない
    merge: (persisted, current) => ({
      ...current,
      ids:
        typeof persisted === 'object' &&
        persisted !== null &&
        'ids' in persisted &&
        Array.isArray(persisted.ids)
          ? persisted.ids.filter((id): id is ID => typeof id === 'string')
          : [],
    }),
  }),
);

export function markNewNote(id: ID): void {
  createdHere.add(id);
  newNotesStore.setState(({ ids }) => ({ ids: [...ids, id] }));
}

export function forgetNewNote(id: ID): void {
  createdHere.delete(id);
  newNotesStore.setState(({ ids }) => ({ ids: ids.filter((other) => other !== id) }));
}

export function isCreatedHere(id: ID): boolean {
  return createdHere.has(id);
}
