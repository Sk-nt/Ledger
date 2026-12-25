/**
 * データ層のインターフェース。
 * UI や状態管理はここで定義した型だけを使い、保存先（IndexedDB / 将来のクラウド）を意識しない。
 */
import type { SnapshotInfo, SnapshotReason } from '../domain/snapshots';
import type { NewTaskInput, TaskPatch } from '../domain/task';
import type {
  CalendarEvent,
  CalendarList,
  CalendarSettings,
  DateRule,
  ColorToken,
  ColorValue,
  DateOnly,
  ID,
  Note,
  NoteFile,
  NoteFolder,
  NoteTemplate,
  Project,
  Recurrence,
  StatusCategory,
  StatusDef,
  Tag,
  Task,
  TimeOfDay,
} from '../domain/types';

export type Unsubscribe = () => void;
export type Listener<T> = (value: T) => void;
export type ErrorListener = (error: unknown) => void;

export interface TaskRepository {
  /** ゴミ箱に入っていないタスク（order 順）。Inbox で、まだ決めていないものは含まない */
  list(): Promise<Task[]>;
  /** Inbox で書いて、いつやるかをまだ決めていないもの（書いた順） */
  listUndecided(): Promise<Task[]>;
  /** ゴミ箱のタスク（削除が新しい順） */
  listDeleted(): Promise<Task[]>;
  get(id: ID): Promise<Task | undefined>;
  create(input: NewTaskInput): Promise<Task>;
  update(id: ID, patch: TaskPatch): Promise<Task>;
  /** ゴミ箱に入れる。サブタスクも一緒に入れ、入れたタスクの ID を返す（元に戻すときに使う） */
  softDelete(id: ID): Promise<ID[]>;
  /**
   * いくつかのタスクを 1 回でゴミ箱に入れる（2026-12-21。完了したタスクをまとめて消すとき）。
   * サブタスクも一緒に入れ、入れたタスクの ID を返す。もうゴミ箱にあるものは飛ばす
   */
  softDeleteMany(ids: readonly ID[]): Promise<ID[]>;
  /** ゴミ箱から戻す。親がゴミ箱にあれば親もたどって戻し、戻した ID を返す */
  restore(ids: readonly ID[]): Promise<ID[]>;
  /** 指定日時より前にゴミ箱に入れたタスクを完全に削除し、件数を返す */
  purgeDeleted(deletedBefore: Date): Promise<number>;
  /**
   * ゴミ箱のタスクを完全に削除し、件数を返す。ゴミ箱にあるサブタスクも一緒に消す。
   * ゴミ箱に入っていないタスクは消さない
   */
  purge(ids: readonly ID[]): Promise<number>;
  /** ゴミ箱に入っていないタスクの変化を購読する（まだ決めていないものは含まない） */
  subscribe(listener: Listener<Task[]>, onError?: ErrorListener): Unsubscribe;
  /** Inbox で、まだ決めていないものの変化を購読する */
  subscribeUndecided(listener: Listener<Task[]>, onError?: ErrorListener): Unsubscribe;
  /** ゴミ箱のタスク（削除が新しい順）の変化を購読する */
  subscribeDeleted(listener: Listener<Task[]>, onError?: ErrorListener): Unsubscribe;
}

export interface StatusInput {
  name: string;
  color: ColorToken;
  category: StatusCategory;
}
export type StatusPatch = Partial<StatusInput & { order: number }>;

export interface StatusRepository {
  list(): Promise<StatusDef[]>;
  create(input: StatusInput): Promise<StatusDef>;
  update(id: ID, patch: StatusPatch): Promise<StatusDef>;
  /**
   * 削除する。そのステータスのタスクは replacementId のステータスに移す。
   * 最後の 1 つと、種類が「完了」の最後の 1 つは削除できない
   */
  remove(id: ID, replacementId: ID): Promise<void>;
  subscribe(listener: Listener<StatusDef[]>, onError?: ErrorListener): Unsubscribe;
}

export interface TagInput {
  name: string;
  color: ColorToken;
}
export type TagPatch = Partial<TagInput>;

export interface TagRepository {
  /** 名前順 */
  list(): Promise<Tag[]>;
  create(input: TagInput): Promise<Tag>;
  update(id: ID, patch: TagPatch): Promise<Tag>;
  /** 削除する。タスクに付いていたこのタグも外す */
  remove(id: ID): Promise<void>;
  subscribe(listener: Listener<Tag[]>, onError?: ErrorListener): Unsubscribe;
}

