import { describe, expect, it } from 'vitest';
import { MAX_SUBTASK_DEPTH, depthOf } from '../../domain/hierarchy';
import type { StatusDef, Task } from '../../domain/types';
import { SCHEMA_VERSION } from '../dexie/migrations';
import type { BackupData } from '../repositories';
import { backupFileName, createBackupFile, parseBackup, serializeBackup } from './backup';
import { repairBackupData } from './repair';

const T = '2026-12-01T09:00:00.000Z';

const todoStatus: StatusDef = {
  id: 'todo',
  name: '未着手',
  color: 'gray',
  category: 'todo',
  order: 1,
};
const statuses: StatusDef[] = [
  todoStatus,
  { id: 'done', name: '完了', color: 'green', category: 'done', order: 2 },
];

function task(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    statusId: 'todo',
    dueDate: null,
    dueTime: null,
    startDate: null,
    startTime: null,
    tagIds: [],
    projectId: null,
    parentId: null,
    body: '',
    order: 1,
    createdAt: T,
    updatedAt: T,
    completedAt: null,
    deletedAt: null,
    recurrence: null,
    recurrenceSourceId: null,
    inbox: false,
    color: null,
    ...overrides,
  };
}

function sample(overrides: Partial<BackupData> = {}): BackupData {
  return {
    tasks: [
      task('a', { dueDate: '2026-12-24', dueTime: '10:30', tagIds: ['t1'] }),
      task('b', { parentId: 'a', deletedAt: T, undecidedAt: T, askOn: '2027-01-01' }),
    ],
    statuses,
    tags: [{ id: 't1', name: '仕事', color: 'blue' }],
    projects: [],
    notes: [],
    noteFolders: [],
    events: [],
    calendarSettings: [],
    calendarLists: [],
    noteFiles: [],
    localNoteFiles: [],
    noteTemplates: [],
    ...overrides,
  };
}

function fileText(data: unknown, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: 'kinari-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: T,
    data,
    ...extra,
  });
}

function errorOf(text: string): string {
  const result = parseBackup(text);
  if (result.ok) throw new Error('失敗するはず');
  return result.error;
}

describe('parseBackup', () => {
  it('書き出したものをそのまま読み込める', () => {
    const data = sample();
    const text = serializeBackup(createBackupFile(data, new Date(T)));
    const result = parseBackup(text);
    expect(result).toEqual({
      ok: true,
      backup: { format: 'kinari-backup', schemaVersion: SCHEMA_VERSION, exportedAt: T, data },
      fixes: [],
    });
  });

  it('バージョン 1 のファイルは、繰り返しの項目を足して読み込む', () => {
    const data = sample();
    const v1Tasks = data.tasks.map((t) => {
      const old: Partial<typeof t> = { ...t };
      delete old.recurrence;
      delete old.recurrenceSourceId;
      delete old.inbox;
      return old;
    });
    const result = parseBackup(fileText({ ...data, tasks: v1Tasks }, { schemaVersion: 1 }));
    expect(result.ok && result.backup.data.tasks).toEqual(data.tasks);
  });

  it('バージョン 2・3 のファイルは、ビュー・仕分けの段階を捨て、Inbox の項目を足して読み込む', () => {
    const data = sample();
    const v2Tasks = data.tasks.map((t) => {
      const old: Partial<typeof t> = { ...t };
      delete old.inbox;
      return old;
    });
    const v2 = { ...data, tasks: v2Tasks, views: [{ id: 'v1', name: '古いビュー' }] };
    const fromV2 = parseBackup(fileText(v2, { schemaVersion: 2 }));
    if (!fromV2.ok) throw new Error(fromV2.error);
    expect(fromV2.backup.data).toEqual(data);

    const v3 = { ...data, triageStages: [{ id: 's1', question: '古い問い', order: 1 }] };
    const fromV3 = parseBackup(fileText(v3, { schemaVersion: 3 }));
    if (!fromV3.ok) throw new Error(fromV3.error);
    expect(fromV3.backup.data).toEqual(data);
  });

  it('知らない項目は捨てる', () => {
    const data = sample();
    const withExtra = { ...data, tags: [{ id: 't1', name: '仕事', color: 'blue', extra: 1 }] };
    const result = parseBackup(fileText(withExtra));
    expect(result.ok && result.backup.data.tags).toEqual([
      { id: 't1', name: '仕事', color: 'blue' },
    ]);
  });

  it('JSON でなければ、その旨を返す', () => {
    expect(errorOf('{ not json')).toContain('JSON として読み取れません');
  });

  it('Kinari のバックアップでなければ、その旨を返す', () => {
    expect(errorOf(JSON.stringify({ hello: 'world' }))).toBe(
      'Ledger のバックアップファイルではありません',
    );
  });

  it('新しいバージョンのファイルは読み込まない', () => {
    expect(errorOf(fileText(sample(), { schemaVersion: SCHEMA_VERSION + 1 }))).toContain(
      'より新しいバージョン',
    );
  });

  it('つながりが食い違うファイルも、直して読み込み、直した所を返す', () => {
    const result = parseBackup(fileText(sample({ tasks: [task('a', { projectId: 'x' })] })));
    if (!result.ok) throw new Error(result.error);
    expect(result.backup.data.tasks[0]?.projectId).toBeNull();
    expect(result.fixes).toEqual([
      'プロジェクトがなくなっていたタスク 1 件を、プロジェクトなしにしました',
    ]);
  });

  it('形が違えば、場所を添えて返す', () => {
    const broken = sample({ tasks: [task('a', { dueDate: '12/24' })] });
    expect(errorOf(fileText(broken))).toMatch(
      /^データの形が正しくありません（tasks\[0\]\.dueDate：/,
    );
  });
});

