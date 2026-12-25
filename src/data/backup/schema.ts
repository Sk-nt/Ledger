import { z } from 'zod';
import { COLOR_TOKENS, HOLIDAY_SHIFTS, STATUS_CATEGORIES } from '../../domain/types';

/**
 * バックアップ JSON の各データの形。domain/types.ts の型と同じ形にする。
 * 知らない項目は読み込み時に捨てる（z.object の既定の動き）。
 */

const id = z.string().min(1);
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeOfDay = z.string().regex(/^\d{2}:\d{2}$/);
const timestamp = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  error: '日時の形式が正しくありません',
});
const color = z.enum(COLOR_TOKENS);
/** タスク・予定の帯の色：名前の色か、細かく決めた色（#rrggbb） */
const colorValue = z.union([
  color,
  z.custom<`#${string}`>((v) => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v)),
]);
const interval = z.number().int().min(1).max(99);
const weekday = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);
const monthDay = z.number().int().min(1).max(31);

const recurrenceSchema = z.union([
  z.object({ frequency: z.literal('daily'), interval }),
  z.object({ frequency: z.literal('weekly'), interval, weekdays: z.array(weekday).min(1) }),
  z.object({ frequency: z.literal('monthly'), interval, by: z.literal('day'), day: monthDay }),
  z.object({
    frequency: z.literal('monthly'),
    interval,
    by: z.literal('weekday'),
    week: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
    weekday,
  }),
  z.object({
    frequency: z.literal('yearly'),
    interval,
    month: z.number().int().min(1).max(12),
    day: monthDay,
  }),
]);

const holidayShift = z.enum(HOLIDAY_SHIFTS);
const dateRuleSchema = z.union([
  z.object({
    kind: z.literal('monthDays'),
    days: z.array(z.number().int().min(1).max(32)).min(1),
    shift: holidayShift,
  }),
  z.object({ kind: z.literal('workdays') }),
  z.object({ kind: z.literal('nthWorkday'), n: z.number().int().min(-23).max(23) }),
  z.object({ kind: z.literal('formula'), expression: z.string().min(1), shift: holidayShift }),
]);

export const taskSchema = z.object({
  id,
  title: z.string(),
  statusId: id,
  dueDate: dateOnly.nullable(),
  dueTime: timeOfDay.nullable(),
  startDate: dateOnly.nullable(),
  startTime: timeOfDay.nullable(),
  tagIds: z.array(id),
  projectId: id.nullable(),
  parentId: id.nullable(),
  body: z.string(),
  order: z.number(),
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: timestamp.nullable(),
  deletedAt: timestamp.nullable(),
  recurrence: recurrenceSchema.nullable(),
  // 日付のルール（式など。2026-12-21 にタスクにも足した。前のバックアップにはない）
  dateRule: dateRuleSchema.nullable().optional(),
  recurrenceSourceId: id.nullable(),
  inbox: z.boolean(),
  color: colorValue.nullable(),
  // 置き場所の色に合わせる印（2026-12-25 に追加。前のバックアップにはない）
  colorFollows: z.boolean().optional(),
  calendarListId: id.nullable().optional(),
  // リマインド（2026-12-21 に追加。前のバックアップにはない）
  reminders: z.array(z.number().int().min(0).max(43_200)).nullable().optional(),
  // Inbox で、いつやるかをまだ決めていない印（2026-12-23 に追加。前のバックアップにはない）
  undecidedAt: timestamp.nullable().optional(),
  // Inbox で、次に聞く日（2026-12-25 に追加。前のバックアップにはない）
  askOn: dateOnly.nullable().optional(),
});

export const statusSchema = z.object({
  id,
  name: z.string().min(1),
  color,
  category: z.enum(STATUS_CATEGORIES),
  order: z.number(),
});

export const tagSchema = z.object({
  id,
  name: z.string().min(1),
  color,
});

export const projectSchema = z.object({
  id,
  name: z.string().min(1),
  color,
  icon: z.string(),
  archived: z.boolean(),
  order: z.number(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const noteFolderSchema = z.object({
  id,
  name: z.string().min(1),
  parentId: id.nullable(),
  order: z.number(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const noteSchema = z.object({
  id,
  title: z.string(),
  body: z.string(),
  folderId: id.nullable(),
  taskIds: z.array(id),
  createdAt: timestamp,
  updatedAt: timestamp,
  parentId: id.nullable().optional(),
  pageOrder: z.number().nullable().optional(),
  pinned: z.boolean().optional(),
  deletedAt: timestamp.nullable().optional(),
  // 2 台で直したときの控えの、元のノート（2026-12-25 に追加。前のバックアップにはない）
  conflictOf: id.nullable().optional(),
});

const noteFileSchema = z.object({
  id,
  noteId: id,
  name: z.string(),
  mime: z.string(),
  size: z.number().int().nonnegative(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  dataUrl: z.string().startsWith('data:'),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const noteTemplateSchema = z.object({
  id,
  name: z.string().min(1),
  body: z.string(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const eventSchema = z.object({
  id,
  title: z.string(),
  allDay: z.boolean(),
  startDate: dateOnly,
  startTime: timeOfDay,
  endDate: dateOnly,
  endTime: timeOfDay,
  color: colorValue.nullable(),
  // 置き場所の色に合わせる印（2026-12-25 に追加。前のバックアップにはない）
  colorFollows: z.boolean().optional(),
  listId: id.nullable().optional(),
  location: z.string(),
  // URL・リマインド（2026-12-21 に追加。前のバックアップにはない）
  url: z.string().optional(),
  memo: z.string(),
  recurrence: recurrenceSchema.nullable(),
  recurrenceUntil: dateOnly.nullable(),
  dateRule: dateRuleSchema.nullable().optional(),
  groupId: id.nullable().optional(),
  reminders: z.array(z.number().int().min(0).max(43_200)).nullable().optional(),
  // ゴミ箱に入れた日時（2026-12-25 に追加。前のバックアップにはない）
  deletedAt: timestamp.nullable().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const calendarListSchema = z.object({
  id,
  name: z.string().min(1),
  color,
  order: z.number(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const calendarSettingsSchema = z.object({
  id,
  offWeekdays: z.array(z.number().int().min(0).max(6)),
  useNationalHolidays: z.boolean(),
  holidays: z.array(z.object({ date: dateOnly, name: z.string() })),
  workdays: z.array(dateOnly),
  updatedAt: timestamp,
});

export const backupDataSchema = z.object({
  tasks: z.array(taskSchema),
  statuses: z.array(statusSchema),
  tags: z.array(tagSchema),
  projects: z.array(projectSchema),
  notes: z.array(noteSchema),
  noteFolders: z.array(noteFolderSchema),
  events: z.array(eventSchema),
  calendarSettings: z.array(calendarSettingsSchema),
  calendarLists: z.array(calendarListSchema),
  noteFiles: z.array(noteFileSchema),
  localNoteFiles: z.array(noteFileSchema),
  noteTemplates: z.array(noteTemplateSchema),
});

/** ファイル全体。schemaVersion は中身を読む前に確かめる */
export const backupEnvelopeSchema = z.object({
  format: z.literal('kinari-backup'),
  schemaVersion: z.number().int().positive(),
  exportedAt: timestamp,
  data: z.unknown(),
});
