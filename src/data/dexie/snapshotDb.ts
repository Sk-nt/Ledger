import Dexie, { type EntityTable } from 'dexie';
import type { SnapshotInfo } from '../../domain/snapshots';
import type { ID, NoteFile } from '../../domain/types';
import type { BackupData } from '../repositories';

/** 控えの見出し。写真・PDF は ID だけを持つ */
export interface StoredSnapshotInfo extends SnapshotInfo {
  noteFileIds: ID[];
  localNoteFileIds: ID[];
}

export interface SnapshotBody {
  id: ID;
  /** 取ったときのデータ構造のバージョン。戻すときに今の形へ変換する */
  schemaVersion: number;
  /** 写真・PDF は空にしておく（本体は files に 1 つずつ） */
  data: BackupData;
}

export type SnapshotDB = Dexie & {
  infos: EntityTable<StoredSnapshotInfo, 'id'>;
  bodies: EntityTable<SnapshotBody, 'id'>;
  files: EntityTable<NoteFile, 'id'>;
};

/**
 * 自動の控えの置き場所（2026-12-25）。ふだんのデータとは別のデータベースにして、
 * 同期にも、ふだんの読み書きにも触れさせない。開くのは、最初に使うとき
 */
export function openSnapshotDB(name: string): SnapshotDB {
  const db = new Dexie(name) as SnapshotDB;
  db.version(1).stores({ infos: 'id', bodies: 'id', files: 'id' });
  return db;
}
