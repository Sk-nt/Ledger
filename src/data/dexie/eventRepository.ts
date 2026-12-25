import { DomainError } from '../../domain/errors';
import { validateEventRange } from '../../domain/events';
import { validateRecurrence } from '../../domain/recurrence';
import { validateDateRule } from '../../domain/dateRule';
import type { CalendarEvent } from '../../domain/types';
import { mergeDefined } from '../../lib/object';
import type { CalendarEventRepository } from '../repositories';
import type { KinariDB } from './db';
import { subscribeQuery, timestamp, type RepositoryDeps } from './shared';
import { normalizeReminders } from '../../domain/reminderList';

function sortEvents(events: CalendarEvent[]): CalendarEvent[] {
  return events.sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) ||
      a.startTime.localeCompare(b.startTime) ||
      a.createdAt.localeCompare(b.createdAt),
  );
}

export function createEventRepository(db: KinariDB, deps: RepositoryDeps): CalendarEventRepository {
  async function list(): Promise<CalendarEvent[]> {
    return sortEvents((await db.events.toArray()).filter((event) => event.deletedAt == null));
  }

  async function listDeleted(): Promise<CalendarEvent[]> {
    return (await db.events.toArray())
      .filter((event) => event.deletedAt != null)
      .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  }

  return {
    list,

    get(id) {
      return db.events.get(id);
    },

    async create(input) {
      const now = timestamp(deps);
      const event: CalendarEvent = {
        id: deps.createId(),
        title: input.title?.trim() ?? '',
        allDay: input.allDay ?? false,
        startDate: input.startDate,
        startTime: input.startTime ?? '09:00',
        endDate: input.endDate ?? input.startDate,
        endTime: input.endTime ?? '10:00',
        color: input.color ?? null,
        colorFollows: input.color == null,
        listId: input.listId ?? null,
        location: input.location?.trim() ?? '',
        url: input.url?.trim() ?? '',
        memo: input.memo ?? '',
        recurrence: input.recurrence ? validateRecurrence(input.recurrence) : null,
        recurrenceUntil: input.recurrenceUntil ?? null,
        dateRule: input.dateRule ? validateDateRule(input.dateRule) : null,
        groupId: input.groupId ?? null,
        reminders: normalizeReminders(input.reminders),
        createdAt: now,
        updatedAt: now,
      };
      validateEventRange(event);
      await db.events.add(event);
      return event;
    },

    update(id, patch) {
      return db.transaction('rw', db.events, async () => {
        const current = await db.events.get(id);
        if (!current || current.deletedAt != null)
          throw new DomainError('not-found', '予定が見つかりません');
        const next = mergeDefined<CalendarEvent>(current, patch);
        if (patch.recurrence) next.recurrence = validateRecurrence(patch.recurrence);
        if (patch.dateRule) next.dateRule = validateDateRule(patch.dateRule);
        // mergeDefined は null を残すので、ルールを外したときもそのまま null になる
        if (patch.color !== undefined) next.colorFollows = patch.color === null;
        if (patch.title !== undefined) next.title = patch.title.trim();
        if (patch.url !== undefined) next.url = patch.url.trim();
        if (patch.reminders !== undefined) next.reminders = normalizeReminders(patch.reminders);
        validateEventRange(next);
        next.updatedAt = timestamp(deps);
        await db.events.put(next);
        return next;
      });
    },

    async remove(id) {
      await db.events.delete(id);
    },

    async softDelete(ids) {
      await db.events
        .where('id')
        .anyOf([...ids])
        .modify({ deletedAt: timestamp(deps) });
    },

    async restore(ids) {
      await db.events
        .where('id')
        .anyOf([...ids])
        .modify({ deletedAt: null });
    },

    subscribe(listener, onError) {
      return subscribeQuery(list, listener, onError);
    },

    listDeleted,

    subscribeDeleted(listener, onError) {
      return subscribeQuery(listDeleted, listener, onError);
    },

    purge(ids) {
      return db.events
        .where('id')
        .anyOf([...ids])
        .filter((event) => event.deletedAt != null)
        .delete();
    },

    purgeDeleted(deletedBefore) {
      const before = deletedBefore.toISOString();
      return db.events
        .filter((event) => event.deletedAt != null && event.deletedAt < before)
        .delete();
    },
  };
}
