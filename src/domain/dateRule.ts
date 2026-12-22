import { addDays } from 'date-fns';
import { parseDateOnly, toDateOnly } from '../lib/date';
import { DomainError } from './errors';
import { checkSpreadsheetFormula, formulaMatches } from './formula';
import { convertLegacyFormula } from './legacyFormula';
import { isWorkday, nearestWorkday, workdaysOfMonth } from './workdays';
import type { CalendarSettings, DateOnly, DateRule, HolidayShift } from './types';

/**
 * 予定の日付のルール（2026-12-16）。毎月の決まった日・営業日・第 n 営業日と、
 * それで表せないときのための式。式は 2026-12-17 にスプレッドシートの関数の形に作り直した（domain/formula.ts）。
 * 前の形（「営業日 かつ 日 == 5」）の式は、読んだときに新しい形へ書き直す（domain/legacyFormula.ts）
 */

const MONTH_END = 32;

/** 式が読めない・計算できないときに画面に出す文 */
export const INVALID_FORMULA = '無効な式です';

const normalized = new Map<string, string>();

/**
 * 式を新しい形にそろえる。新しい形で読めればそのまま、前の形なら新しい形に書き直して返す。
 * どちらでも読めなければ、新しい形として読んだときの間違いを DomainError で知らせる
 */
export function normalizeFormula(expression: string): string {
  const text = expression.trim();
  const cached = normalized.get(text);
  if (cached !== undefined) return cached;
  let result: string;
  try {
    checkSpreadsheetFormula(text);
    result = text;
  } catch (error: unknown) {
    let converted: string;
    try {
      converted = convertLegacyFormula(text);
      checkSpreadsheetFormula(converted);
    } catch {
      throw error;
    }
    result = converted;
  }
  normalized.set(text, result);
  return result;
}

/** 式が正しいか確かめる（正しくなければ DomainError） */
export function checkFormula(expression: string): void {
  normalizeFormula(expression);
}

/** その月の何番目の営業日か（営業日でなければ 0）と、月末から数えて何番目か */
function workdayPosition(
  date: DateOnly,
  settings: CalendarSettings,
): { fromStart: number; fromEnd: number } {
  const value = parseDateOnly(date);
  const list = workdaysOfMonth(value.getFullYear(), value.getMonth() + 1, settings);
  const index = list.indexOf(date);
  return index === -1
    ? { fromStart: 0, fromEnd: 0 }
    : { fromStart: index + 1, fromEnd: list.length - index };
}

/**
 * 設定ごとの、「ルール＋日付」→ 当てはまるか の覚え書き（2026-12-21）。
 * カレンダーは同じ日を何度も調べ、式は 1 日に何十回も営業日を数えるので、結果を覚えておく。
 * 設定は DB から読んだ変わらない写しなので、設定のオブジェクトが同じときだけ使い回す
 */
const matchCache = new WeakMap<CalendarSettings, Map<string, boolean>>();

/** 覚え書きが大きくなりすぎないように、これを超えたら消す */
const MAX_MATCH_CACHE_SIZE = 50_000;

/** ルールの覚え書き用の鍵（ルールは描くたびに作り直されることがあるので、中身で比べる） */
function ruleKeyOf(rule: DateRule): string {
  return JSON.stringify(rule);
}

function matchesDateRuleWithKey(
  rule: DateRule,
  ruleKey: string,
  date: DateOnly,
  settings: CalendarSettings,
): boolean {
  let byKey = matchCache.get(settings);
  if (!byKey) {
    byKey = new Map();
    matchCache.set(settings, byKey);
  }
  const cacheKey = `${ruleKey}|${date}`;
  const cached = byKey.get(cacheKey);
  if (cached !== undefined) return cached;
  // 式が壊れていて DomainError になったときは覚えない（毎回同じように投げる）
  const result = evaluateDateRule(rule, date, settings);
  if (byKey.size >= MAX_MATCH_CACHE_SIZE) byKey.clear();
  byKey.set(cacheKey, result);
  return result;
}

/** 休みに当たったときの扱いを決める前の、ルールに当てはまる日か */
export function matchesDateRule(
  rule: DateRule,
  date: DateOnly,
  settings: CalendarSettings,
): boolean {
  return matchesDateRuleWithKey(rule, ruleKeyOf(rule), date, settings);
}

function evaluateDateRule(rule: DateRule, date: DateOnly, settings: CalendarSettings): boolean {
  switch (rule.kind) {
    case 'monthDays': {
      const value = parseDateOnly(date);
      const day = value.getDate();
      const last = new Date(value.getFullYear(), value.getMonth() + 1, 0).getDate();
      return rule.days.includes(day) || (day === last && rule.days.includes(MONTH_END));
    }
    case 'workdays':
      return isWorkday(date, settings);
    case 'nthWorkday': {
      const position = workdayPosition(date, settings);
      return rule.n > 0 ? position.fromStart === rule.n : position.fromEnd === -rule.n;
    }
    case 'formula':
      return formulaMatches(normalizeFormula(rule.expression), date, settings);
  }
}

function shiftOf(rule: DateRule): HolidayShift {
  return rule.kind === 'monthDays' || rule.kind === 'formula' ? rule.shift : 'none';
}

/** 休みに当たったときに動かせる日数の目安（ゴールデンウィークなど長い休みも入るように） */
const SHIFT_MARGIN = 21;

/**
 * ルールで決まる日付のうち、from〜to（両端を含む）にあるもの。
 * first より前の日（予定の開始日より前）と until より後の日は数えない
 */
