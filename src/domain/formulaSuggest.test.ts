import { describe, expect, it } from 'vitest';
import { FORMULA_FUNCTION_NAMES } from './formula';
import { applyCandidate, FORMULA_CANDIDATES, suggestFormula } from './formulaSuggest';

const names = (text: string, caret = text.length) =>
  suggestFormula(text, caret)?.items.map((item) => item.name) ?? [];

function choose(text: string, name: string, caret = text.length) {
  const suggestion = suggestFormula(text, caret);
  const item = suggestion?.items.find((candidate) => candidate.name === name);
  if (!suggestion || !item) throw new Error(`候補に ${name} がない`);
  return applyCandidate(text, suggestion, item);
}

describe('式の候補', () => {
  it('使える関数がすべて候補にあり、使えないものはない', () => {
    expect(FORMULA_CANDIDATES.map((item) => item.name).sort()).toEqual(
      [...FORMULA_FUNCTION_NAMES, 'D'].sort(),
    );
  });

  it('書きかけの名前から始まるものを出す（小文字・全角でもよい）', () => {
    expect(names('=D=wor')).toEqual(['WORKDAY']);
    expect(names('=Ｗ')).toEqual(['WEEKDAY', 'WORKDAY']);
    expect(names('=DA')).toEqual(['DATE', 'DAY', 'DAYS']);
    expect(names('=')).toEqual([]);
    expect(names('=DAY(')).toEqual([]);
    expect(names('=XYZ')).toEqual([]);
  });

  it('ちょうど同じ名前を先頭にする', () => {
    expect(names('=D')).toEqual(['D', 'DATE', 'DAY', 'DAYS']);
    expect(names('=round')).toEqual(['ROUND', 'ROUNDDOWN', 'ROUNDUP']);
  });

  it('決めると名前を「(」まで入れ、カーソルをその後ろに置く', () => {
    expect(choose('=D=wor', 'WORKDAY')).toEqual({ text: '=D=WORKDAY(', caret: 11 });
    expect(choose('=d', 'D')).toEqual({ text: '=D', caret: 2 });
  });

  it('式の途中でも、書きかけの名前だけを置き換え、「(」を二重にしない', () => {
    expect(choose('=MO+1', 'MOD', 3)).toEqual({ text: '=MOD(+1', caret: 5 });
    expect(choose('=DAY(D)=5', 'DATE', 3)).toEqual({ text: '=DATE(D)=5', caret: 6 });
  });
});
