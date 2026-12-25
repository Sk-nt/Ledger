import type { Task } from './types';

/**
 * 検索用に文字をそろえる：全角英数を半角に（NFKC）、小文字に、カタカナをひらがなにする。
 * 「ｶｲｷﾞ」「カイギ」「かいぎ」をどれでも同じに扱うため
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));
}

/** 入力を空白で区切った語（すべて含むものを探す） */
export function searchTerms(query: string): string[] {
  return normalizeForSearch(query)
    .split(/\s+/)
    .filter((term) => term !== '');
}

/** すべての語を含むか */
export function matchesTerms(text: string, terms: readonly string[]): boolean {
  const normalized = normalizeForSearch(text);
  return terms.every((term) => normalized.includes(term));
}

export interface TaskSearchHit {
  task: Task;
  /** メモの中で見つかったときの前後の文（タイトルだけで見つかったときは null） */
  snippet: string | null;
}

const SNIPPET_BEFORE = 12;
const SNIPPET_LENGTH = 48;

/** Markdown の記号を軽く落として 1 行にする */
function plainBody(body: string): string {
  return body
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 語が最初に出てくるあたりの文。どの語もなければ null。plain は記号を落とした 1 行の文 */
export function snippetOf(plain: string, terms: readonly string[]): string | null {
  const normalized = normalizeForSearch(plain);
  // NFKC で長さが変わる文字もあるので、見つからなければ先頭を出す
  const index = Math.min(
    ...terms.map((term) => normalized.indexOf(term)).filter((i) => i >= 0),
    Number.POSITIVE_INFINITY,
  );
  if (!Number.isFinite(index)) return null;
  const start = Math.max(0, index - SNIPPET_BEFORE);
  const text = plain.slice(start, start + SNIPPET_LENGTH);
  return `${start > 0 ? '…' : ''}${text}${start + SNIPPET_LENGTH < plain.length ? '…' : ''}`;
}

/** 文を、語に当たった所とそうでない所に分ける（当たった所に色を付けて見せるため） */
export function highlightParts(
  text: string,
  terms: readonly string[],
): { text: string; hit: boolean }[] {
  // そろえると文字の数が変わることがあるので、1 文字ずつそろえて、元の位置を覚えておく
  const chars = Array.from(text);
  let normalized = '';
  const origin: number[] = [];
  chars.forEach((char, index) => {
    const converted = normalizeForSearch(char);
    normalized += converted;
    origin.push(...Array.from({ length: converted.length }, () => index));
  });
  const hits = new Set<number>();
  for (const term of terms) {
    if (term === '') continue;
    for (let at = normalized.indexOf(term); at >= 0; at = normalized.indexOf(term, at + 1)) {
      for (const index of origin.slice(at, at + term.length)) hits.add(index);
    }
  }
  const parts: { text: string; hit: boolean }[] = [];
  chars.forEach((char, index) => {
    const hit = hits.has(index);
    const last = parts.at(-1);
    if (last?.hit === hit) last.text += char;
    else parts.push({ text: char, hit });
  });
  return parts;
}

/**
 * タイトルとメモから探す。語はすべて含むもの（タイトルとメモにまたがってもよい）。
 * タイトルだけで見つかるものを先に、その中では更新の新しい順に並べる。
 * 語がなければ、渡したものを更新の新しい順に返す（期間だけで絞ったとき）
 */
export function searchTasks(
  tasks: readonly Task[],
  terms: readonly string[],
  limit = 20,
): TaskSearchHit[] {
  const hits: { hit: TaskSearchHit; titleOnly: boolean }[] = [];
  for (const task of tasks) {
    if (!matchesTerms(`${task.title}\n${task.body}`, terms)) continue;
    const titleOnly = matchesTerms(task.title, terms);
    hits.push({
      hit: { task, snippet: titleOnly ? null : snippetOf(plainBody(task.body), terms) },
      titleOnly,
    });
  }
  return hits
    .sort(
      (a, b) =>
        Number(b.titleOnly) - Number(a.titleOnly) ||
        b.hit.task.updatedAt.localeCompare(a.hit.task.updatedAt),
    )
    .slice(0, limit)
    .map((entry) => entry.hit);
}
