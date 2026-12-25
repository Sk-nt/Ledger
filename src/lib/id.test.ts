import { describe, expect, it } from 'vitest';
import { createId, derivedId, isId } from './id';

describe('createId', () => {
  it('UUID v4 形式の ID を作る', () => {
    expect(isId(createId())).toBe(true);
  });

  it('呼ぶたびに異なる ID を作る', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => createId()));
    expect(ids.size).toBe(1000);
  });
});

describe('derivedId', () => {
  const source = '3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c';

  it('同じもとからは、いつも同じ ID を作る（版が変わっても、この値のまま）', () => {
    expect(derivedId(source)).toBe('2a415bc0-45c2-43b7-96c0-e2699b613798');
    expect(derivedId(derivedId(source), source)).toBe('2ddbf474-b9eb-4c60-a626-ce5f561631f7');
  });

  it('正しい形の、重ならない ID になる', () => {
    const sources = Array.from({ length: 1000 }, () => createId());
    const ids = [
      ...sources.map((id) => derivedId(id)),
      ...sources.map((id) => derivedId(source, id)),
    ];
    expect(ids.every(isId)).toBe(true);
    expect(new Set([...sources, ...ids]).size).toBe(3000);
  });
});

describe('isId', () => {
  it('正しい UUID v4 を受け入れる', () => {
    expect(isId('3f2b6c1e-8d4a-4f7b-9c2e-1a5d7e9f0b3c')).toBe(true);
  });

  it.each([
    ['空文字', ''],
    ['大文字を含む', '3F2B6C1E-8D4A-4F7B-9C2E-1A5D7E9F0B3C'],
    ['バージョンが 4 ではない', '3f2b6c1e-8d4a-1f7b-9c2e-1a5d7e9f0b3c'],
    ['区切りがない', '3f2b6c1e8d4a4f7b9c2e1a5d7e9f0b3c'],
  ])('不正な文字列を拒否する（%s）', (_label, value) => {
    expect(isId(value)).toBe(false);
  });

  it.each([[null], [undefined], [123], [{}]])('文字列以外を拒否する（%s）', (value) => {
    expect(isId(value)).toBe(false);
  });
});
