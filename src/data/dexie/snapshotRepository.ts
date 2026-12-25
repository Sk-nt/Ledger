import { DomainError } from '../../domain/errors';
import { snapshotsToDrop, type SnapshotInfo, type SnapshotReason } from '../../domain/snapshots';
import type { ID, NoteFile } from '../../domain/types';
import { toDateOnly } from '../../lib/date';
import { migrateBackupData } from '../backup/migrate';
import { repairBackupData } from '../backup/repair';
import type { BackupData, SnapshotRepository } from '../repositories';
import type { KinariDB } from './db';
import { SCHEMA_VERSION } from './migrations';
import { subscribeQuery, timestamp, type RepositoryDeps } from './shared';
import type { SnapshotDB, StoredSnapshotInfo } from './snapshotDb';

interface Content {
  /** 写真・PDF を除いたデータ */
  data: BackupData;
  noteFileIds: ID[];
  localNoteFileIds: ID[];
}

type FindFile = (id: ID) => Promise<NoteFile | undefined>;

/** 毎日の控えの ID。日付で決まるので、同じ日に 2 つは残らない */
const dailyId = (now: Date) => `daily-${toDateOnly(now)}`;

/** ゴミ箱に入っていないものの数 */
const live = (items: readonly { deletedAt?: string | null }[]) =>
  items.filter((item) => item.deletedAt == null).length;

