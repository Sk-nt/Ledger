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
const NAME_AFTER = /^[A-Za-zＡ-Ｚａ-ｚ]+/u;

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
  const rest = NAME_AFTER.exec(text.slice(caret))?.[0] ?? '';
  return { start: caret - typed.length, end: caret + rest.length, items };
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
