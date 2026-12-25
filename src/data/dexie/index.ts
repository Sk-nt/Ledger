import type { Repositories } from '../repositories';
import { createBackupRepository } from './backupRepository';
import { createColorRepository } from './colorRepository';
import type { KinariDB } from './db';
import { createCalendarListRepository } from './calendarListRepository';
import { createNoteFileRepository } from './noteFileRepository';
import { createCalendarSettingsRepository } from './calendarSettingsRepository';
import { createEventRepository } from './eventRepository';
import { createNoteFolderRepository, createNoteRepository } from './noteRepository';
import { createNoteTemplateRepository } from './noteTemplateRepository';
import { createProjectRepository } from './projectRepository';
import { defaultRepositoryDeps, type RepositoryDeps } from './shared';
import { openSnapshotDB } from './snapshotDb';
import { createSnapshotRepository } from './snapshotRepository';
import { createStatusRepository } from './statusRepository';
import { createTagRepository } from './tagRepository';
import { createTaskRepository } from './taskRepository';

export { DEFAULT_DB_NAME, openKinariDB, type KinariDB } from './db';
export { SCHEMA_VERSION } from './migrations';
export type { RepositoryDeps } from './shared';

/** IndexedDB（Dexie）を保存先とする Repository 一式を作る */
export function createDexieRepositories(
  db: KinariDB,
  deps: RepositoryDeps = defaultRepositoryDeps,
): Repositories {
  return {
    backup: createBackupRepository(db),
    colors: createColorRepository(db),
    snapshots: createSnapshotRepository(db, openSnapshotDB(`${db.name}-snapshots`), deps),
    tasks: createTaskRepository(db, deps),
    statuses: createStatusRepository(db, deps),
    tags: createTagRepository(db, deps),
    projects: createProjectRepository(db, deps),
    notes: createNoteRepository(db, deps),
    noteFolders: createNoteFolderRepository(db, deps),
    events: createEventRepository(db, deps),
    calendarSettings: createCalendarSettingsRepository(db, deps),
    calendarLists: createCalendarListRepository(db, deps),
    noteFiles: createNoteFileRepository(db, deps),
    noteTemplates: createNoteTemplateRepository(db, deps),
  };
}
