import type { z } from 'zod';
import { migrateEventFormula } from '../../domain/formulaMigration';
import { MAX_SUBTASK_DEPTH, depthOf } from '../../domain/hierarchy';
import { isDomainError } from '../../domain/errors';
import { SCHEMA_VERSION } from '../dexie/migrations';
import type { BackupData } from '../repositories';
import { backupDataSchema, backupEnvelopeSchema } from './schema';

export const BACKUP_FORMAT = 'kinari-backup';

/** バックアップファイルの中身 */
export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  /** 書き出したときのデータ構造のバージョン。古いファイルは読み込み時に変換する */
  schemaVersion: number;
  exportedAt: string;
  data: BackupData;
}

export type BackupParseResult = { ok: true; backup: BackupFile } | { ok: false; error: string };

export function createBackupFile(data: BackupData, now: Date): BackupFile {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    data,
  };
}

export function serializeBackup(backup: BackupFile): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** 例：kinari-backup-20261210-0930.json（その土地の時刻） */
export function backupFileName(now: Date): string {
  const date = `${String(now.getFullYear())}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `kinari-backup-${date}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}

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

function migrateBackupData(data: unknown, fromVersion: number): unknown {
  let current = data;
  for (let version = fromVersion; version < SCHEMA_VERSION; version += 1) {
    const migrate = BACKUP_MIGRATIONS[version];
    if (migrate) current = migrate(current);
  }
  return current;
}

type Issue = z.ZodError['issues'][number];

function describeIssue(issue: Issue): string {
  const path = issue.path
    .map((part, index) =>
      typeof part === 'number' ? `[${String(part)}]` : `${index === 0 ? '' : '.'}${String(part)}`,
    )
    .join('');
  return path === '' ? issue.message : `${path}：${issue.message}`;
}

function findDuplicateId(items: readonly { id: string }[]): string | null {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) return item.id;
    seen.add(item.id);
  }
  return null;
}

/** 形は正しくても、データどうしのつながりが壊れていないかを確かめる。問題があれば説明を返す */
export function checkBackupIntegrity(data: BackupData): string | null {
  const tables = [
    ['タスク', data.tasks],
    ['ステータス', data.statuses],
    ['タグ', data.tags],
    ['プロジェクト', data.projects],
    ['ノート', data.notes],
    ['フォルダ', data.noteFolders],
    ['予定', data.events],
    ['営業日の設定', data.calendarSettings],
    ['カレンダーのリスト', data.calendarLists],
    ['ノートの写真・PDF', data.noteFiles],
    ['この端末だけの写真・PDF', data.localNoteFiles],
    ['ノートのテンプレート', data.noteTemplates],
  ] as const;
  for (const [label, items] of tables) {
    const duplicate = findDuplicateId(items);
    if (duplicate !== null) return `${label}の ID「${duplicate}」が重複しています`;
  }

  if (data.statuses.length === 0) return 'ステータスが 1 つもありません';
  if (!data.statuses.some((status) => status.category === 'done')) {
    return '種類が「完了」のステータスがありません';
  }

  const statusIds = new Set(data.statuses.map((status) => status.id));
  const tagIds = new Set(data.tags.map((tag) => tag.id));
  const projectIds = new Set(data.projects.map((project) => project.id));
  const taskIds = new Set(data.tasks.map((task) => task.id));

  for (const task of data.tasks) {
    const name = `タスク「${task.title === '' ? task.id : task.title}」`;
    if (!statusIds.has(task.statusId)) return `${name}のステータスが見つかりません`;
    if (task.tagIds.some((tagId) => !tagIds.has(tagId))) return `${name}のタグが見つかりません`;
    if (task.projectId !== null && !projectIds.has(task.projectId)) {
      return `${name}のプロジェクトが見つかりません`;
    }
    if (task.parentId !== null && !taskIds.has(task.parentId)) {
      return `${name}の親タスクが見つかりません`;
    }
    try {
      if (depthOf(task.id, data.tasks) > MAX_SUBTASK_DEPTH) {
        return `${name}のサブタスクの階層が深すぎます（${String(MAX_SUBTASK_DEPTH)} 階層まで）`;
      }
    } catch (error: unknown) {
      if (isDomainError(error)) return `${name}の親子関係が循環しています`;
      throw error;
    }
  }

  const folderIds = new Set(data.noteFolders.map((folder) => folder.id));
  for (const folder of data.noteFolders) {
    if (folder.parentId !== null && !folderIds.has(folder.parentId)) {
      return `フォルダ「${folder.name}」の親のフォルダが見つかりません`;
    }
  }
  for (const folder of data.noteFolders) {
    // 親をたどって自分に戻ってきたら、フォルダの入れ子が循環している
    const seen = new Set<string>();
    let current: string | null = folder.id;
    while (current !== null) {
      if (seen.has(current)) return `フォルダ「${folder.name}」の入れ子が循環しています`;
      seen.add(current);
      current = data.noteFolders.find((f) => f.id === current)?.parentId ?? null;
    }
  }
  for (const note of data.notes) {
    if (note.folderId !== null && !folderIds.has(note.folderId)) {
      return `ノート「${note.title === '' ? note.id : note.title}」のフォルダが見つかりません`;
    }
  }
  return null;
}

/** 読み込んだファイルの文字列を検証し、バックアップとして使える形にする */
export function parseBackup(text: string): BackupParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: 'JSON として読み取れませんでした。ファイルが壊れていないか確かめてください',
    };
  }

  const envelope = backupEnvelopeSchema.safeParse(json);
  if (!envelope.success) {
    return { ok: false, error: 'Ledger のバックアップファイルではありません' };
  }
  const { schemaVersion, exportedAt } = envelope.data;
  if (schemaVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: 'より新しいバージョンの Ledger で書き出されたファイルのため、読み込めません',
    };
  }

  const data = backupDataSchema.safeParse(migrateBackupData(envelope.data.data, schemaVersion));
  if (!data.success) {
    const [issue] = data.error.issues;
    const detail = issue ? `（${describeIssue(issue)}）` : '';
    return { ok: false, error: `データの形が正しくありません${detail}` };
  }

  const problem = checkBackupIntegrity(data.data);
  if (problem !== null) return { ok: false, error: `データに不整合があります：${problem}` };

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt,
      data: data.data,
    },
  };
}
