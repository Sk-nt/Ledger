import { parseDateOnly, toDateOnly } from '../lib/date';
import { DomainError } from './errors';
import { holidayName, isWorkday } from './workdays';
import type { CalendarSettings, DateOnly } from './types';

/**
 * 予定の日付のルールの「式」（2026-12-17 に、スプレッドシートの関数の形に作り直した）。
 * 日ごとに式を計算し、TRUE（0 でない数）になった日に予定を入れる。
 *
 * - D：調べている日（スプレッドシートと同じ「シリアル値」。1899-12-30 からの日数なので、D-1 は前の日）
 * - 関数：DATE・DAY・MONTH・YEAR・WEEKDAY・EOMONTH・EDATE・WORKDAY・NETWORKDAYS・DAYS・
 *   AND・OR・NOT・IF・MOD・INT・ABS・ROUND・ROUNDUP・ROUNDDOWN・MIN・MAX・TRUE・FALSE と、
 *   このアプリだけの ISHOLIDAY（祝日・会社の休み）
 * - 演算子：= <> < <= > >= + - * / と ( )。先頭の = は書いても書かなくてもよい
 * - WORKDAY・NETWORKDAYS の休みは、設定の「営業日・休み」に従う（休みの一覧を引数で渡さない）
 */

type Value = number | boolean;

type Node =
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'date' }
  | { kind: 'call'; name: string; args: Node[] }
  | { kind: 'negate'; operand: Node }
  | { kind: 'binary'; op: string; left: Node; right: Node };

interface Context {
  date: DateOnly;
  settings: CalendarSettings;
}

/* ---------- 日付とシリアル値 ---------- */

/** 1899-12-30 から 1970-01-01 までの日数（スプレッドシートのシリアル値に合わせる） */
const EPOCH_OFFSET = 25569;
const DAY_MS = 86_400_000;

function serialOf(year: number, month: number, day: number): number {
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS) + EPOCH_OFFSET;
}

function serialFromDate(date: DateOnly): number {
  const value = parseDateOnly(date);
  return serialOf(value.getFullYear(), value.getMonth() + 1, value.getDate());
}

function partsOf(serial: number): { year: number; month: number; day: number } {
  const value = new Date((Math.floor(serial) - EPOCH_OFFSET) * DAY_MS);
  return { year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate() };
}

function dateOnlyOf(serial: number): DateOnly {
  const { year, month, day } = partsOf(serial);
  return toDateOnly(new Date(year, month - 1, day));
}

/* ---------- 関数 ---------- */

interface FunctionDef {
  min: number;
  max: number;
  run: (args: readonly number[], context: Context) => Value;
}

/** 営業日を数えるときに、先へ進む日数の上限（休みばかりの設定で止まらないように） */
const MAX_SCAN_DAYS = 3660;

function workday(start: number, days: number, settings: CalendarSettings): number {
  let current = Math.floor(start);
  let left = Math.trunc(days);
  const step = left < 0 ? -1 : 1;
  let scanned = 0;
  while (left !== 0) {
    current += step;
    scanned += 1;
    if (scanned > MAX_SCAN_DAYS) {
      throw new DomainError(
        'validation',
        'WORKDAY：営業日が見つかりません（設定の「営業日・休み」を確かめてください）',
      );
    }
    if (isWorkday(dateOnlyOf(current), settings)) left -= step;
  }
  return current;
}

function networkdays(start: number, end: number, settings: CalendarSettings): number {
  const from = Math.floor(Math.min(start, end));
  const to = Math.floor(Math.max(start, end));
  if (to - from > MAX_SCAN_DAYS) {
    throw new DomainError('validation', 'NETWORKDAYS：期間が長すぎます（10 年まで）');
  }
  let count = 0;
  for (let serial = from; serial <= to; serial += 1) {
    if (isWorkday(dateOnlyOf(serial), settings)) count += 1;
  }
  return start <= end ? count : -count;
}

function eomonth(start: number, months: number): number {
  const { year, month } = partsOf(start);
  // 次の月の 0 日＝その月の末日
  return serialOf(year, month + Math.trunc(months) + 1, 0);
}