describe('repairBackupData', () => {
  it('食い違いがなければ、何も変えない', () => {
    const data = sample();
    expect(repairBackupData(data)).toEqual({ data, fixes: [] });
  });

  it('なくなったステータス・タグ・プロジェクト・親を指すタスクは、その所だけを直す', () => {
    const { data, fixes } = repairBackupData(
      sample({
        tasks: [
          task('a', { statusId: 'x', tagIds: ['t1', 'x'], projectId: 'x', parentId: 'x' }),
          task('b', { statusId: 'x', completedAt: T }),
        ],
      }),
    );
    expect(data.tasks).toEqual([
      task('a', { tagIds: ['t1'] }),
      task('b', { statusId: 'done', completedAt: T }),
    ]);
    expect(fixes).toEqual([
      'ステータスがなくなっていたタスク 2 件を、未着手か完了にしました',
      'タスク 1 件から、なくなっていたタグを外しました',
      'プロジェクトがなくなっていたタスク 1 件を、プロジェクトなしにしました',
      '親のタスクがなくなっていたサブタスク 1 件を、ふつうのタスクにしました',
    ]);
  });

  it('ID の重なりは先にある方を残し、親子の循環はほどく', () => {
    const { data, fixes } = repairBackupData(
      sample({
        tasks: [
          task('a', { parentId: 'b' }),
          task('b', { parentId: 'a' }),
          task('a', { title: '後の方' }),
        ],
      }),
    );
    expect(data.tasks).toEqual([task('a'), task('b', { parentId: 'a' })]);
    expect(fixes).toHaveLength(2);
  });

  it('深すぎるサブタスクは、上の階層に移す', () => {
    const last = MAX_SUBTASK_DEPTH + 1;
    const tasks = Array.from({ length: last + 1 }, (_, depth) =>
      task(String(depth), { parentId: depth === 0 ? null : String(depth - 1) }),
    );
    const { data } = repairBackupData(sample({ tasks }));
    expect(data.tasks.at(-1)?.parentId).toBe(String(last - 2));
    expect(depthOf(String(last), data.tasks)).toBe(MAX_SUBTASK_DEPTH);
  });

  it('ステータスや「完了」がなければ足す', () => {
    const none = repairBackupData(sample({ statuses: [] }));
    expect(none.data.statuses.map((status) => status.category)).toContain('done');
    expect(none.data.tasks[0]?.statusId).toBe(none.data.statuses[0]?.id);
    const noDone = repairBackupData(sample({ statuses: [todoStatus] }));
    expect(noDone.data.statuses.map((status) => status.category)).toEqual(['todo', 'done']);
  });

  it('なくなったフォルダ・親を指すノートも直す', () => {
    const note = {
      id: 'n',
      title: '議事録',
      body: '',
      folderId: 'x',
      parentId: 'x',
      taskIds: [],
      createdAt: T,
      updatedAt: T,
    };
    const folder = { id: 'f', name: '仕事', order: 1, parentId: 'x', createdAt: T, updatedAt: T };
    const { data } = repairBackupData(sample({ notes: [note], noteFolders: [folder] }));
    expect(data.notes[0]).toMatchObject({ folderId: null, parentId: null });
    expect(data.noteFolders[0]?.parentId).toBeNull();
  });

  it('別の端末の控えは元のノートとのつながりを保ち、元のノートがなければふつうのノートにする', () => {
    const base = { body: '', folderId: null, taskIds: [], createdAt: T, updatedAt: T };
    const notes = [
      { ...base, id: 'n', title: '議事録' },
      { ...base, id: 'copy', title: '議事録（別の端末の控え）', conflictOf: 'n' },
      { ...base, id: 'lost', title: '見積もり（別の端末の控え）', conflictOf: 'x' },
    ];
    const text = serializeBackup(createBackupFile(sample({ notes }), new Date(T)));
    const result = parseBackup(text);
    if (!result.ok) throw new Error(result.error);
    expect(result.backup.data.notes.map((note) => note.conflictOf)).toEqual([undefined, 'n', null]);
    expect(result.fixes).toEqual([
      '元のノートがなくなっていた控え 1 件を、ふつうのノートにしました',
    ]);
  });
});

describe('backupFileName', () => {
  it('その土地の日時を入れる', () => {
    expect(backupFileName(new Date(2026, 11, 10, 9, 5))).toBe('kinari-backup-20261210-0905.json');
  });
});
