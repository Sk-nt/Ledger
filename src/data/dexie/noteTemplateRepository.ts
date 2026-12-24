import { DomainError } from '../../domain/errors';
import type { NoteTemplate } from '../../domain/types';
import { requireName } from '../../domain/validation';
import type { NoteTemplateRepository } from '../repositories';
import type { KinariDB } from './db';
import { subscribeQuery, timestamp, type RepositoryDeps } from './shared';

/** ノートのテンプレート（名前順） */
export function createNoteTemplateRepository(
  db: KinariDB,
  deps: RepositoryDeps,
): NoteTemplateRepository {
  async function list(): Promise<NoteTemplate[]> {
    const templates = await db.noteTemplates.toArray();
    return templates.sort(
      (a, b) => a.name.localeCompare(b.name, 'ja') || a.createdAt.localeCompare(b.createdAt),
    );
  }

  return {
    list,

    async create(input) {
      const now = timestamp(deps);
      const template: NoteTemplate = {
        id: deps.createId(),
        name: requireName(input.name),
        body: input.body,
        createdAt: now,
        updatedAt: now,
      };
      await db.noteTemplates.add(template);
      return template;
    },

    rename(id, name) {
      return db.transaction('rw', db.noteTemplates, async () => {
        const current = await db.noteTemplates.get(id);
        if (!current) throw new DomainError('not-found', 'テンプレートが見つかりません');
        const next = { ...current, name: requireName(name), updatedAt: timestamp(deps) };
        await db.noteTemplates.put(next);
        return next;
      });
    },

    async remove(id) {
      await db.noteTemplates.delete(id);
    },

    async restore(template) {
      await db.noteTemplates.put(template);
    },

    subscribe(listener, onError) {
      return subscribeQuery(list, listener, onError);
    },
  };
}
