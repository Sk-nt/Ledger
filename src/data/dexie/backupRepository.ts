import type { BackupRepository } from '../repositories';
import type { KinariDB } from './db';

export function createBackupRepository(db: KinariDB): BackupRepository {
  const tables = [
    db.tasks,
    db.statuses,
    db.tags,
    db.projects,
    db.notes,
    db.noteFolders,
    db.events,
    db.calendarSettings,
    db.calendarLists,
    db.noteFiles,
    db.localNoteFiles,
    db.noteTemplates,
  ];

  return {
    exportAll() {
      return db.transaction('r', tables, async () => ({
        tasks: await db.tasks.toArray(),
        statuses: await db.statuses.toArray(),
        tags: await db.tags.toArray(),
        projects: await db.projects.toArray(),
        notes: await db.notes.toArray(),
        noteFolders: await db.noteFolders.toArray(),
        events: await db.events.toArray(),
        calendarSettings: await db.calendarSettings.toArray(),
        calendarLists: await db.calendarLists.toArray(),
        noteFiles: await db.noteFiles.toArray(),
        localNoteFiles: await db.localNoteFiles.toArray(),
        noteTemplates: await db.noteTemplates.toArray(),
      }));
    },

    replaceAll(data) {
      // 1 つのトランザクションで行うので、途中で失敗したら元のデータのまま残る
      return db.transaction('rw', tables, async () => {
        await Promise.all(tables.map((table) => table.clear()));
        await db.tasks.bulkAdd(data.tasks);
        await db.statuses.bulkAdd(data.statuses);
        await db.tags.bulkAdd(data.tags);
        await db.projects.bulkAdd(data.projects);
        await db.notes.bulkAdd(data.notes);
        await db.noteFolders.bulkAdd(data.noteFolders);
        await db.events.bulkAdd(data.events);
        await db.calendarSettings.bulkAdd(data.calendarSettings);
        await db.calendarLists.bulkAdd(data.calendarLists);
        await db.noteFiles.bulkAdd(data.noteFiles);
        await db.localNoteFiles.bulkAdd(data.localNoteFiles);
        await db.noteTemplates.bulkAdd(data.noteTemplates);
      });
    },
  };
}
