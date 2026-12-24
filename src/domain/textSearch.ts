/** 見つかった場所（start 以上 end 未満） */
export interface TextRange {
  start: number;
  end: number;
}

/**
 * 大文字と小文字・全角と半角の英数字を同じとみなすための形。
 * 見つけた位置を元の文字に戻せるよう、長さが変わる文字はそのまま残す
 */
export function foldText(text: string): string {
  let folded = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    const next = char.normalize('NFKC').toLowerCase();
    folded += next.length === 1 ? next : char;
  }
  return folded;
}

/** text の中の query をすべて探す（重ならないように前から順に）。空白だけなら何も見つけない */
export function findText(text: string, query: string): TextRange[] {
  if (query.trim() === '') return [];
  const source = foldText(text);
  const target = foldText(query);
  const found: TextRange[] = [];
  let start = source.indexOf(target);
  while (start !== -1) {
    const end = start + target.length;
    found.push({ start, end });
    start = source.indexOf(target, end);
  }
  return found;
}