export interface ProjectInput {
  name: string;
  color: ColorToken;
  icon: string;
}
export type ProjectPatch = Partial<ProjectInput & { archived: boolean; order: number }>;

export interface ProjectRepository {
  list(): Promise<Project[]>;
  create(input: ProjectInput): Promise<Project>;
  update(id: ID, patch: ProjectPatch): Promise<Project>;
  /** 削除する。タスクからこのプロジェクトの指定を外す（タスク自体は消さない） */
  remove(id: ID): Promise<void>;
  subscribe(listener: Listener<Project[]>, onError?: ErrorListener): Unsubscribe;
}

/** バックアップに含める全データ（ゴミ箱のタスクも含む） */
export interface NoteFolderInput {
  name: string;
  parentId: ID | null;
}
export type NoteFolderPatch = Partial<{ name: string; order: number }>;

export interface NoteFolderRepository {
  list(): Promise<NoteFolder[]>;
  create(input: NoteFolderInput): Promise<NoteFolder>;
  update(id: ID, patch: NoteFolderPatch): Promise<NoteFolder>;
  /** フォルダと、その中のフォルダを消す。中のノートは消したフォルダの親（最上位ならフォルダなし）へ移す */
  remove(id: ID): Promise<void>;
  subscribe(listener: Listener<NoteFolder[]>, onError?: ErrorListener): Unsubscribe;
}

export interface NoteInput {
  title?: string;
  body?: string;
  folderId?: ID | null;
  taskIds?: ID[];
  /** ページとして作るときの親のノート */
  parentId?: ID | null;
  /** 2 台で直したときの、もう一方の控えとして作るときの元のノート */
  conflictOf?: ID | null;
}
export type NotePatch = Partial<{
  title: string;
  body: string;
  folderId: ID | null;
  taskIds: ID[];
  pinned: boolean;
  /** ページを別のノートへ移す（2026-12-18。親はふつうのノートだけ。ページを持つノートはページにできない） */
  parentId: ID | null;
  /** 控えを、ふつうのノートにする（null） */
  conflictOf: ID | null;
}>;

export interface NoteRepository {
  /** ピン留めしたものが先、その中は更新が新しい順 */
  list(): Promise<Note[]>;
  get(id: ID): Promise<Note | undefined>;
  create(input: NoteInput): Promise<Note>;
  update(id: ID, patch: NotePatch): Promise<Note>;
  /**
   * ノートと、その中のページをゴミ箱に入れる（2026-12-18 から。写真・PDF は残し、完全に削除するときに消す）。
   * すぐの「元に戻す」のための、入れる前の中身を返す
   */
  remove(id: ID): Promise<RemovedNotes>;
  /** タイトルも本文もページもないノートなら、ゴミ箱に入れずに消す。消したかどうかを返す */
  removeIfEmpty(id: ID): Promise<boolean>;
  /** 消したノートを、そのままの中身（ID・日時も）で戻す（「元に戻す」） */
  restore(removed: RemovedNotes): Promise<void>;
  /** まとめて作る。1 つのトランザクションで、1 件でも失敗したら何も作らない */
  createMany(inputs: readonly NoteInput[]): Promise<Note[]>;
  /** まとめて変える（移すときなど）。1 件でも失敗したら何も変えない */
  updateMany(changes: readonly NoteChange[]): Promise<Note[]>;
  /**
   * 2 つのノートの本文を入れ替える（2026-12-25。控えの内容を使うとき）。今の本文を読むところから保存までを
   * 1 つのトランザクションで行う。どちらかがないかゴミ箱にあれば、何も変えない
   */
  swapBodies(id: ID, otherId: ID): Promise<void>;
  /**
   * ノートとそのページを、ids の順に並べる（2026-12-25）。先頭がメインページになる。
   * 先頭が今のメインページと違えば入れ替え、フォルダとピン留めを引き継ぐ（前のメインページはページになる）
   */
  arrangePages(ids: readonly ID[]): Promise<void>;
  /** まとめてゴミ箱に入れる。1 件でも失敗したら何も入れない。restore で全部戻せる */
  removeMany(ids: readonly ID[]): Promise<RemovedNotes>;
  subscribe(listener: Listener<Note[]>, onError?: ErrorListener): Unsubscribe;
  /** ゴミ箱のノート（ページも。入れた日時が新しい順） */
  listDeleted(): Promise<Note[]>;
  subscribeDeleted(listener: Listener<Note[]>, onError?: ErrorListener): Unsubscribe;
  /** ゴミ箱から戻す。一緒にゴミ箱に入ったページと、ゴミ箱にある親のノートも戻す */
  restoreDeleted(ids: readonly ID[]): Promise<void>;
  /** ゴミ箱のノートを、ページ・写真・PDF ごと完全に削除する。消したノートの数を返す */
  purge(ids: readonly ID[]): Promise<number>;
  /** この日時より前にゴミ箱に入れたノートを完全に削除する（起動のたび） */
  purgeDeleted(deletedBefore: Date): Promise<number>;
}

