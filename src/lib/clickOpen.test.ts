import { describe, expect, it } from 'vitest';
import { learnInterval } from './clickOpen';

describe('learnInterval', () => {
  it('覚えている間隔どおりなら変えない', () => {
    expect(learnInterval(270, { gap: 180, count: 2, samePlace: true })).toBe(270);
    expect(learnInterval(270, { gap: 400, count: 1, samePlace: true })).toBe(270);
  });

  it('長く空いてもダブルクリックなら、そこまで延ばす', () => {
    expect(learnInterval(270, { gap: 412.3, count: 2, samePlace: false })).toBe(413);
  });

  it('短いのにダブルクリックでなければ縮める。場所がずれていたら、間隔のせいとは限らないので変えない', () => {
    expect(learnInterval(500, { gap: 320.8, count: 1, samePlace: true })).toBe(320);
    expect(learnInterval(500, { gap: 320.8, count: 1, samePlace: false })).toBe(500);
  });

  it('Windows で選べる範囲を出ない', () => {
    expect(learnInterval(270, { gap: 5, count: 1, samePlace: true })).toBe(200);
    expect(learnInterval(270, { gap: 2000, count: 2, samePlace: true })).toBe(900);
  });
});
