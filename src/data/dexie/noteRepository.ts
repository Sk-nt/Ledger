import { DomainError } from '../../domain/errors';
import {
  folderDescendantIds,
  pageOrderChanges,
  settleParents,
  sortNotes,
} from '../../domain/notes';
import { nextOrder, sortByOrder } from '../../domain/order';
import type { Note, NoteFolder } from '../../domain/types';
import { requireName } from '../../domain/validation';
import { mergeDefined } from '../../lib/object';
import type {
  NoteFolderRepository,
  NoteInput,
  NotePatch,
  NoteRepository,
  RemovedNotes,
} from '../repositories';
import type { KinariDB } from './db';
import { subscribeQuery, timestamp, type RepositoryDeps } from './shared';

/** 同じタスクを 2 回紐づけないよう、重複を除く */
function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

export function createNoteRepository(db: KinariDB, deps: RepositoryDeps): NoteRepository {
  /** ゴミ箱のものも含む全部。ページの親は、いつもふつうのノートにそろえる */
  async function allNotes(): Promise<Note[]> {
    return settleParents(await db.notes.toArray());
  }

  /** 1 件読む。親がページになっているときだけ、全部を読んで親をそろえる */
  async function getSettled(id: string): Promise<Note | undefined> {
    const note = await db.notes.get(id);
    if (note?.parentId == null) return note;
    const parent = await db.notes.get(note.parentId);
    if (parent?.parentId == null) return note;
    return (await allNotes()).find((other) => other.id === id);
  }

  async function list(): Promise<Note[]> {
    return sortNotes((await allNotes()).filter((note) => note.deletedAt == null));
  }

  async function listDeleted(): Promise<Note[]> {
    return (await allNotes())
      .filter((note) => note.deletedAt != null)
      .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  }

  /** ノートを完全に消すときに使う表 */
  const NOTE_TABLES = [db.notes, db.noteFiles, db.localNoteFiles, db.noteTemplates];

  /**
   * ノートを、ページ・写真・PDF ごと消す（トランザクションの中で呼ぶ）。
   * 複製したノートやテンプレートなど、残る本文でも使っている写真・PDF は、消さずにそちらのものにする
   */
  async function hardDelete(ids: readonly string[]): Promise<number> {
    const all = await allNotes();
    const targets = new Set<string>();
    for (const id of ids) {
      if (!all.some((note) => note.id === id)) continue;
      targets.add(id);
      for (const page of all) if (page.parentId === id) targets.add(page.id);
    }
    const list = [...targets];
    const remaining = [
      ...all.filter((note) => !targets.has(note.id)),
      ...(await db.noteTemplates.toArray()),
    ];
    const now = timestamp(deps);
    for (const table of [db.noteFiles, db.localNoteFiles]) {
      for (const file of await table.where('noteId').anyOf(list).toArray()) {
        const user = remaining.find(({ body }) => body.includes(`data-note-file="${file.id}"`));
        if (user) await table.put({ ...file, noteId: user.id, updatedAt: now });
        else await table.delete(file.id);
      }
    }
    await db.notes.bulkDelete(list);
    return list.length;
  }

  /** 1 件作る（トランザクションの中で呼ぶ） */
  async function createOne(input: NoteInput): Promise<Note> {
    if (input.parentId != null) {
      // ページの下にはページを作らない（親はふつうのノートだけ）
      const parent = await getSettled(input.parentId);
      if (!parent) throw new DomainError('not-found', '親のノートが見つかりません');
      if (parent.parentId != null) {
        throw new DomainError('validation', 'ページの中にはページを作れません');
      }
    }
    const now = timestamp(deps);
    const note: Note = {
      id: deps.createId(),
      title: input.title?.trim() ?? '',
      body: input.body ?? '',
      folderId: input.folderId ?? null,
      taskIds: uniqueIds(input.taskIds ?? []),
      createdAt: now,
      updatedAt: now,
      parentId: input.parentId ?? null,
      ...(input.conflictOf == null ? {} : { conflictOf: input.conflictOf }),
    };
    await db.notes.add(note);
    return note;
  }

  /** 1 件変える（トランザクションの中で呼ぶ） */
  async function updateOne(id: string, patch: NotePatch): Promise<Note> {
    const current = await db.notes.get(id);
    if (!current) throw new DomainError('not-found', 'ノートが見つかりません');
    if (patch.parentId != null && patch.parentId !== current.parentId) {
      // 移す先は、ゴミ箱にないふつうのノート。ページを持つノートは、ページにできない
      const parent = await getSettled(patch.parentId);
      if (!parent || parent.deletedAt != null) {
        throw new DomainError('not-found', '親のノートが見つかりません');
      }
      if (parent.parentId != null || parent.id === id) {
        throw new DomainError('validation', 'ページの中にはページを作れません');
      }
      if ((await allNotes()).some((other) => other.parentId === id)) {
        throw new DomainError('validation', 'ページを持つノートは、ページにできません');
      }
    }
    const next = mergeDefined<Note>(current, patch);
    if (patch.taskIds !== undefined) next.taskIds = uniqueIds(patch.taskIds);
    // 別のノートへ移したページは、移した先の並びの後ろに置く
    if (patch.parentId !== undefined && patch.parentId !== current.parentId) next.pageOrder = null;
    next.updatedAt = timestamp(deps);
    await db.notes.put(next);
    return next;
  }

  /** 1 件ゴミ箱に入れ、入れる前の中身を返す（トランザクションの中で呼ぶ） */
  async function removeOne(id: string, deletedAt: string): Promise<RemovedNotes> {
    const all = await allNotes();
    const note = all.find((other) => other.id === id);
    if (!note || note.deletedAt != null) return { notes: [], files: [], localFiles: [] };
    // ふつうのノートなら、その中のページもまとめてゴミ箱に入れる（同じ日時の印で、一緒に戻せる）
    const pages = all.filter((other) => other.parentId === id && other.deletedAt == null);
    const notes = [note, ...pages];
    await db.notes.bulkPut(notes.map((n) => ({ ...n, deletedAt })));
    // 写真・PDF はノートと一緒に残るので、戻すときに入れ直すものはない
    return { notes, files: [], localFiles: [] };
  }

  return {
    list,
    listDeleted,

    async get(id) {
      const note = await db.transaction('r', db.notes, () => getSettled(id));
      return note?.deletedAt == null ? note : undefined;
    },

    create(input) {
      return db.transaction('rw', db.notes, () => createOne(input));
    },

    update(id, patch) {
      return db.transaction('rw', db.notes, () => updateOne(id, patch));
    },

    remove(id) {
      return db.transaction('rw', db.notes, () => removeOne(id, timestamp(deps)));
    },

    removeIfEmpty(id) {
      return db.transaction('rw', NOTE_TABLES, async () => {
        const note = await db.notes.get(id);
        if (!note || note.deletedAt != null) return false;
        if (note.title.trim() !== '' || note.body.trim() !== '') return false;
        // ゴミ箱のページも、戻すときに親が要るので数える
        if ((await allNotes()).some((other) => other.parentId === id)) return false;
        await hardDelete([id]);
        return true;
      });
    },

    createMany(inputs) {
      return db.transaction('rw', db.notes, async () => {
        const created: Note[] = [];
        for (const input of inputs) created.push(await createOne(input));
        return created;
      });
    },

    updateMany(changes) {
      return db.transaction('rw', db.notes, async () => {
        const updated: Note[] = [];
        for (const change of changes) updated.push(await updateOne(change.id, change.patch));
        return updated;
      });
    },

    swapBodies(id, otherId) {
      return db.transaction('rw', db.notes, async () => {
        const [one, other] = await db.notes.bulkGet([id, otherId]);
        if (!one || !other || one.deletedAt != null || other.deletedAt != null) {
          throw new DomainError('not-found', '入れ替えるノートが見つかりません');
        }
        await updateOne(id, { body: other.body });
        await updateOne(otherId, { body: one.body });
      });
    },

    arrangePages(ids) {
      return db.transaction('rw', db.notes, async () => {
        const all = await allNotes();
        const byId = new Map(all.map((note) => [note.id, note]));
        const arranged = ids.map((id) => {
          const note = byId.get(id);
          if (!note || note.deletedAt != null) {
            throw new DomainError('not-found', '並び替えるページが見つかりません');
          }
          return note;
        });
        const [main, ...pages] = arranged;
        if (main === undefined) return;
        const root = main.parentId == null ? main : byId.get(main.parentId);
        if (!root || root.deletedAt != null) {
          throw new DomainError('not-found', '親のノートが見つかりません');
        }
        if (pages.some((page) => page.id !== root.id && page.parentId !== root.id)) {
          throw new DomainError('validation', '別のノートのページは並び替えられません');
        }
        const orders = pageOrderChanges(pages);
        if (main.id === root.id) {
          // 並びだけの変更。中身は変えていないので、更新日時はそのままにする
          await db.notes.bulkPut(
            pages.flatMap((page) => {
              const pageOrder = orders.get(page.id);
              return pageOrder === undefined ? [] : [{ ...page, pageOrder }];
            }),
          );
          return;
        }
        // メインページの入れ替え。ゴミ箱のページも、戻したときに出てくるよう新しい親に付け替える
        const updatedAt = timestamp(deps);
        const others = all.filter(
          (note) => note.id !== main.id && (note.id === root.id || note.parentId === root.id),
        );
        await db.notes.bulkPut([
          {
            ...main,
            parentId: null,
            pageOrder: null,
            folderId: root.folderId,
            pinned: root.pinned === true,
            updatedAt,
          },
          ...others.map((note) => ({
            ...note,
            parentId: main.id,
            pageOrder: orders.get(note.id) ?? note.pageOrder ?? null,
            ...(note.id === root.id ? { folderId: null, pinned: false } : {}),
            updatedAt,
          })),
        ]);
      });
    },

    removeMany(ids) {
      return db.transaction('rw', db.notes, async () => {
        // まとめて入れたものは同じ日時の印にする（ゴミ箱から一緒に戻せる）
        const deletedAt = timestamp(deps);
        const notes: Note[] = [];
        for (const id of uniqueIds(ids)) notes.push(...(await removeOne(id, deletedAt)).notes);
        return { notes, files: [], localFiles: [] };
      });
    },

    restore(removed) {
      return db.transaction('rw', NOTE_TABLES, async () => {
        await db.notes.bulkPut(removed.notes);
        await db.noteFiles.bulkPut(removed.files);
        await db.localNoteFiles.bulkPut(removed.localFiles);
      });
    },

    subscribe(listener, onError) {
      return subscribeQuery(list, listener, onError);
    },

    subscribeDeleted(listener, onError) {
      return subscribeQuery(listDeleted, listener, onError);
    },

    restoreDeleted(ids) {
      return db.transaction('rw', db.notes, async () => {
        const all = await allNotes();
        const byId = new Map(all.map((note) => [note.id, note]));
        const restoring = new Set<string>();
        for (const id of ids) {
          const note = byId.get(id);
          if (note?.deletedAt == null) continue;
          restoring.add(note.id);
          // 一緒にゴミ箱に入ったページ（同じ日時）も戻す
          for (const page of all) {
            if (page.parentId === note.id && page.deletedAt === note.deletedAt) {
              restoring.add(page.id);
            }
          }
          // ページだけを戻すとき、親のノートがゴミ箱にあれば親も戻す（ページは親の中にしか出ない）
          const parent = note.parentId == null ? undefined : byId.get(note.parentId);
          if (parent?.deletedAt != null) restoring.add(parent.id);
        }
        await db.notes
          .where('id')
          .anyOf([...restoring])
          .modify({ deletedAt: null });
      });
    },

    purge(ids) {
      return db.transaction('rw', NOTE_TABLES, async () => {
        const deleted = (await db.notes.bulkGet([...ids])).filter(
          (note) => note?.deletedAt != null,
        );
        return hardDelete(deleted.map((note) => note?.id ?? ''));
      });
    },

    purgeDeleted(deletedBefore) {
      return db.transaction('rw', NOTE_TABLES, async () => {
        const cutoff = deletedBefore.toISOString();
        const old = (await db.notes.toArray()).filter(
          (note) => note.deletedAt != null && note.deletedAt < cutoff,
        );
        return hardDelete(old.map((note) => note.id));
      });
    },
  };
}