function edate(start: number, months: number): number {
  const { year, month, day } = partsOf(start);
  const target = serialOf(year, month + Math.trunc(months), 1);
  const last = partsOf(eomonth(target, 0)).day;
  return serialOf(year, month + Math.trunc(months), Math.min(day, last));
}

function weekday(serial: number, type: number): number {
  // 0＝日曜〜6＝土曜
  const sunday0 = new Date((Math.floor(serial) - EPOCH_OFFSET) * DAY_MS).getUTCDay();
  switch (type) {
    case 1:
      return sunday0 + 1;
    case 2:
      return ((sunday0 + 6) % 7) + 1;
    case 3:
      return (sunday0 + 6) % 7;
    default:
      throw new DomainError('validation', 'WEEKDAY の種類は 1・2・3 のどれかです');
  }
}

function round(value: number, digits: number, mode: 'near' | 'up' | 'down'): number {
  const factor = 10 ** Math.trunc(digits);
  const scaled = Math.abs(value) * factor;
  const rounded =
    mode === 'near'
      ? Math.round(scaled)
      : mode === 'up'
        ? Math.ceil(scaled - 1e-9)
        : Math.floor(scaled + 1e-9);
  return (Math.sign(value) * rounded) / factor;
}

/** 引数の i 番目（数は読み取りのときに確かめているので、ないのは省略できる引数だけ） */
function arg(args: readonly number[], index: number, fallback = 0): number {
  return args[index] ?? fallback;
}

const FUNCTIONS: Record<string, FunctionDef> = {
  DATE: {
    min: 3,
    max: 3,
    run: (a) => serialOf(Math.trunc(arg(a, 0)), Math.trunc(arg(a, 1)), Math.trunc(arg(a, 2))),
  },
  DAY: { min: 1, max: 1, run: (a) => partsOf(arg(a, 0)).day },
  MONTH: { min: 1, max: 1, run: (a) => partsOf(arg(a, 0)).month },
  YEAR: { min: 1, max: 1, run: (a) => partsOf(arg(a, 0)).year },
  WEEKDAY: { min: 1, max: 2, run: (a) => weekday(arg(a, 0), Math.trunc(arg(a, 1, 1))) },
  EOMONTH: { min: 2, max: 2, run: (a) => eomonth(arg(a, 0), arg(a, 1)) },
  EDATE: { min: 2, max: 2, run: (a) => edate(arg(a, 0), arg(a, 1)) },
  WORKDAY: { min: 2, max: 2, run: (a, context) => workday(arg(a, 0), arg(a, 1), context.settings) },
  NETWORKDAYS: {
    min: 2,
    max: 2,
    run: (a, context) => networkdays(arg(a, 0), arg(a, 1), context.settings),
  },
  DAYS: { min: 2, max: 2, run: (a) => Math.floor(arg(a, 0)) - Math.floor(arg(a, 1)) },
  ISHOLIDAY: {
    min: 1,
    max: 1,
    run: (a, context) => holidayName(dateOnlyOf(arg(a, 0)), context.settings) !== null,
  },
  NOT: { min: 1, max: 1, run: (a) => arg(a, 0) === 0 },
  MOD: {
    min: 2,
    max: 2,
    run: (a) => {
      const n = arg(a, 0);
      const d = arg(a, 1);
      if (d === 0) throw new DomainError('validation', 'MOD：0 では割れません');
      return n - d * Math.floor(n / d);
    },
  },
  INT: { min: 1, max: 1, run: (a) => Math.floor(arg(a, 0)) },
  ABS: { min: 1, max: 1, run: (a) => Math.abs(arg(a, 0)) },
  ROUND: { min: 1, max: 2, run: (a) => round(arg(a, 0), arg(a, 1), 'near') },
  ROUNDUP: { min: 1, max: 2, run: (a) => round(arg(a, 0), arg(a, 1), 'up') },
  ROUNDDOWN: { min: 1, max: 2, run: (a) => round(arg(a, 0), arg(a, 1), 'down') },
  MIN: { min: 1, max: 255, run: (a) => Math.min(...a) },
  MAX: { min: 1, max: 255, run: (a) => Math.max(...a) },
  TRUE: { min: 0, max: 0, run: () => true },
  FALSE: { min: 0, max: 0, run: () => false },
};