export function createSnapshotRepository(
  db: KinariDB,
  store: SnapshotDB,
  deps: RepositoryDeps,
): SnapshotRepository {
  async function list(): Promise<SnapshotInfo[]> {
    const infos = await store.infos.toArray();
    return infos.sort((a, b) => b.takenAt.localeCompare(a.takenAt));
  }

  function readCurrent(): Promise<Content> {
    return db.transaction('r', db.tables, async () => ({
      data: {
        tasks: await db.tasks.toArray(),
        statuses: await db.statuses.toArray(),
        tags: await db.tags.toArray(),
        projects: await db.projects.toArray(),
        notes: await db.notes.toArray(),
        noteFolders: await db.noteFolders.toArray(),
        events: await db.events.toArray(),
        calendarSettings: await db.calendarSettings.toArray(),
        calendarLists: await db.calendarLists.toArray(),
        noteFiles: [],
        localNoteFiles: [],
        noteTemplates: await db.noteTemplates.toArray(),
      },
      noteFileIds: await db.noteFiles.toCollection().primaryKeys(),
      localNoteFileIds: await db.localNoteFiles.toCollection().primaryKeys(),
    }));
  }

  const findCurrentFile: FindFile = async (id) =>
    (await db.noteFiles.get(id)) ?? (await db.localNoteFiles.get(id));

  /**
   * 控えを 1 つ残す。本文・写真・古い控えの整理は、まとめて 1 回で書く。途中で失敗したら何も残さない
   * （中途半端な控えが、良い控えを押し出さないように）。写真・PDF の本体は、控えの数にかかわらず
   * 1 つずつ置き、どの控えからも使われなくなったら消す。find が null なら、本体は新しく置かない
   */
  async function save(
    reason: SnapshotReason,
    { data, noteFileIds, localNoteFileIds }: Content,
    find: FindFile | null,
  ): Promise<boolean> {
    // 使い始める前（ステータスしかない）の控えは、戻しても役に立たないので取らない
    const written: readonly (readonly unknown[])[] = [
      data.tasks,
      data.tags,
      data.projects,
      data.notes,
      data.noteFolders,
      data.events,
      data.calendarSettings,
      data.calendarLists,
      data.noteTemplates,
    ];
    if (written.every((items) => items.length === 0)) return false;
    const now = deps.now();
    const info: StoredSnapshotInfo = {
      id: reason === 'daily' ? dailyId(now) : deps.createId(),
      takenAt: timestamp(deps),
      reason,
      counts: { tasks: live(data.tasks), notes: live(data.notes), events: live(data.events) },
      noteFileIds,
      localNoteFileIds,
    };
    const fileIds = [...noteFileIds, ...localNoteFileIds];
    const loaded = new Map<ID, NoteFile | undefined>();

    for (;;) {
      const result = await store.transaction(
        'rw',
        [store.infos, store.bodies, store.files],
        async () => {
          // 同時に開いているほかのタブが、先に取っていることがある
          if (await store.infos.get(info.id)) return { saved: false, missing: [] };
          const stored = await store.files.toCollection().primaryKeys();
          const storedIds = new Set(stored);
          const missing =
            find === null ? [] : fileIds.filter((id) => !storedIds.has(id) && !loaded.has(id));
          // ふだんのデータベースは、このトランザクションの中では読めない。外で読んでからやり直す
          if (missing.length > 0) return { saved: false, missing };

          await store.infos.add(info);
          await store.bodies.add({ id: info.id, schemaVersion: SCHEMA_VERSION, data });
          await store.files.bulkPut([...loaded.values()].filter((file) => file !== undefined));
          const infos = await store.infos.toArray();
          const old = new Set(snapshotsToDrop(infos, now));
          await store.infos.bulkDelete([...old]);
          await store.bodies.bulkDelete([...old]);
          const used = new Set(
            infos
              .filter((item) => !old.has(item.id))
              .flatMap((item) => [...item.noteFileIds, ...item.localNoteFileIds]),
          );
          await store.files.bulkDelete(stored.filter((id) => !used.has(id)));
          return { saved: true, missing: [] };
        },
      );
      if (find === null || result.missing.length === 0) return result.saved;
      for (const id of result.missing) loaded.set(id, await find(id));
    }
  }

  return {
    list,

    async takeDaily() {
      if (await store.infos.get(dailyId(deps.now()))) return false;
      const content = await readCurrent();
      try {
        return await save('daily', content, findCurrentFile);
      } catch (error: unknown) {
        // 写真の置き場が足りないときも、文字のデータの控えは取る
        console.error('控えに写真・PDF を残せませんでした', error);
        return save('daily', content, null);
      }
    },

    async take(reason) {
      await save(reason, await readCurrent(), findCurrentFile);
    },

    async keep(reason, data) {
      const files = new Map(data.noteFiles.map((file) => [file.id, file]));
      await save(
        reason,
        {
          data: { ...data, noteFiles: [], localNoteFiles: [] },
          noteFileIds: data.noteFiles.map((file) => file.id),
          // この端末だけの写真・PDF はクラウドにないので、いま端末にあるものを使う
          localNoteFileIds: await db.localNoteFiles.toCollection().primaryKeys(),
        },
        async (id) => files.get(id) ?? findCurrentFile(id),
      );
    },

    async load(id) {
      const [info, body] = await Promise.all([store.infos.get(id), store.bodies.get(id)]);
      if (!info || !body) throw new DomainError('not-found', 'この控えは、もう残っていません');
      const filesOf = async (ids: readonly ID[]) => {
        const files = await Promise.all(
          ids.map(async (fileId) => (await findCurrentFile(fileId)) ?? store.files.get(fileId)),
        );
        return files.filter((file) => file !== undefined);
      };
      // アプリが書いたものなので形は確かめず、今の形への変換と、つながりの直しだけを行う
      const migrated = migrateBackupData(body.data, body.schemaVersion) as BackupData;
      const { data } = repairBackupData({
        ...migrated,
        noteFiles: await filesOf(info.noteFileIds),
        localNoteFiles: await filesOf(info.localNoteFileIds),
      });
      const wanted = info.noteFileIds.length + info.localNoteFileIds.length;
      return { data, lostFiles: wanted - data.noteFiles.length - data.localNoteFiles.length };
    },

    subscribe(listener, onError) {
      return subscribeQuery(list, listener, onError);
    },
  };
}
