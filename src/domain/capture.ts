import { addDays, differenceInCalendarDays, isWeekend, nextMonday } from 'date-fns';
import { parseDateOnly, toDateOnly } from '../lib/date';
import type { DateOnly, Task, Timestamp } from './types';
import { MAX_TITLE_LENGTH } from './validation';

const WEEKDAYS = '日月火水木金土';

/** 年・月（1〜12）・日から日付を作る。2/30 のようなない日なら null */
function makeDate(year: number, month: number, day: number): DateOnly | null {
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? toDateOnly(date) : null;
}

/** 月と日だけの日付：今日以降で最初に来るその日（過ぎていれば翌年） */
function nextMonthDay(month: number, day: number, today: DateOnly): DateOnly | null {
  if (month < 1 || month > 12) return null;
  const year = parseDateOnly(today).getFullYear();
  for (const candidate of [makeDate(year, month, day), makeDate(year + 1, month, day)]) {
    if (candidate !== null && candidate >= today) return candidate;
  }
  return null;
}

/** 日だけの日付：今日以降で最初に来るその日（過ぎた月・その日がない月は飛ばす） */
function nextDayOfMonth(day: number, today: DateOnly): DateOnly | null {
  const base = parseDateOnly(today);
  for (let i = 0; i <= 2; i += 1) {
    const first = new Date(base.getFullYear(), base.getMonth() + i, 1);
    const candidate = makeDate(first.getFullYear(), first.getMonth() + 1, day);
    if (candidate !== null && candidate >= today) return candidate;
  }
  return null;
}

/**
 * 書き出した 1 行から期日を読み取る（2026-12-23）。迷うものは読み取らず、あとで聞く：
 * 「3日間」「25日分」「毎週金曜」のように期日でないもの、違う日付が 2 つ以上あるものは null
 */
export function parseCaptureDate(text: string, today: DateOnly): DateOnly | null {
  // 全角の数字・記号も読めるようにそろえる
  const source = text.normalize('NFKC');
  const base = parseDateOnly(today);
  const found = new Set<DateOnly>();
  const add = (date: DateOnly | null) => {
    if (date !== null) found.add(date);
  };

  // 12月25日・12/25（年の付いたものは読まない）
  for (const match of source.matchAll(/(?<![\d年])(\d{1,2})月(\d{1,2})日/g)) {
    add(nextMonthDay(Number(match[1]), Number(match[2]), today));
  }
  for (const match of source.matchAll(/(?<![\d/.])(\d{1,2})\/(\d{1,2})(?![\d/])/g)) {
    add(nextMonthDay(Number(match[1]), Number(match[2]), today));
  }
  // 25日（「来月25日」「3日間」「25日分」「1日1回」などは除く）
  for (const match of source.matchAll(/(?<![\d月年])(?<!月の)(\d{1,2})日(?![間分後前目以中\d])/g)) {
    add(nextDayOfMonth(Number(match[1]), today));
  }
  // 来週の金曜（日曜始まりで数えた翌週）・来週（次の月曜）
  for (const match of source.matchAll(/(?<!再)来週(?:[の\s]*([日月火水木金土])曜)?(?!末)/g)) {
    const weekday = match[1];
    add(
      weekday === undefined
        ? toDateOnly(nextMonday(base))
        : toDateOnly(addDays(base, 7 - base.getDay() + WEEKDAYS.indexOf(weekday))),
    );
  }
  // 金曜（今日を含めて次に来る日。「先週の」「毎週」「第2」「来月の」などが付くものは除く）
  for (const match of source.matchAll(
    /(?<![先毎隔来]週[の\s]*)(?<![月\d][の\s]*)([日月火水木金土])曜/g,
  )) {
    const weekday = WEEKDAYS.indexOf(match[1] ?? '');
    add(toDateOnly(addDays(base, (weekday - base.getDay() + 7) % 7)));
  }
  if (source.includes('今日')) add(today);
  if (source.includes('明日')) add(toDateOnly(addDays(base, 1)));
  if (source.includes('明後日')) add(toDateOnly(addDays(base, 2)));

  const [first] = found;
  return found.size === 1 && first !== undefined ? first : null;
}

