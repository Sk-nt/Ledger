import { describe, expect, it } from 'vitest';
import { syncNoticeOf } from './notice';

const user = { uid: 'u1', email: null };

describe('syncNoticeOf', () => {
  it('ふだんと、ログインしていないときは何も出さない', () => {
    for (const status of ['connecting', 'sending', 'synced'] as const) {
      expect(syncNoticeOf({ status, user, problem: null, asking: false })).toBeNull();
    }
    expect(
      syncNoticeOf({ status: 'signedOut', user: null, problem: '取りやめました', asking: false }),
    ).toBeNull();
  });

  it('つながらないときは文だけ、直せることがあるときは設定への案内も出す', () => {
    expect(syncNoticeOf({ status: 'offline', user, problem: '切れた', asking: false })).toEqual({
      text: '切れた',
      link: null,
    });
    expect(syncNoticeOf({ status: 'error', user, problem: '困った', asking: false })).toEqual({
      text: '困った',
      link: '設定を開く',
    });
  });

  it('どちらのデータを残すかの答えを待っているときは、つないでいる途中でも知らせる', () => {
    expect(syncNoticeOf({ status: 'connecting', user, problem: null, asking: true })?.link).toBe(
      '選ぶ',
    );
  });
});