export function dateRuleDates(
  rule: DateRule,
  from: DateOnly,
  to: DateOnly,
  settings: CalendarSettings,
  first: DateOnly,
  until: DateOnly | null,
): DateOnly[] {
  const shift = shiftOf(rule);
  const margin = shift === 'none' ? 0 : SHIFT_MARGIN;
  let current = parseDateOnly(from);
  current = addDays(current, -margin);
  const end = addDays(parseDateOnly(to), margin);
  const result = new Set<DateOnly>();
  const ruleKey = ruleKeyOf(rule);
  while (current <= end) {
    const date = toDateOnly(current);
    current = addDays(current, 1);
    if (date < first || (until !== null && date > until)) continue;
    let matched: boolean;
    try {
      matched = matchesDateRuleWithKey(rule, ruleKey, date, settings);
    } catch {
      // 式が壊れていたら、その予定は出さない（保存の前に確かめているので、ふつうは起きない）
      return [];
    }
    if (!matched) continue;
    let target: DateOnly | null = date;
    if (shift !== 'none' && !isWorkday(date, settings)) {
      target =
        shift === 'skip' ? null : nearestWorkday(date, shift === 'before' ? -1 : 1, settings);
    }
    if (target !== null && target >= from && target <= to) result.add(target);
  }
  return [...result].sort((a, b) => a.localeCompare(b));
}

/** ルールを確かめて、正しい形にして返す（正しくなければ DomainError） */
export function validateDateRule(rule: DateRule): DateRule {
  switch (rule.kind) {
    case 'monthDays': {
      const days = [...new Set(rule.days)].filter(
        (day) => Number.isInteger(day) && day >= 1 && day <= MONTH_END,
      );
      if (days.length === 0) throw new DomainError('validation', '日を 1 つ以上選んでください');
      return { kind: 'monthDays', days: days.sort((a, b) => a - b), shift: rule.shift };
    }
    case 'workdays':
      return rule;
    case 'nthWorkday':
      if (!Number.isInteger(rule.n) || rule.n === 0 || Math.abs(rule.n) > 23) {
        throw new DomainError('validation', '何番目の営業日かは 1〜23 で入れてください');
      }
      return rule;
    case 'formula': {
      if (rule.expression.trim() === '')
        throw new DomainError('validation', '式を入力してください');
      let expression: string;
      try {
        // 前の形で書かれていたら、新しい形にして保存する
        expression = normalizeFormula(rule.expression);
      } catch {
        // どこが違うかの細かい説明は、画面には出さない（2026-12-22 の依頼）
        throw new DomainError('validation', INVALID_FORMULA);
      }
      return { kind: 'formula', expression, shift: rule.shift };
    }
  }
}

const SHIFT_LABELS: Record<HolidayShift, string> = {
  none: '',
  before: '（休みなら前の営業日）',
  after: '（休みなら次の営業日）',
  skip: '（休みならなし）',
};

export const HOLIDAY_SHIFT_LABELS: Record<HolidayShift, string> = {
  none: 'そのまま',
  before: '前の営業日にする',
  after: '次の営業日にする',
  skip: 'その回はなし',
};

/** 「毎月 5・15・25 日（休みなら前の営業日）」のような説明 */
export function describeDateRule(rule: DateRule): string {
  switch (rule.kind) {
    case 'monthDays': {
      const days = rule.days.map((day) => (day === MONTH_END ? '月末' : String(day)));
      return `毎月 ${days.join('・')}${rule.days.at(-1) === MONTH_END ? '' : ' 日'}${SHIFT_LABELS[rule.shift]}`;
    }
    case 'workdays':
      return '営業日';
    case 'nthWorkday':
      return rule.n > 0
        ? `毎月 第 ${String(rule.n)} 営業日`
        : rule.n === -1
          ? '毎月 最終営業日'
          : `毎月 月末から ${String(-rule.n)} 番目の営業日`;
    case 'formula': {
      let expression = rule.expression;
      try {
        expression = normalizeFormula(expression);
      } catch {
        // 読めない式も、書いたとおりに見せる
      }
      return `式「${expression}」${SHIFT_LABELS[rule.shift]}`;
    }
  }
}

/** ルールで決まる、date 以降の最初の n 回（式の確かめの見本に使う） */
export function upcomingDates(
  rule: DateRule,
  date: DateOnly,
  settings: CalendarSettings,
  count: number,
): DateOnly[] {
  const result: DateOnly[] = [];
  let from = date;
  // 1 年分まで探す
  for (let i = 0; i < 12 && result.length < count; i += 1) {
    const to = toDateOnly(addDays(parseDateOnly(from), 30));
    for (const value of dateRuleDates(rule, from, to, settings, date, null)) {
      if (result.length < count && !result.includes(value)) result.push(value);
    }
    from = toDateOnly(addDays(parseDateOnly(to), 1));
  }
  return result;
}

/**
 * タスクを完了にしたときの、日付のルールでの次の期日（2026-12-21）。
 * 元の期日の次の日から探し、今日より前の回は飛ばす（ふつうの繰り返しの nextDueDate と同じ考え）。
 * 1 年先まで探して見つからなければ null（次回は作らない）
 */
export function nextDateRuleDate(
  rule: DateRule,
  dueDate: DateOnly,
  today: DateOnly,
  settings: CalendarSettings,
): DateOnly | null {
  const dayAfter = toDateOnly(addDays(parseDateOnly(dueDate), 1));
  const from = dayAfter > today ? dayAfter : today;
  return upcomingDates(rule, from, settings, 1)[0] ?? null;
}

export { MONTH_END };