/** updateMany に渡す、1 件ぶんの変更 */
export interface NoteChange {
  id: ID;
  patch: NotePatch;
}

/** 消したノート（ページを含む）と、その写真・PDF */
export interface RemovedNotes {
  notes: Note[];
  files: NoteFile[];
  localFiles: NoteFile[];
}

export type NoteFileInput = Pick<
  NoteFile,
  'name' | 'mime' | 'size' | 'width' | 'height' | 'dataUrl'
>;

/** 保存した写真・PDF と、この端末だけのものか */
export interface StoredNoteFile {
  file: NoteFile;
  local: boolean;
}

/** ノートの写真・PDF */
export interface NoteFileRepository {
  /** local が true なら、この端末だけに保存する（同期しない） */
  add(noteId: ID, input: NoteFileInput, local: boolean): Promise<NoteFile>;
  /** 同期する方・この端末だけの方の両方から探す */
  get(id: ID): Promise<StoredNoteFile | undefined>;
  /** 1 件を見張る（ほかの端末から届いたら表示を変える）。見つからなければ undefined */
  subscribeOne(
    id: ID,
    listener: Listener<StoredNoteFile | undefined>,
    onError?: ErrorListener,
  ): Unsubscribe;
}

/** ノートのテンプレート */
export interface NoteTemplateRepository {
  /** 名前順 */
  list(): Promise<NoteTemplate[]>;
  create(input: { name: string; body: string }): Promise<NoteTemplate>;
  rename(id: ID, name: string): Promise<NoteTemplate>;
  remove(id: ID): Promise<void>;
  /** 消したテンプレートを、そのままの中身で戻す（「元に戻す」） */
  restore(template: NoteTemplate): Promise<void>;
  subscribe(listener: Listener<NoteTemplate[]>, onError?: ErrorListener): Unsubscribe;
}

export interface CalendarEventInput {
  title?: string;
  allDay?: boolean;
  startDate: DateOnly;
  startTime?: TimeOfDay;
  endDate?: DateOnly;
  endTime?: TimeOfDay;
  /** 省略すると自動（予定ごとに決まった色） */
  color?: ColorValue | null;
  listId?: ID | null;
  location?: string;
  memo?: string;
  recurrence?: Recurrence | null;
  recurrenceUntil?: DateOnly | null;
  dateRule?: DateRule | null;
  /** 一緒に作った予定の組（「ほかの日にも作成」） */
  groupId?: ID | null;
  url?: string;
  /** リマインド（省略すると設定の既定） */
  reminders?: number[] | null;
}
export type CalendarEventPatch = Partial<
  Omit<CalendarEvent, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>
>;

export interface CalendarEventRepository {
  /** 開始の早い順（ゴミ箱のものは含まない） */
  list(): Promise<CalendarEvent[]>;
  get(id: ID): Promise<CalendarEvent | undefined>;
  create(input: CalendarEventInput): Promise<CalendarEvent>;
  update(id: ID, patch: CalendarEventPatch): Promise<CalendarEvent>;
  /** すぐに消す（作った直後の「元に戻す」用。利用者が消すときは softDelete） */
  remove(id: ID): Promise<void>;
  /** ゴミ箱に入れる（2026-12-25 から）。まとめて 1 回の書き込みで行う */
  softDelete(ids: readonly ID[]): Promise<void>;
  /** ゴミ箱から戻す */
  restore(ids: readonly ID[]): Promise<void>;
  subscribe(listener: Listener<CalendarEvent[]>, onError?: ErrorListener): Unsubscribe;
  /** ゴミ箱の予定（入れた日時が新しい順） */
  listDeleted(): Promise<CalendarEvent[]>;
  subscribeDeleted(listener: Listener<CalendarEvent[]>, onError?: ErrorListener): Unsubscribe;
  /** ゴミ箱の予定を完全に削除する。消した数を返す */
  purge(ids: readonly ID[]): Promise<number>;
  /** この日時より前にゴミ箱に入れた予定を完全に削除する（起動のたび） */
  purgeDeleted(deletedBefore: Date): Promise<number>;
}

