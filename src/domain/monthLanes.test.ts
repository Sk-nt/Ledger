import { describe, expect, it } from 'vitest';
import { visibleLanes, type MonthWeek } from './monthLanes';

const week = (lanes: number, holiday = false): MonthWeek => ({ lanes, holiday });

describe('visibleLanes', () => {
  it('高さに入るなら、4 段以上でも全部出す', () => {
    // 1 週 160px：33 + 22 × 5 = 143
    expect(visibleLanes([week(4), week(5), week(0)], 480)).toEqual([4, 5, 0]);
  });

  it('入りきらない週だけ、「ほか N 件」の行を空けて減らす', () => {
    // 1 週 160px：33 + 22 × 4 + 18 = 139
    expect(visibleLanes([week(8), week(2)], 320)).toEqual([4, 2]);
  });

  it('祝日の名前の行がある週は、その分だけ減る', () => {
    expect(visibleLanes([week(5, true), week(5)], 324)).toEqual([4, 5]);
  });

  it('低い画面でも 3 段は出す', () => {
    expect(visibleLanes([week(6), week(3)], 100)).toEqual([3, 3]);
  });

  it('ほかの週に合わせて高くなった分も使う', () => {
    // 祝日の週が 33 + 22 + 66 + 18 = 139px になり、4 段（121px）の週も全部入る
    expect(visibleLanes([week(6, true), week(4)], 100)).toEqual([3, 4]);
  });
});
