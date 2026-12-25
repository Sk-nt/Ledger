import { conflictCopyTitle } from '../domain/noteConflicts';
import { withoutTaskIds } from '../domain/notes';
import type {
  CalendarEvent,
  CalendarList,
  CalendarSettings,
  ID,
  Note,
  NoteFile,
  NoteFolder,
  NoteTemplate,
  Project,
  StatusDef,
  Tag,
  Task,
} from '../domain/types';
import type { SyncRecord, SyncTable } from './tables';

/*
 * 2 台で同じ記録を直したときに、最後にそろっていた中身（base）と比べて、項目ごとに混ぜる（2026-12-25）。
 * 消す・戻す・フォルダへ移す操作は updatedAt を変えないので、記録ごと新しい方を残すことはしない
 */

export interface MergeResult<T extends SyncRecord = SyncRecord> {
  /** クラウドにも端末にも置く中身 */
  record: T;
  /** 負けたノートの本文の控え（なければ null） */
  copy: Note | null;
}

/** 同期するテーブルの記録の型 */
interface TableTypes {
  tasks: Task;
  statuses: StatusDef;
  tags: Tag;
  projects: Project;
  notes: Note;
  noteFolders: NoteFolder;
  events: CalendarEvent;
  calendarSettings: CalendarSettings;
  calendarLists: CalendarList;
  noteFiles: NoteFile;
  noteTemplates: NoteTemplate;
}

type KeyOf<T> = Extract<keyof T, string>;
/** 値が V の項目の名前（null や「ないこともある」項目は除く） */
type KeyOfType<T, V> = { [K in KeyOf<T>]-?: T[K] extends V ? K : never }[KeyOf<T>];

/** 混ぜ方。ここに書かない項目は、1 つずつ比べる */
interface TableRule<T> {
  /** ばらばらに混ぜると約束が壊れるので、まとめて比べ、まとめて選ぶ項目 */
  groups?: readonly (readonly KeyOf<T>[])[];
  /** 順序に意味のない集まり。足したものと外したものを、両方とも効かせる */
  lists?: readonly KeyOfType<T, readonly unknown[]>[];
  /** 集まりを、いつも小さい順に並べて保存しているか */
  sortLists?: boolean;
  /** 両方で変えたら、つないで残す文章 */
  memos?: readonly KeyOfType<T, string>[];
}

const COLOR_GROUP = ['color', 'colorFollows'] as const;
/** 完了にした時刻は、ステータスの種類と合っていないといけない */
const COMPLETION_GROUP = ['statusId', 'completedAt'] as const;

const RULES: { readonly [N in SyncTable]: TableRule<TableTypes[N]> } = {
  tasks: {
    groups: [
      // 時刻・繰り返しは日付があるときだけ、「まだ決めていない印」は期日がないときだけ付けられる
      [
        'dueDate',
        'dueTime',
        'startDate',
        'startTime',
        'recurrence',
        'dateRule',
        'undecidedAt',
        'askOn',
      ],
      COMPLETION_GROUP,
      COLOR_GROUP,
    ],
    lists: ['tagIds'],
    memos: ['body'],
  },
  statuses: {},
  tags: {},
  projects: {},
  // 本文は、負けた方を控えのノートにする（conflictCopy）
  notes: { groups: [['folderId', 'parentId']], lists: ['taskIds'] },
  noteFolders: {},
  events: {
    groups: [
      // 終わりは始まりより後、など
      [
        'allDay',
        'startDate',
        'startTime',
        'endDate',
        'endTime',
        'recurrence',
        'recurrenceUntil',
        'dateRule',
      ],
      COLOR_GROUP,
    ],
    memos: ['memo'],
  },
  calendarSettings: { lists: ['offWeekdays', 'holidays', 'workdays'], sortLists: true },
  calendarLists: {},
  // 種類・大きさは、中身と合っていないといけない
  noteFiles: { groups: [['mime', 'size', 'width', 'height', 'dataUrl']] },
  noteTemplates: {},
};

/** 項目名を文字列として扱うときの、混ぜ方の形 */
interface AnyRule {
  groups?: readonly (readonly string[])[];
  lists?: readonly string[];
  sortLists?: boolean;
  memos?: readonly string[];
}

/** 記録の中身。新しい版の端末が足した、知らない項目もそのまま運ぶ */
type Fields = Record<string, unknown>;

