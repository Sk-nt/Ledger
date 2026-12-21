import { COLOR_TOKENS, type ColorToken, type Tag } from './types';
import { nameKey } from './validation';

/** 名前（前後の空白・大文字小文字を無視）でタグを探す */
export function findTagByName(tags: readonly Tag[], name: string): Tag | undefined {
  const key = nameKey(name);
  return tags.find((tag) => nameKey(tag.name) === key);
}

/** 名前の一部で絞り込む（入力が空ならすべて） */
export function filterTagsByName(tags: readonly Tag[], query: string): Tag[] {
  const key = nameKey(query);
  return tags.filter((tag) => nameKey(tag.name).includes(key));
}

/** 新しいタグの色：まだ使われていない色（グレー以外）を順に選び、使い切ったら順番に回す */
export function nextTagColor(tags: readonly Tag[]): ColorToken {
  const candidates = COLOR_TOKENS.filter((color) => color !== 'gray' && color !== 'black');
  const used = new Set(tags.map((tag) => tag.color));
  return (
    candidates.find((color) => !used.has(color)) ??
    candidates[tags.length % candidates.length] ??
    'gray'
  );
}
