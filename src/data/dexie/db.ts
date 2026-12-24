import Dexie, { type EntityTable } from 'dexie';
import { createDefaultStatuses } from '../../domain/defaults';
import type {
  CalendarEvent,
  CalendarList,
  NoteFile,
  CalendarSettings,
  Note,
  NoteFolder,
  NoteTemplate,
  Project,
  StatusDef,
  Tag,
  Task,
} from '../../domain/types';
import { createId, type ID } from '../../lib/id';
import { applyMigrations } from './migrations';

export type KinariDB = Dexie & {
  tasks: EntityTable<Task, 'id'>;
  statuses: EntityTable<StatusDef, 'id'>;
  tags: EntityTable<Tag, 'id'>;
  projects: EntityTable<Project, 'id'>;
  notes: EntityTable<Note, 'id'>;
  noteFolders: EntityTable<NoteFolder, 'id'>;
  events: EntityTable<CalendarEvent, 'id'>;
  calendarSettings: EntityTable<CalendarSettings, 'id'>;
  calendarLists: EntityTable<CalendarList, 'id'>;
  noteFiles: EntityTable<NoteFile, 'id'>;
  localNoteFiles: EntityTable<NoteFile, 'id'>;
  noteTemplates: EntityTable<NoteTemplate, 'id'>;
};

export const DEFAULT_DB_NAME = 'kinari';

export interface OpenDBOptions {
  createId?: () => ID;
}

/** データベースを準備する（実際に開くのは最初にアクセスしたとき） */
export function openKinariDB(name = DEFAULT_DB_NAME, options: OpenDBOptions = {}): KinariDB {
  const db = new Dexie(name) as KinariDB;
  applyMigrations(db);
  // データベースを初めて作ったときだけ実行される（同じトランザクションの中で既定のステータスを入れる）
  db.on('populate', () => {
    const makeId = options.createId ?? createId;
    void db.statuses.bulkAdd(createDefaultStatuses(makeId));
  });
  return db;
}
