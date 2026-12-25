import type { ID } from '../lib/id';

export type { ID };

/** 日付のみ（'YYYY-MM-DD'） */
export type DateOnly = string;
/** 時刻（'HH:mm'）。その土地の時刻のまま保存し、UTC には変換しない */
export type TimeOfDay = string;
/** 日時（ISO 8601）。作成・更新・完了・削除の記録に使う */
export type Timestamp = string;

export const STATUS_CATEGORIES = ['todo', 'in_progress', 'done', 'on_hold'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

/** 色は HEX ではなく名前で保存し、テーマ（ライト／ダーク）ごとに実際の色へ変換する */
export const COLOR_TOKENS = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
  'brown',
  'black',
  'gray',
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];
/** 利用者がスライダーで細かく決めた色（#rrggbb の小文字）。タスク・予定の帯だけで使う（2026-12-21） */
export type CustomColor = `#${string}`;
/** タスク・予定の帯の色：名前の色か、細かく決めた色 */
export type ColorValue = ColorToken | CustomColor;

export const RECURRENCE_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;

/** 曜日（0 = 日曜日 … 6 = 土曜日） */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** 毎月の繰り返しで「第 n ◯曜日」を使うときの n（-1 = 最終） */
export type WeekOfMonth = 1 | 2 | 3 | 4 | -1;

/**
 * 繰り返しのルール。次回の期日は、元の期日を基準に計算する。
 * interval は「n 日ごと」「n 週ごと」の n（1 以上）
 */
export type Recurrence =
  | { frequency: 'daily'; interval: number }
  | { frequency: 'weekly'; interval: number; weekdays: Weekday[] }
  | { frequency: 'monthly'; interval: number; by: 'day'; day: number }
  | {
      frequency: 'monthly';
      interval: number;
      by: 'weekday';
      week: WeekOfMonth;
      weekday: Weekday;
    }
  | { frequency: 'yearly'; interval: number; month: number; day: number };

export interface Task {
  id: ID;
  title: string;
  statusId: ID;
  /** null = 未設定 */
  dueDate: DateOnly | null;
  /** dueDate があるときだけ設定できる */
  dueTime: TimeOfDay | null;
  startDate: DateOnly | null;
  /** startDate があるときだけ設定できる */
  startTime: TimeOfDay | null;
  tagIds: ID[];
  projectId: ID | null;
  /** サブタスクの親（最大 20 階層） */
  parentId: ID | null;
  /** Markdown のメモ */
  body: string;
  /** 並び順（小さいほど前） */
  order: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  /** カテゴリが「完了」のステータスになった時刻 */
  completedAt: Timestamp | null;
  /** ゴミ箱に入れた時刻（null = ゴミ箱に入っていない） */
  deletedAt: Timestamp | null;
  /** 繰り返しのルール（期日があるときだけ設定できる）。完了すると次回分へ引き継ぐ */
  recurrence: Recurrence | null;
  /**
   * 日付のルール（5 のつく日・営業日・式など。2026-12-21 に予定と同じものをタスクにも足した）。
   * あれば recurrence の代わりにこれで次回の期日を決める。ないか null ならなし
   */
  dateRule?: DateRule | null;
  /** 繰り返しで作られたときの、元（前回）のタスク */
  recurrenceSourceId: ID | null;
  /**
   * Drop の画面で書いて、いつやるかをまだ決めていない印（2026-12-23）。書いた時刻を入れ、決めたら null。
   * 値がある間は、Drop の画面だけに出す。期日を付けると自動で外れる
   */
  undecidedAt?: Timestamp | null;
  /**
   * Inbox で「1 週間後に聞く」を選んだものを、次に聞く日（2026-12-25）。その日までは「あとで聞く」に置く。
   * undecidedAt があるときだけ使う（決めたら一緒に外れる）
   */
  askOn?: DateOnly | null;
  /** 以前の仕分けの機能の印（2026-12-17 に機能をなくした。データの互換のために残し、画面では使わない） */
  inbox: boolean;
  /** タスクだけの色。null は、置き場所（プロジェクト）の色 */
  color: ColorValue | null;
  /**
   * 色を置き場所（プロジェクト）の色に合わせる印（2026-12-25 に追加）。
   * 色が null で、これもないものは、前からある「自動」の色（ID ごとの色）のまま
   */
  colorFollows?: boolean;
  /** カレンダーのリスト（2026-12-16 に追加。ないか null ならメイン） */
  calendarListId?: ID | null;
  /**
   * リマインド：期限の何分前に知らせるか（2026-12-21 に追加）。
   * ないか null なら設定の既定で知らせ、[] なら知らせない
   */
  reminders?: number[] | null;
}