/** AND・OR・IF は、すべての引数を先に計算しない（IF の使わない側で間違いが出ないように） */
const LAZY_FUNCTIONS: Record<string, { min: number; max: number }> = {
  AND: { min: 1, max: 255 },
  OR: { min: 1, max: 255 },
  IF: { min: 2, max: 3 },
};

/** 式で使える関数の名前（入力の候補にもれがないことを、テストで確かめるのに使う） */
export const FORMULA_FUNCTION_NAMES: readonly string[] = [
  ...Object.keys(FUNCTIONS),
  ...Object.keys(LAZY_FUNCTIONS),
];

/* ---------- 読み取り ---------- */

type Token =
  | { type: 'number'; value: number; at: number }
  | { type: 'name'; value: string; at: number }
  | { type: 'op'; value: string; at: number };

const OPERATORS = ['<=', '>=', '<>', '=', '<', '>', '+', '-', '*', '/', '(', ')', ','];

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  // 全角の記号・数字・英字も受け付ける
  const text = source.normalize('NFKC');
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const space = /^\s+/u.exec(rest);
    if (space) {
      i += space[0].length;
      continue;
    }
    const number = /^\d+(\.\d+)?/u.exec(rest);
    if (number) {
      tokens.push({ type: 'number', value: Number(number[0]), at: i });
      i += number[0].length;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z0-9_.]*/u.exec(rest);
    if (name) {
      tokens.push({ type: 'name', value: name[0].toUpperCase(), at: i });
      i += name[0].length;
      continue;
    }
    const op = OPERATORS.find((candidate) => rest.startsWith(candidate));
    if (op === undefined) {
      throw new DomainError(
        'validation',
        `式の ${String(i + 1)} 文字目「${rest.charAt(0)}」が読めません`,
      );
    }
    tokens.push({ type: 'op', value: op, at: i });
    i += op.length;
  }
  return tokens;
}

const COMPARE = new Set(['=', '<>', '<', '<=', '>', '>=']);

function parse(source: string): Node {
  // 先頭の = はスプレッドシートと同じく書いてもよい
  const tokens = tokenize(source.trim().replace(/^[=＝]/u, ''));
  let position = 0;
  const peek = () => tokens[position];
  const fail = (message: string): never => {
    throw new DomainError('validation', message);
  };
  const isOp = (value: string) => {
    const token = peek();
    return token?.type === 'op' && token.value === value;
  };
  const expect = (value: string) => {
    if (!isOp(value)) fail(`「${value}」が足りません`);
    position += 1;
  };

  function comparison(): Node {
    let left = sum();
    for (;;) {
      const token = peek();
      if (token?.type !== 'op' || !COMPARE.has(token.value)) return left;
      position += 1;
      left = { kind: 'binary', op: token.value, left, right: sum() };
    }
  }
  function sum(): Node {
    let left = product();
    for (;;) {
      const token = peek();
      if (token?.type !== 'op' || (token.value !== '+' && token.value !== '-')) return left;
      position += 1;
      left = { kind: 'binary', op: token.value, left, right: product() };
    }
  }
  function product(): Node {
    let left = unary();
    for (;;) {
      const token = peek();
      if (token?.type !== 'op' || (token.value !== '*' && token.value !== '/')) return left;
      position += 1;
      left = { kind: 'binary', op: token.value, left, right: unary() };
    }
  }
  function unary(): Node {
    if (isOp('-')) {
      position += 1;
      return { kind: 'negate', operand: unary() };
    }
    if (isOp('+')) {
      position += 1;
      return unary();
    }
    return primary();
  }
  function primary(): Node {
    const token = peek();
    if (token === undefined) return fail('式が途中で終わっています');
    position += 1;
    if (token.type === 'number') return { kind: 'number', value: token.value };
    if (token.type === 'name') {
      if (isOp('(')) {
        position += 1;
        const args: Node[] = [];
        if (!isOp(')')) {
          args.push(comparison());
          while (isOp(',')) {
            position += 1;
            args.push(comparison());
          }
        }
        expect(')');
        const def = FUNCTIONS[token.value] ?? LAZY_FUNCTIONS[token.value];
        if (def === undefined) return fail(`「${token.value}」という関数はありません`);
        if (args.length < def.min || args.length > def.max) {
          const range =
            def.min === def.max
              ? `${String(def.min)} 個`
              : `${String(def.min)}〜${String(def.max)} 個`;
          return fail(`${token.value} の引数は ${range}です`);
        }
        return { kind: 'call', name: token.value, args };
      }
      if (token.value === 'D') return { kind: 'date' };
      if (token.value === 'TRUE') return { kind: 'boolean', value: true };
      if (token.value === 'FALSE') return { kind: 'boolean', value: false };
      return fail(`「${token.value}」という名前は使えません（調べている日は D と書きます）`);
    }
    if (token.value === '(') {
      const inner = comparison();
      expect(')');
      return inner;
    }
    return fail(`式の ${String(token.at + 1)} 文字目「${token.value}」の位置がおかしいです`);
  }

  if (tokens.length === 0) fail('式を入力してください');
  const tree = comparison();
  const extra = peek();
  if (extra !== undefined) fail(`式の ${String(extra.at + 1)} 文字目から後ろが読めません`);
  return tree;
}

