/** 同期するテーブル（IndexedDB と Firestore で同じ名前を使う）。表示の好みは端末ごとなので同期しない */
export const SYNC_TABLES = [
  'tasks',
  'statuses',
  'tags',
  'projects',
  'notes',
  'noteFolders',
  'events',
  'calendarSettings',
  'calendarLists',
  'noteFiles',
  'noteTemplates',
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

export function isSyncTable(name: string): name is SyncTable {
  return (SYNC_TABLES as readonly string[]).includes(name);
}

/** 同期する記録（どのテーブルも主キーは id） */
export interface SyncRecord {
  id: string;
  updatedAt?: string;
}

/** テーブルごとの記録の一覧 */
export type SyncSnapshot = Record<SyncTable, SyncRecord[]>;
