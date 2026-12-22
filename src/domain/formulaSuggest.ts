import { FORMULA_GUIDE } from './formulaGuide';

/** 式の入力中に出す候補（2026-12-22 の依頼） */
export interface FormulaCandidate {
  name: string;
  /** 書き方（引数） */
  syntax: string;
  description: string;
  /** 決めたときに入れる文字。関数は「(」まで入れて、すぐ引数を書けるようにする */
  insert: string;
}

export interface FormulaSuggestion {
  /** 置き換える範囲（入力中の名前） */
  start: number;
  end: number;
  items: readonly FormulaCandidate[];
}

/** 設定の一覧では、ほかの関数の説明の中でふれているだけのもの */
const EXTRA: readonly Omit<FormulaCandidate, 'insert'>[] = [
  { name: 'ROUND', syntax: 'ROUND(数, 桁数)', description: '四捨五入する' },
  { name: 'ROUNDDOWN', syntax: 'ROUNDDOWN(数, 桁数)', description: '切り捨てる' },
  { name: 'MAX', syntax: 'MAX(数1, 数2, …)', description: 'いちばん大きい数' },
  { name: 'ABS', syntax: 'ABS(数)', description: '絶対値（マイナスを取った数）' },
  { name: 'TRUE', syntax: 'TRUE', description: '当てはまる' },
  { name: 'FALSE', syntax: 'FALSE', description: '当てはまらない' },
];

/** かっこを付けずに書く名前 */
const CONSTANTS = new Set(['D', 'TRUE', 'FALSE']);

function buildCandidates(): FormulaCandidate[] {
  const byName = new Map<string, FormulaCandidate>();
  for (const item of [...FORMULA_GUIDE.flatMap((group) => group.items), ...EXTRA]) {
    // 演算子は除く。同じ関数が 2 つ載っていれば先のもの
    if (!/^[A-Z]+$/.test(item.name) || byName.has(item.name)) continue;
    byName.set(item.name, {
      name: item.name,
      syntax: item.syntax,
      description: item.description,
      insert: CONSTANTS.has(item.name) ? item.name : `${item.name}(`,
    });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export const FORMULA_CANDIDATES: readonly FormulaCandidate[] = buildCandidates();

/** 名前の途中か（全角の英字も受け付ける。式の読み取りと同じ） */
const NAME_BEFORE = /[A-Za-zＡ-Ｚａ-ｚ]+$/u;

/** カーソルの前まで書いた名前から始まる候補（なければ null）。ちょうど同じ名前を先頭にする */
export function suggestFormula(text: string, caret: number): FormulaSuggestion | null {
  const typed = NAME_BEFORE.exec(text.slice(0, caret))?.[0];
  if (typed === undefined) return null;
  const prefix = typed.normalize('NFKC').toUpperCase();
  const matched = FORMULA_CANDIDATES.filter((item) => item.name.startsWith(prefix));
  const items = [
    ...matched.filter((item) => item.name === prefix),
    ...matched.filter((item) => item.name !== prefix),
  ];
  if (items.length === 0) return null;
  // 置き換えるのはカーソルの前だけ。後ろの文字は、前に関数を足しているときの別の関数かもしれないので残す
  // （2026-12-22。前は後ろの名前まで置き換え、「DAT|WORKDAY(…)」で WORKDAY が消えた）
  return { start: caret - typed.length, end: caret, items };
}

/** 候補を入れたあとの式と、カーソルの位置 */
export function applyCandidate(
  text: string,
  { start, end }: Pick<FormulaSuggestion, 'start' | 'end'>,
  item: FormulaCandidate,
): { text: string; caret: number } {
  // すぐ後ろにもう「(」があれば、二重にしない
  const hasParen = item.insert.endsWith('(') && text.charAt(end) === '(';
  const after = text.slice(hasParen ? end + 1 : end);
  return { text: text.slice(0, start) + item.insert + after, caret: start + item.insert.length };
}

/** カーソルのある関数と、いま書いている引数 */
export interface FormulaCall {
  name: string;
  /** 書き方に出てくる引数の名前（「…」は、いくつでも続けられる印） */
  params: readonly string[];
  /** いま書いている引数の番号（params の中。引数が多すぎるときは -1） */
  active: number;
  description: string;
}

/** 「WORKDAY(日付, 日数)」→ ['日付', '日数'] */
function paramsOf(syntax: string): string[] {
  return syntax.slice(syntax.indexOf('(') + 1, -1).split(', ');
}

/** カーソルをかこむ、いちばん内側の関数（関数の中でなければ null） */
export function callAt(text: string, caret: number): FormulaCall | null {
  // 開いている「(」。関数でないただのかっこは name が null
  const stack: { name: string | null; commas: number }[] = [];
  let lastName: string | null = null;
  // 全角も読めるようにそろえる（式の読み取りと同じ）
  for (const [token] of text
    .slice(0, caret)
    .normalize('NFKC')
    .matchAll(/[A-Za-z_][A-Za-z0-9_.]*|\S/gu)) {
    if (token === '(') stack.push({ name: lastName, commas: 0 });
    else if (token === ')') stack.pop();
    else if (token === ',') {
      const current = stack.at(-1);
      if (current) current.commas += 1;
    }
    lastName = /^[A-Za-z_]/.test(token) ? token.toUpperCase() : null;
  }
  for (const { name, commas } of stack.reverse()) {
    const item = FORMULA_CANDIDATES.find((c) => c.name === name && c.insert.endsWith('('));
    if (!item) continue;
    const params = paramsOf(item.syntax);
    const last = params.length - 1;
    const active = commas <= last ? commas : params[last] === '…' ? last : -1;
    return { name: item.name, params, active, description: item.description };
  }
  return null;
}