/* ---------- 計算 ---------- */

function toNumber(value: Value): number {
  return typeof value === 'boolean' ? Number(value) : value;
}

function toBoolean(value: Value): boolean {
  return typeof value === 'boolean' ? value : value !== 0;
}

function evaluate(node: Node, context: Context): Value {
  switch (node.kind) {
    case 'number':
    case 'boolean':
      return node.value;
    case 'date':
      return serialFromDate(context.date);
    case 'negate':
      return -toNumber(evaluate(node.operand, context));
    case 'call': {
      if (node.name === 'AND') return node.args.every((arg) => toBoolean(evaluate(arg, context)));
      if (node.name === 'OR') return node.args.some((arg) => toBoolean(evaluate(arg, context)));
      if (node.name === 'IF') {
        const [condition, whenTrue, whenFalse] = node.args;
        if (condition === undefined || whenTrue === undefined) return false;
        if (toBoolean(evaluate(condition, context))) return evaluate(whenTrue, context);
        return whenFalse === undefined ? false : evaluate(whenFalse, context);
      }
      const def = FUNCTIONS[node.name];
      if (def === undefined)
        throw new DomainError('validation', `「${node.name}」という関数はありません`);
      return def.run(
        node.args.map((arg) => toNumber(evaluate(arg, context))),
        context,
      );
    }
    case 'binary': {
      const a = toNumber(evaluate(node.left, context));
      const b = toNumber(evaluate(node.right, context));
      switch (node.op) {
        case '=':
          return a === b;
        case '<>':
          return a !== b;
        case '<':
          return a < b;
        case '<=':
          return a <= b;
        case '>':
          return a > b;
        case '>=':
          return a >= b;
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        default:
          if (b === 0) throw new DomainError('validation', '0 では割れません');
          return a / b;
      }
    }
  }
}

const compiled = new Map<string, Node>();

function compile(expression: string): Node {
  const cached = compiled.get(expression);
  if (cached) return cached;
  const tree = parse(expression);
  compiled.set(expression, tree);
  return tree;
}

/** 式が正しく書けているか確かめる（正しくなければ DomainError） */
export function checkSpreadsheetFormula(expression: string): void {
  compile(expression);
}

/** その日に式が当てはまるか（TRUE か 0 でない数なら当てはまる） */
export function formulaMatches(
  expression: string,
  date: DateOnly,
  settings: CalendarSettings,
): boolean {
  return toBoolean(evaluate(compile(expression), { date, settings }));
}

/** 式の値をそのまま返す（テストと説明の確かめに使う。日付はシリアル値の数） */
export function evaluateFormula(
  expression: string,
  date: DateOnly,
  settings: CalendarSettings,
): number | boolean {
  return evaluate(compile(expression), { date, settings });
}

/** シリアル値の日付（テストで使う） */
export function formulaDateSerial(date: DateOnly): number {
  return serialFromDate(date);
}
