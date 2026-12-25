import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startConnecting } from './connector';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** 決めた回数だけ失敗してから、つながる */
function flaky(failures: number) {
  let calls = 0;
  const connect = () => {
    calls += 1;
    return calls <= failures ? Promise.reject(new Error('unavailable')) : Promise.resolve();
  };
  return { connect, calls: () => calls };
}

describe('startConnecting', () => {
  it('失敗したら知らせ、時間をおいてつながるまでやり直す', async () => {
    const { connect, calls } = flaky(2);
    let failed = 0;
    startConnecting(
      connect,
      () => {
        failed += 1;
      },
      1000,
    );
    await vi.advanceTimersByTimeAsync(999);
    expect([calls(), failed]).toEqual([1, 1]);
    await vi.advanceTimersByTimeAsync(1);
    expect([calls(), failed]).toEqual([2, 2]);
    await vi.advanceTimersByTimeAsync(1000);
    expect([calls(), failed]).toEqual([3, 2]);
    // つながったあとは、やり直さない
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls()).toBe(3);
  });

  it('待っている間に通信が戻ったら、すぐにやり直す。つながったあとは何もしない', async () => {
    const { connect, calls } = flaky(1);
    const connector = startConnecting(connect, () => undefined, 1000);
    expect(connector.retryNow()).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(connector.retryNow()).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls()).toBe(2);
    expect(connector.retryNow()).toBe(false);
  });

  it('やめたら、やり直さず、途中の処理にもやめたことが伝わる', async () => {
    let isCurrent = () => true;
    let fail: (error: Error) => void = () => undefined;
    let failed = 0;
    const connector = startConnecting(
      (current) => {
        isCurrent = current;
        return new Promise<void>((_resolve, reject) => {
          fail = reject;
        });
      },
      () => {
        failed += 1;
      },
      1000,
    );
    expect(isCurrent()).toBe(true);
    connector.stop();
    expect(isCurrent()).toBe(false);
    fail(new Error('unavailable'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(failed).toBe(0);
    expect(connector.retryNow()).toBe(false);
  });
});
