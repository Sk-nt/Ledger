import { migrateEventFormula } from '../../domain/formulaMigration';
import { SCHEMA_VERSION } from '../dexie/migrations';

/**
 * 古いバージョンのデータを今の形に変換する。
 * データ構造を変えたら（SCHEMA_VERSION を上げたら）、「そのバージョンから次へ」の変換をここに足す
 */
const BACKUP_MIGRATIONS: Partial<Record<number, (data: unknown) => unknown>> = {
  // v1 → v2：タスクに繰り返しの項目を足す
  1: (data) => {
    if (typeof data !== 'object' || data === null || !('tasks' in data)) return data;
    const { tasks } = data;
    if (!Array.isArray(tasks)) return data;
    return {
      ...data,
      tasks: tasks.map((task: unknown) =>
        typeof task === 'object' && task !== null
          ? { recurrence: null, recurrenceSourceId: null, ...task }
          : task,
      ),
    };
  },
  // v2 → v3：保存したビューをなくし、Inbox を足す（既存のタスクは仕分け済み）
  2: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    const rest: Record<string, unknown> = { ...data };
    delete rest.views;
    const tasks = Array.isArray(rest.tasks)
      ? rest.tasks.map((task: unknown) =>
          typeof task === 'object' && task !== null ? { inbox: false, ...task } : task,
        )
      : rest.tasks;
    return { ...rest, tasks };
  },
  // v3 → v4：仕分けの段階をなくす
  3: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    const rest: Record<string, unknown> = { ...data };
    delete rest.triageStages;
    return rest;
  },
  // v4 → v5：タスクに帯の色を足す（既存のタスクは自動）
  4: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    const rest: Record<string, unknown> = { ...data };
    const tasks = Array.isArray(rest.tasks)
      ? rest.tasks.map((task: unknown) =>
          typeof task === 'object' && task !== null ? { color: null, ...task } : task,
        )
      : rest.tasks;
    return { ...rest, tasks };
  },
  // v5 → v6：ノートとノートのフォルダを足す（古いファイルにはないので空）
  5: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    return { notes: [], noteFolders: [], ...data };
  },
  // v6 → v7：カレンダーの予定を足す（古いファイルにはないので空）
  6: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    return { events: [], ...data };
  },
  // v7 → v8：営業日・休みの設定を足す（古いファイルにはないので空＝はじめの設定）
  7: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    return { calendarSettings: [], ...data };
  },
  // v8 → v9：カレンダーのリストを足す（古いファイルにはないので空＝メインだけ）
  8: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    return { calendarLists: [], ...data };
  },
  // v9 → v10：ノートの写真・PDF を足す（古いファイルにはないので空）
  9: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    return { noteFiles: [], localNoteFiles: [], ...data };
  },
  // v10 → v11：予定の日付のルールの式を、スプレッドシートの関数の形に書き直す
  10: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    const events = (data as { events?: unknown }).events;
    if (Array.isArray(events)) {
      for (const event of events) {
        if (typeof event === 'object' && event !== null) {
          migrateEventFormula(event as Record<string, unknown>);
        }
      }
    }
    return data;
  },
  // v11 → v12：ノートのテンプレートを足す（古いファイルにはないので空）
  11: (data) => {
    if (typeof data !== 'object' || data === null) return data;
    return { noteTemplates: [], ...data };
  },
};

/** 書き出した（控えを取った）ときのバージョンから、今の形まで順に変換する */
export function migrateBackupData(data: unknown, fromVersion: number): unknown {
  let current = data;
  for (let version = fromVersion; version < SCHEMA_VERSION; version += 1) {
    const migrate = BACKUP_MIGRATIONS[version];
    if (migrate) current = migrate(current);
  }
  return current;
}