/** 比べて選ぶのではなく、別に決める項目 */
const FIXED_KEYS: ReadonlySet<string> = new Set(['id', 'createdAt', 'updatedAt']);

const MEMO_SEPARATOR = '―― 別の端末で書いた分 ――';

function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 深い比較。キーの順と、undefined の項目は無視する */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (isList(a) && isList(b)) {
    return a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  }
  if (isFields(a) && isFields(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) =>
      sameValue(a[key], b[key]),
    );
  }
  return false;
}

/** 2 つの記録の中身が同じか（キーの順と undefined の項目は無視する） */
export function sameRecord(a: SyncRecord | undefined, b: SyncRecord | undefined): boolean {
  return sameValue(a, b);
}

/** あとから足した項目は「ない」と null・false・空が同じ意味なので、保存し直しただけなら変えたとみなさない */
function sameField(a: unknown, b: unknown): boolean {
  const known = (value: unknown) =>
    value === undefined || value === false || value === '' ? null : value;
  return sameValue(known(a), known(b));
}

function sameFields(keys: readonly string[], a: Fields, b: Fields): boolean {
  return keys.every((key) => sameField(a[key], b[key]));
}

function timeOf(record: SyncRecord): number | null {
  const time = Date.parse(record.updatedAt ?? '');
  return Number.isNaN(time) ? null : time;
}

/** 同じ項目を違う値に変えたとき、端末の方を残すか。日時が同じ・ないなら端末の方 */
function localWins(local: SyncRecord, cloud: SyncRecord): boolean {
  const localTime = timeOf(local);
  const cloudTime = timeOf(cloud);
  return localTime === null || cloudTime === null || localTime >= cloudTime;
}

/** 集まりの中で、同じものとみなす印。会社の休みは日付、ほかは値そのもの */
function itemKey(item: unknown): string {
  return isFields(item) && typeof item.date === 'string' ? item.date : JSON.stringify(item);
}

function itemsByKey(value: unknown): Map<string, unknown> {
  const items = new Map<string, unknown>();
  if (!isList(value)) return items;
  for (const item of value) {
    const key = itemKey(item);
    if (!items.has(key)) items.set(key, item);
  }
  return items;
}

/** 足したものと外したものを、両方とも効かせる。並びは winner のものが先 */
function mergeLists(base: unknown, winner: unknown, loser: unknown, sort: boolean): unknown[] {
  const before = itemsByKey(base);
  const won = itemsByKey(winner);
  const lost = itemsByKey(loser);
  const result = new Map<string, unknown>();
  for (const key of new Set([...won.keys(), ...lost.keys()])) {
    const item = sameValue(won.get(key), before.get(key)) ? lost.get(key) : won.get(key);
    if (item !== undefined) result.set(key, item);
  }
  const entries = [...result];
  if (sort) entries.sort(([a], [b]) => (a < b ? -1 : 1));
  return entries.map(([, item]) => item);
}

/** 2 つの文章をつなぐ。片方がもう片方を含むなら、長い方だけにする */
function joinMemos(newer: string, older: string): string {
  if (newer.includes(older.trim())) return newer;
  if (older.includes(newer.trim())) return older;
  return `${newer.trimEnd()}\n\n${MEMO_SEPARATOR}\n\n${older.trimStart()}`;
}

function hasRepeat(task: Fields): boolean {
  return task.recurrence != null || task.dateRule != null;
}

/**
 * 繰り返しのタスクは、完了にすると次回分へ、完了を取り消すと元のタスクへ、繰り返しのルールが移る。
 * 日付と完了を別々の端末から選んでも、ルールが両方に残ったり、どちらからも消えたりしないよう、完了にそろえる
 */
