import { describe, expect, it } from 'vitest';
import { UnsentError, describeProblem, isAccountProblem } from './problems';

describe('describeProblem', () => {
  it('送れない記録があれば、題名と件数を書く', () => {
    expect(describeProblem(new UnsentError(1, '総務の引き継ぎ'))).toMatch(
      /^「総務の引き継ぎ」をクラウドへ送れません。/,
    );
    expect(describeProblem(new UnsentError(3, '総務の引き継ぎ'))).toMatch(
      /^「総務の引き継ぎ」など 3 件を/,
    );
    expect(describeProblem(new UnsentError(2, null))).toMatch(/^2 件を/);
  });

  it('Firebase の問題は、種類ごとに書き分ける', () => {
    expect(describeProblem({ code: 'permission-denied' })).toContain('許可されていません');
    expect(describeProblem({ code: 'auth/popup-closed-by-user' })).toContain('取りやめました');
    expect(describeProblem(new Error('x'))).toContain('同期できませんでした');
  });
});

describe('isAccountProblem', () => {
  it('どの記録でも断られる問題だけを見分ける', () => {
    expect(isAccountProblem({ code: 'permission-denied' })).toBe(true);
    expect(isAccountProblem({ code: 'invalid-argument' })).toBe(false);
    expect(isAccountProblem(null)).toBe(false);
  });
});
