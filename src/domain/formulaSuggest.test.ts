import { describe, expect, it } from 'vitest';
import { FORMULA_FUNCTION_NAMES } from './formula';
import { applyCandidate, callAt, FORMULA_CANDIDATES, suggestFormula } from './formulaSuggest';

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
    expect(choose('=DAY(D)=5', 'DAY', 4)).toEqual({ text: '=DAY(D)=5', caret: 5 });
  });

  it('関数の前に関数を足しても、後ろの関数を消さない', () => {
    expect(choose('=D=EDWORKDAY(D,1)', 'EDATE', 5)).toEqual({
      text: '=D=EDATE(WORKDAY(D,1)',
      caret: 9,
    });
  });
});

describe('入力中の引数', () => {
  const at = (text: string, caret = text.length) => {
    const call = callAt(text, caret);
    return call && [call.name, call.params[call.active] ?? null];
  };

  it('カーソルのある引数を返す', () => {
    expect(at('=D=WORKDAY(')).toEqual(['WORKDAY', '日付']);
    expect(at('=D=WORKDAY(D,')).toEqual(['WORKDAY', '日数']);
    expect(at('=D=WORKDAY(D,1)', 12)).toEqual(['WORKDAY', '日付']);
    expect(at('=workday（D，')).toEqual(['WORKDAY', '日数']);
  });

  it('入れ子では内側の関数、閉じたら外側に戻る', () => {
    expect(at('=WORKDAY(DATE(YEAR(D),MONTH(D),')).toEqual(['DATE', '日']);
    expect(at('=WORKDAY(DATE(YEAR(D),MONTH(D),16),')).toEqual(['WORKDAY', '日数']);
    // 関数でないかっこは、外の関数の引数の中
    expect(at('=WORKDAY(D,(1+')).toEqual(['WORKDAY', '日数']);
  });

  it('いくつでも続けられる引数は「…」、多すぎるときはどれでもない', () => {
    expect(at('=AND(1,1,1,1,')).toEqual(['AND', '…']);
    expect(at('=DAY(D,')).toEqual(['DAY', null]);
  });

  it('関数の外では何も出さない', () => {
    expect(at('=D')).toBeNull();
    expect(at('=DAY(D)')).toBeNull();
    expect(at('=(D+1')).toBeNull();
    expect(at('=RINGO(')).toBeNull();
  });
});
