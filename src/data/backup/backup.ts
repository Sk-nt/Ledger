import type { z } from 'zod';
import { SCHEMA_VERSION } from '../dexie/migrations';
import type { BackupData } from '../repositories';
import { migrateBackupData } from './migrate';
import { repairBackupData } from './repair';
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

export type BackupParseResult =
  | {
      ok: true;
      backup: BackupFile;
      /** つながりの食い違いを直したところ（画面に出す文） */
      fixes: string[];
    }
  | { ok: false; error: string };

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

type Issue = z.ZodError['issues'][number];

function describeIssue(issue: Issue): string {
  const path = issue.path
    .map((part, index) =>
      typeof part === 'number' ? `[${String(part)}]` : `${index === 0 ? '' : '.'}${String(part)}`,
    )
    .join('');
  return path === '' ? issue.message : `${path}：${issue.message}`;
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

  const repaired = repairBackupData(data.data);
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt,
      data: repaired.data,
    },
    fixes: repaired.fixes,
  };
}
