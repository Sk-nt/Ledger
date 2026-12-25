import { describe, expect, it } from 'vitest';
import { hasInfoRow, visibleLanes, type MonthWeek } from './monthLanes';

const week = (lanes: number, holiday = false): MonthWeek => ({ lanes, holiday });

describe('visibleLanes', () => {
  it('高さに入るなら、4 段以上でも全部出す', () => {
    // 1 週 160px：33 + 22 × 5 = 143
    expect(visibleLanes([week(4), week(5), week(0)], 480).shown).toEqual([4, 5, 0]);
  });

  it('入りきらない週だけ減らす。「ほか N 件」は日付の行に出すので、その分の高さは取らない', () => {
    // 1 週 145px：33 + 22 × 5 = 143
    expect(visibleLanes([week(8), week(2)], 290).shown).toEqual([5, 2]);
  });

  it('祝日の名前も日付の行に出すので、段の数は変わらない', () => {
    expect(visibleLanes([week(5, true), week(5)], 290).shown).toEqual([5, 5]);
  });

  it('1 週が 99px あれば 3 段、それより低いときは 2 段にする', () => {
    expect(visibleLanes([week(6), week(3)], 198).shown).toEqual([3, 3]);
    expect(visibleLanes([week(6), week(3)], 196).shown).toEqual([2, 2]);
  });

  it('2 段も入らない低い画面では、週の高さを保ってスクロールさせる', () => {
    expect(visibleLanes([week(6), week(0)], 100)).toEqual({ shown: [2, 0], minRow: 77 });
  });

  it('マスが狭いときは、祝日の名前か「ほか N 件」のある週だけ、1 行分を空ける', () => {
    // 1 週 121px：分ける行がなければ 33 + 22 × 4 = 121、あれば 33 + 22 + 22 × 3 = 121
    expect(visibleLanes([week(4), week(4, true), week(5)], 363, true)).toEqual({
      shown: [4, 3, 3],
      minRow: 99,
    });
  });
});

describe('hasInfoRow', () => {
  it('広いマスでは、いつも日付の行にまとめる', () => {
    expect(hasInfoRow(week(5, true), 3, false)).toBe(false);
  });

  it('狭いマスでは、祝日の名前か「ほか N 件」があるときだけ分ける', () => {
    expect(hasInfoRow(week(2, true), 2, true)).toBe(true);
    expect(hasInfoRow(week(5), 3, true)).toBe(true);
    expect(hasInfoRow(week(2), 2, true)).toBe(false);
  });
});
