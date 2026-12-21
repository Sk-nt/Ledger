import { describe, expect, it } from 'vitest';
import { filterTagsByName, findTagByName, nextTagColor } from './tags';
import type { Tag } from './types';

const tags: Tag[] = [
  { id: 'a', name: 'Work', color: 'orange' },
  { id: 'b', name: '買い物', color: 'yellow' },
];

describe('findTagByName', () => {
  it('前後の空白と大文字・小文字を無視して探す', () => {
    expect(findTagByName(tags, '  work ')?.id).toBe('a');
    expect(findTagByName(tags, '買い物')?.id).toBe('b');
    expect(findTagByName(tags, '仕事')).toBeUndefined();
  });
});

describe('filterTagsByName', () => {
  it('名前の一部で絞り込み、空ならすべて返す', () => {
    expect(filterTagsByName(tags, 'or').map((t) => t.id)).toEqual(['a']);
    expect(filterTagsByName(tags, '')).toHaveLength(2);
  });
});

describe('nextTagColor', () => {
  it('まだ使われていない色を選ぶ（グレー・ブラックは使わない）', () => {
    expect(nextTagColor([])).toBe('red');
    expect(nextTagColor(tags)).toBe('red');
    expect(nextTagColor([{ id: 'c', name: 'x', color: 'red' }, ...tags])).toBe('green');
  });

  it('すべて使われていたら順番に回す', () => {
    const colors = [
      'red',
      'orange',
      'yellow',
      'green',
      'cyan',
      'blue',
      'purple',
      'pink',
      'brown',
    ] as const;
    const full: Tag[] = colors.map((color, i) => ({ id: String(i), name: color, color }));
    expect(nextTagColor(full)).toBe('red');
  });
});
