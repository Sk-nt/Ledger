import { ownColor, type Colored } from '../../domain/taskColor';
import type { ColorRepository, SavedColor } from '../repositories';
import type { KinariDB } from './db';

/**
 * 今あるタスク・予定の色を、まとめて置き場所の色に合わせる（2026-12-25）。
 * 直した日は変えない（全部が「今日直したもの」になると、検索や「最近」が使えなくなるため）
 */
export function createColorRepository(db: KinariDB): ColorRepository {
  const saved = (table: SavedColor['table'], item: Colored): SavedColor => ({
    table,
    id: item.id,
    color: item.color,
    colorFollows: item.colorFollows ?? false,
  });

  return {
    followAll() {
      return db.transaction('rw', db.tasks, db.events, async () => {
        const tasks = (await db.tasks.toArray()).filter((task) => ownColor(task) !== null);
        const events = (await db.events.toArray()).filter((event) => ownColor(event) !== null);
        const follow = { color: null, colorFollows: true };
        await db.tasks.bulkPut(tasks.map((task) => ({ ...task, ...follow })));
        await db.events.bulkPut(events.map((event) => ({ ...event, ...follow })));
        return [
          ...tasks.map((task) => saved('tasks', task)),
          ...events.map((event) => saved('events', event)),
        ];
      });
    },

    restore(colors) {
      return db.transaction('rw', db.tasks, db.events, async () => {
        const back = <T extends Colored>(
          table: SavedColor['table'],
          items: readonly (T | undefined)[],
        ): T[] =>
          items.flatMap((item) => {
            // そろえたあとに選び直した色は、そのまま残す
            if (item === undefined || ownColor(item) !== null) return [];
            const before = colors.find((color) => color.table === table && color.id === item.id);
            return before === undefined
              ? []
              : [{ ...item, color: before.color, colorFollows: before.colorFollows }];
          });
        const idsOf = (table: SavedColor['table']) =>
          colors.filter((color) => color.table === table).map((color) => color.id);
        await db.tasks.bulkPut(back('tasks', await db.tasks.bulkGet(idsOf('tasks'))));
        await db.events.bulkPut(back('events', await db.events.bulkGet(idsOf('events'))));
      });
    },
  };
}