export interface StatusDef {
  id: ID;
  name: string;
  color: ColorToken;
  /** 完了・期限切れなどの判定はカテゴリで行う（名前を変えてもロジックが壊れない） */
  category: StatusCategory;
  order: number;
}

export interface Tag {
  id: ID;
  name: string;
  color: ColorToken;
}

export interface Project {
  id: ID;
  name: string;
  color: ColorToken;
  /** 絵文字 1 文字 */
  icon: string;
  archived: boolean;
  order: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** ノートを入れるフォルダ。フォルダの中にフォルダを入れられる（parentId が null なら最上位） */
export interface NoteFolder {
  id: ID;
  name: string;
  parentId: ID | null;
  order: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** ノート：タイトルと Markdown の本文。フォルダに入れず（folderId が null）にも置ける */
export interface Note {
  id: ID;
  title: string;
  body: string;
  folderId: ID | null;
  /** 紐づけたタスク。タスクの詳細パネルにも「関連ノート」として出る */
  taskIds: ID[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
  /**
   * ページの親のノート（2026-12-16 に追加）。ないか null なら、ふつうのノート。
   * ページはノートの一覧・フォルダには出さず、親のノートの「ページ」から開く（ページの下にページは作らない）
   */
  parentId?: ID | null;
  /**
   * ページの並び順（2026-12-25 に追加）。並び替えたことのないページにはなく、作った順で後ろに並べる
   */
  pageOrder?: number | null;
  /** ピン留め（2026-12-17 に追加）。true なら一覧の先頭に出す。ないものは false と同じ */
  pinned?: boolean;
  /**
   * ゴミ箱に入れた日時（2026-12-18 に追加）。ないか null なら、ふつうのノート。
   * ゴミ箱のノートは一覧・検索・関連ノートに出さず、30 日たつと完全に削除する
   */
  deletedAt?: Timestamp | null;
  /**
   * 2 台で同じ本文を直したときの、もう一方の控えなら、元のノート（2026-12-25 に追加）。
   * 前のデータにはない。ないか null なら、ふつうのノート
   */
  conflictOf?: ID | null;
}

/**
 * ノートに入れた写真・PDF。中身は data URL（base64）で持つ。
 * 写真は縮めて、PDF は小さいものだけ、noteFiles 表に入れてほかの端末と同期する。
 * 同期の上限より大きい PDF は localNoteFiles 表（この端末だけ）に入れる
 */
export interface NoteFile {
  id: ID;
  noteId: ID;
  /** 元のファイル名 */
  name: string;
  /** 中身の種類（image/webp、application/pdf など） */
  mime: string;
  /** 保存した中身の大きさ（バイト） */
  size: number;
  /** 写真の幅・高さ（px）。PDF は null */
  width: number | null;
  height: number | null;
  dataUrl: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** ノートのテンプレート（2026-12-24 に追加）。本文と同じ HTML で持ち、写真・PDF は入れない */
export interface NoteTemplate {
  id: ID;
  name: string;
  body: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * カレンダーの予定。終日なら時刻は使わない（入っていても無視する）。
 * 繰り返しは開始日から数え、recurrenceUntil の日まで（null は終わりなし）。
 * 繰り返しの予定を変える・消すときは、全部の回をまとめて扱う
 */
export interface CalendarEvent {
  id: ID;
  title: string;
  allDay: boolean;
  startDate: DateOnly;
  startTime: TimeOfDay;
  endDate: DateOnly;
  endTime: TimeOfDay;
  /** 予定だけの色。null は、置き場所（カレンダーのリスト）の色 */
  color: ColorValue | null;
  /**
   * 色を置き場所（カレンダーのリスト）の色に合わせる印（2026-12-25 に追加）。
   * 色が null で、これもないものは、前からある「自動」の色（ID ごとの色）のまま
   */
  colorFollows?: boolean;
  /** カレンダーのリスト（2026-12-16 に追加。ないか null ならメイン） */
  listId?: ID | null;
  location: string;
  /** 予定の URL（2026-12-21 に追加。ないか空ならなし） */
  url?: string;
  memo: string;
  recurrence: Recurrence | null;
  recurrenceUntil: DateOnly | null;
  /**
   * 日付のルール（5 のつく日・営業日・式など）。あれば recurrence の代わりにこれで回の日付を決める。
   * 2026-12-16 に足したので、前のデータにはない（ないときは null と同じ）
   */
  dateRule?: DateRule | null;
  /**
   * 「ほかの日にも作成」で一緒に作った予定の組（2026-12-18 に追加。同じ値の予定どうしがつながる）。
   * 消すときに、この予定だけか、組の全部かを選べる。ないか null なら組はない
   */
  groupId?: ID | null;
  /**
   * リマインド：開始の何分前に知らせるか（2026-12-21 に追加。終日は「終日の通知の時刻」から）。
   * ないか null なら設定の既定で知らせ、[] なら知らせない
   */
  reminders?: number[] | null;
  /** ゴミ箱に入れた日時（2026-12-25 に追加。ないか null なら入っていない） */
  deletedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** カレンダーのリスト（仕事・プライベートなど。カレンダーで表示を切り替える） */
export interface CalendarList {
  id: ID;
  name: string;
  color: ColorToken;
  /** 並び順（小さいほど前） */
  order: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** 回の日付が休み（営業日でない日）に当たったとき：そのまま・前の営業日・次の営業日・その回はなし */
export type HolidayShift = 'none' | 'before' | 'after' | 'skip';
export const HOLIDAY_SHIFTS = ['none', 'before', 'after', 'skip'] as const;

/** 予定の日付のルール */
export type DateRule =
  /** 毎月の決まった日（1〜31。32 は月末） */
  | { kind: 'monthDays'; days: number[]; shift: HolidayShift }
  /** 営業日すべて */
  | { kind: 'workdays' }
  /** 毎月 第 n 営業日（n が負なら月末から数える。-1 は最終営業日） */
  | { kind: 'nthWorkday'; n: number }
  /** 式に当てはまる日（スプレッドシートの形。「=MOD(DAY(D),10)=5」など。前の形は読むときに書き直す） */
  | { kind: 'formula'; expression: string; shift: HolidayShift };

/** 会社などの休み（祝日のほかに休む日） */
export interface CustomHoliday {
  date: DateOnly;
  name: string;
}

/** 営業日・休みの設定（1 件だけ。id は CALENDAR_SETTINGS_ID） */
export interface CalendarSettings {
  id: ID;
  /** 休みの曜日（0＝日〜6＝土） */
  offWeekdays: number[];
  /** 日本の祝日を休みにするか */
  useNationalHolidays: boolean;
  /** 会社などの休み */
  holidays: CustomHoliday[];
  /** 休みの曜日・祝日でも営業日にする日 */
  workdays: DateOnly[];
  updatedAt: Timestamp;
}

/** 一覧で表示・絞り込み・並び替えに使えるタスクの項目 */
export const TASK_FIELDS = [
  'title',
  'status',
  'dueDate',
  'startDate',
  'tags',
  'project',
  'createdAt',
  'updatedAt',
  'completedAt',
] as const;
export type TaskField = (typeof TASK_FIELDS)[number];

// 優先度は 2026-12-21 の依頼でなくした（保存してある条件の優先度は、読み込むときに捨てる）
export const GROUP_FIELDS = ['status', 'project', 'tag', 'dueDate'] as const;
export type GroupField = (typeof GROUP_FIELDS)[number];

export type SortDirection = 'asc' | 'desc';

export interface SortRule {
  field: TaskField;
  direction: SortDirection;
}

export const FILTER_OPERATORS = [
  'is',
  'isNot',
  'contains',
  'notContains',
  'isEmpty',
  'isNotEmpty',
  'before',
  'after',
  'onOrBefore',
  'onOrAfter',
] as const;
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

/** 単一値（文字列）・複数値（ID の配列）・値なし（isEmpty など） */
export type FilterValue = string | string[] | null;

export interface FilterCondition {
  id: ID;
  field: TaskField;
  operator: FilterOperator;
  value: FilterValue;
}
