import { addDays, nextMonday } from 'date-fns';
import { parseDateOnly, toDateOnly } from '../lib/date';
import type { DateOnly } from './types';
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
  for (const match of source.matchAll(
    /(?<![\d月年])(?<!月の)(\d{1,2})日(?![間分後前目以中\d])/g,
  )) {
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

/** 貼り付けた文章を 1 行 1 件に分ける。空の行と、行の頭の箇条書きの印は除く */
export function splitCaptureLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[・•●■□]\s*|[-*]\s+)/, ''))
    .filter((line) => line !== '');
}

/** 1 行をタスクの題名とメモにする。題名の上限を超える長い文は、全文をメモにも残す */
export function captureFields(line: string): { title: string; body: string } {
  return line.length <= MAX_TITLE_LENGTH
    ? { title: line, body: '' }
    : { title: line.slice(0, MAX_TITLE_LENGTH), body: line };
}
