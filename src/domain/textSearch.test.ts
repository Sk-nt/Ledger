import { describe, expect, it } from 'vitest';
import { findText, foldText } from './textSearch';

describe('findText', () => {
  it('重ならないように、すべての場所を返す', () => {
    expect(findText('請求書と請求書', '請求書')).toEqual([
      { start: 0, end: 3 },
      { start: 4, end: 7 },
    ]);
    expect(findText('ああああ', 'ああ')).toHaveLength(2);
  });

  it('大文字と小文字・全角と半角を区別しない', () => {
    expect(findText('ＡＢＣ会議 abc', 'Abc')).toEqual([
      { start: 0, end: 3 },
      { start: 6, end: 9 },
    ]);
    expect(findText('第１２回', '12')).toEqual([{ start: 1, end: 3 }]);
  });

  it('空・空白だけでは何も見つけない', () => {
    expect(findText('あ い', '')).toEqual([]);
    expect(findText('あ い', ' ')).toEqual([]);
  });
});

describe('foldText', () => {
  it('長さを変えない', () => {
    for (const text of ['㈱ＡＢ', '㍻', 'İx', '😀a']) {
      expect(foldText(text)).toHaveLength(text.length);
    }
  });
});