export interface CalendarListInput {
  name: string;
  color: ColorToken;
}
export type CalendarListPatch = Partial<Pick<CalendarList, 'name' | 'color' | 'order'>>;

/** カレンダーのリスト（メインは保存していなくても必ずある） */
export interface CalendarListRepository {
  /** 並び順。先頭はメイン */
  list(): Promise<CalendarList[]>;
  create(input: CalendarListInput): Promise<CalendarList>;
  update(id: ID, patch: CalendarListPatch): Promise<CalendarList>;
  /** メインは消せない。中の予定・タスクはメインへ移す */
  remove(id: ID): Promise<void>;
  subscribe(listener: Listener<CalendarList[]>, onError?: ErrorListener): Unsubscribe;
}

export type CalendarSettingsPatch = Partial<Omit<CalendarSettings, 'id' | 'updatedAt'>>;

/** 営業日・休みの設定（1 件だけ。まだ保存していなければ、はじめの設定） */
export interface CalendarSettingsRepository {
  get(): Promise<CalendarSettings>;
  update(patch: CalendarSettingsPatch): Promise<CalendarSettings>;
  subscribe(listener: Listener<CalendarSettings>, onError?: ErrorListener): Unsubscribe;
}

export interface BackupData {
  tasks: Task[];
  statuses: StatusDef[];
  tags: Tag[];
  projects: Project[];
  notes: Note[];
  noteFolders: NoteFolder[];
  events: CalendarEvent[];
  calendarSettings: CalendarSettings[];
  calendarLists: CalendarList[];
  noteFiles: NoteFile[];
  localNoteFiles: NoteFile[];
  noteTemplates: NoteTemplate[];
}

export interface BackupRepository {
  /** 全データを取り出す */
  exportAll(): Promise<BackupData>;
  /** 全データを data で置き換える。途中で失敗したら何も変えない */
  replaceAll(data: BackupData): Promise<void>;
}

/** 色をそろえる前の、1 件分の色 */
export interface SavedColor {
  table: 'tasks' | 'events';
  id: ID;
  color: ColorValue | null;
  colorFollows: boolean;
}

export interface ColorRepository {
  /** 今あるタスク・予定をすべて、置き場所（プロジェクト・リスト）の色に合わせる。変えたものの前の色を返す */
  followAll(): Promise<SavedColor[]>;
  /** followAll の前の色に戻す（そのあとに選び直した色は残す） */
  restore(colors: readonly SavedColor[]): Promise<void>;
}

/** 自動の控え（別のデータベースに置き、同期はしない。2026-12-25） */
export interface SnapshotRepository {
  /** 新しい順 */
  list(): Promise<SnapshotInfo[]>;
  /** 今日の分をまだ取っていなければ取る。取ったら true */
  takeDaily(): Promise<boolean>;
  /** 今のデータの控えを取る（大きく入れ替わる操作の直前） */
  take(reason: SnapshotReason): Promise<void>;
  /** 渡したデータを控えとして残す（初めての同期で、残さなかった方） */
  keep(reason: SnapshotReason, data: Omit<BackupData, 'localNoteFiles'>): Promise<void>;
  /** 控えの中身を、今のデータ構造にして取り出す。lostFiles は、もう残っていない写真・PDF の数 */
  load(id: ID): Promise<{ data: BackupData; lostFiles: number }>;
  subscribe(listener: Listener<SnapshotInfo[]>, onError?: ErrorListener): Unsubscribe;
}

export interface Repositories {
  snapshots: SnapshotRepository;
  backup: BackupRepository;
  colors: ColorRepository;
  tasks: TaskRepository;
  statuses: StatusRepository;
  tags: TagRepository;
  projects: ProjectRepository;
  notes: NoteRepository;
  noteFolders: NoteFolderRepository;
  events: CalendarEventRepository;
  calendarSettings: CalendarSettingsRepository;
  calendarLists: CalendarListRepository;
  noteFiles: NoteFileRepository;
  noteTemplates: NoteTemplateRepository;
}