/** 文の終わりに書いた日付（「1/8」「1月8日(金)」「金曜まで」など） */
const DATE_AT_END =
  /^[(（]?(?:〆切?|締切?|期限)?:?(?:\d{1,2}\/\d{1,2}|\d{1,2}月\d{1,2}日|\d{1,2}日|今日|明日|明後日|来週(?:の?[日月火水木金土]曜日?)?|[日月火水木金土]曜日?)(?:\([日月火水木金土]\))?(?:まで(?:に)?|〆切?|締切?)?[)）]?$/;

/**
 * ノートの宿題の 1 行を、タスクの題名と期日にする（2026-12-25）。
 * 文の終わりに空白を空けて書いた日付は、期日にして題名から外す。途中の日付は、期日にするだけで残す
 */
export function taskFromLine(
  text: string,
  today: DateOnly,
): (CaptureEntry & { dueDate: DateOnly | null }) | null {
  const entry = captureEntry('', text);
  if (entry === null) return null;
  const dueDate = parseCaptureDate(text, today);
  const [, head, tail] = /^(.*\S)\s+(\S+)$/.exec(entry.title) ?? [];
  if (dueDate === null || head === undefined || tail === undefined) return { ...entry, dueDate };
  return DATE_AT_END.test(tail.normalize('NFKC'))
    ? { ...entry, title: head, dueDate }
    : { ...entry, dueDate };
}

/** 貼り付けた文章を 1 行 1 件に分ける。空の行と、行の頭の箇条書きの印は除く */
export function splitCaptureLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[・•●■□]\s*|[-*]\s+)/, ''))
    .filter((line) => line !== '');
}

export interface CaptureEntry {
  title: string;
  body: string;
}

/**
 * 入力欄のタイトルとメモから、保存する中身を作る。タイトルが空ならメモの最初の行をタイトルにし、
 * どちらも空なら null。題名の上限を超える長いタイトルは、全文をメモにも残す
 */
export function captureEntry(titleText: string, memoText = ''): CaptureEntry | null {
  let title = titleText.trim();
  let memo = memoText.trim();
  if (title === '') {
    const [first = '', ...rest] = memo.split(/\r?\n/);
    title = first.trim();
    memo = rest.join('\n').trim();
  }
  if (title === '') return null;
  if (title.length <= MAX_TITLE_LENGTH) return { title, body: memo };
  return {
    title: title.slice(0, MAX_TITLE_LENGTH),
    body: memo === '' ? title : `${title}\n\n${memo}`,
  };
}

/** メモをノートの本文（HTML）にする。改行がなくならないよう、1 行を 1 段落にする */
export function memoToNoteBody(memo: string): string {
  if (memo === '') return '';
  return memo
    .split(/\r?\n/)
    .map((line) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
    .map((line) => `<p>${line}</p>`)
    .join('');
}

/** いつ書き出したか：今日・昨日・◯日前 */
export function addedLabel(createdAt: Timestamp, today: DateOnly): string {
  const days = differenceInCalendarDays(parseDateOnly(today), new Date(createdAt));
  if (days <= 0) return '今日';
  return days === 1 ? '昨日' : `${String(days)}日前`;
}

/** 「1 週間後に聞く」で、次に聞く日 */
export function askAgainDate(today: DateOnly): DateOnly {
  return toDateOnly(addDays(parseDateOnly(today), 7));
}

/** 次に聞く日を待っているか（その日が来たら、また「まだ決めていないもの」に出す） */
export function isWaiting(task: Pick<Task, 'askOn'>, today: DateOnly): boolean {
  return task.askOn != null && task.askOn > today;
}

/** まだ決めていないものを、いま聞くもの（書いた順＝古い順）と、あとで聞くもの（聞く日の近い順）に分ける */
export function splitUndecided(
  tasks: readonly Task[],
  today: DateOnly,
): { asking: Task[]; waiting: Task[] } {
  return {
    asking: tasks
      .filter((task) => !isWaiting(task, today))
      // 画面に出している「書いた日」の順にそろえる
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.order - b.order),
    waiting: tasks
      .filter((task) => isWaiting(task, today))
      .sort((a, b) => (a.askOn ?? '').localeCompare(b.askOn ?? '') || a.order - b.order),
  };
}

/**
 * 「明日」「明後日」と書いた期日が土日なら、次の月曜を返す（月曜にするかを聞くため）。
 * 「土曜」のように自分で選んだ日なら聞かない
 */
export function mondayInstead(title: string, dueDate: DateOnly): DateOnly | null {
  const date = parseDateOnly(dueDate);
  if (!/明日|明後日/.test(title) || !isWeekend(date)) return null;
  return toDateOnly(nextMonday(date));
}