function followCompletion(merged: Fields, base: Fields, completion: Fields): void {
  const toggled = (completion.completedAt == null) !== (base.completedAt == null);
  if (!toggled || hasRepeat(completion) === hasRepeat(base)) return;
  // 期日のないタスクは繰り返せない
  const hasDue = merged.dueDate != null;
  merged.recurrence = hasDue ? (completion.recurrence ?? null) : null;
  merged.dateRule = hasDue ? (completion.dateRule ?? null) : null;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function idOf(value: unknown): ID | null {
  return typeof value === 'string' ? value : null;
}

/** 本文に何も書いていないか（空の段落と改行だけのものを含む） */
function isBlankBody(body: string): boolean {
  return body.replace(/<\/?(?:p|br)(?:\s[^>]*)?\/?>|&nbsp;|\s/g, '') === '';
}

/** 空白と、どの行をタスクにしたかの印だけの違いは、同じ本文とみなす */
function sameBody(a: string, b: string): boolean {
  const known = (body: string) => withoutTaskIds(body).replace(/&nbsp;|\s/g, '');
  return known(a) === known(b);
}

/** 負けた本文を残すノート。残すほどのものがなければ null */
function conflictCopy(
  id: ID,
  merged: Fields,
  base: Fields,
  loser: Fields,
  options: { copyId: string; now: string },
): Note | null {
  const body = textOf(loser.body);
  if (isBlankBody(body) || sameBody(body, textOf(merged.body))) return null;
  // 負けた方で題名も変えていたら、その題名を残す
  const title = sameField(loser.title, base.title) ? merged.title : loser.title;
  return {
    id: options.copyId,
    title: conflictCopyTitle(textOf(title)),
    body: withoutTaskIds(body),
    folderId: idOf(merged.folderId),
    taskIds: [],
    createdAt: options.now,
    updatedAt: options.now,
    // 元のページがゴミ箱なら、親もゴミ箱のことがある。ページのままだとどこにも出ないので、ふつうのノートにする
    parentId: merged.deletedAt == null ? idOf(merged.parentId) : null,
    pinned: false,
    deletedAt: null,
    conflictOf: id,
  };
}

/**
 * 端末とクラウドの両方で変えた記録を混ぜる。片方だけが変えた項目は、両方とも生かす。
 * 同じ項目を違う値に変えたときは updatedAt の新しい方。ただし、メモはつなぎ、ノートの本文は負けた方を控えにする
 */
export function mergeRecords(
  name: SyncTable,
  base: SyncRecord,
  local: SyncRecord,
  cloud: SyncRecord,
  options: { copyId: string; now: string },
): MergeResult {
  if (sameRecord(local, cloud) || sameRecord(cloud, base)) return { record: local, copy: null };
  if (sameRecord(local, base)) return { record: cloud, copy: null };

  const rule: AnyRule = RULES[name];
  const before: Fields = { ...base };
  const keepLocal = localWins(local, cloud);
  const newer = keepLocal ? local : cloud;
  const older = keepLocal ? cloud : local;
  const winner: Fields = { ...newer };
  const loser: Fields = { ...older };

  /** その項目（組）を選ぶ側：片方だけが変えたらその側、両方なら新しい方 */
  const pick = (keys: readonly string[]): Fields =>
    sameFields(keys, winner, before) && !sameFields(keys, loser, before) ? loser : winner;
  /** 両方が違う値に変えたか */
  const conflicts = (key: string): boolean =>
    !sameField(winner[key], before[key]) &&
    !sameField(loser[key], before[key]) &&
    !sameField(winner[key], loser[key]);

  const groups = rule.groups ?? [];
  const grouped = new Set(groups.flat());
  const single = new Set(
    [before, winner, loser]
      .flatMap((fields) => Object.keys(fields))
      .filter((key) => !grouped.has(key) && !FIXED_KEYS.has(key)),
  );
  const merged: Fields = {};
  for (const keys of [...groups, ...[...single].map((key) => [key])]) {
    const source = pick(keys);
    for (const key of keys) if (source[key] !== undefined) merged[key] = source[key];
  }

  for (const key of rule.lists ?? []) {
    if (!conflicts(key)) continue;
    merged[key] = mergeLists(before[key], winner[key], loser[key], rule.sortLists === true);
  }
  for (const key of rule.memos ?? []) {
    if (conflicts(key)) merged[key] = joinMemos(textOf(winner[key]), textOf(loser[key]));
  }
  if (name === 'tasks') followCompletion(merged, before, pick(COMPLETION_GROUP));

  const createdAt = before.createdAt ?? winner.createdAt;
  if (createdAt !== undefined) merged.createdAt = createdAt;
  const updatedAt = newer.updatedAt ?? older.updatedAt;
  if (updatedAt !== undefined) merged.updatedAt = updatedAt;

  const record: SyncRecord = { id: base.id };
  Object.assign(record, merged);
  const copy =
    name === 'notes' && conflicts('body')
      ? conflictCopy(base.id, merged, before, loser, options)
      : null;
  return { record, copy };
}