export function createNoteFolderRepository(
  db: KinariDB,
  deps: RepositoryDeps,
): NoteFolderRepository {
  async function list(): Promise<NoteFolder[]> {
    return sortByOrder(await db.noteFolders.toArray());
  }

  return {
    list,

    create(input) {
      return db.transaction('rw', db.noteFolders, async () => {
        const folders = await db.noteFolders.toArray();
        if (input.parentId !== null && !folders.some((f) => f.id === input.parentId)) {
          throw new DomainError('not-found', '親のフォルダが見つかりません');
        }
        const now = timestamp(deps);
        const folder: NoteFolder = {
          id: deps.createId(),
          name: requireName(input.name),
          parentId: input.parentId,
          order: nextOrder(folders.filter((f) => f.parentId === input.parentId)),
          createdAt: now,
          updatedAt: now,
        };
        await db.noteFolders.add(folder);
        return folder;
      });
    },

    update(id, patch) {
      return db.transaction('rw', db.noteFolders, async () => {
        const current = await db.noteFolders.get(id);
        if (!current) throw new DomainError('not-found', 'フォルダが見つかりません');
        const next = mergeDefined<NoteFolder>(current, patch);
        if (patch.name !== undefined) next.name = requireName(patch.name);
        next.updatedAt = timestamp(deps);
        await db.noteFolders.put(next);
        return next;
      });
    },

    remove(id) {
      return db.transaction('rw', db.noteFolders, db.notes, async () => {
        const folders = await db.noteFolders.toArray();
        const target = folders.find((f) => f.id === id);
        if (!target) return;
        const removed = [id, ...folderDescendantIds(id, folders)];
        // 中のノートは消さずに、消したフォルダの親へ移す
        await db.notes.where('folderId').anyOf(removed).modify({ folderId: target.parentId });
        await db.noteFolders.bulkDelete(removed);
      });
    },

    subscribe(listener, onError) {
      return subscribeQuery(list, listener, onError);
    },
  };
}
