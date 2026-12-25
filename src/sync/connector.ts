export interface Connector {
  /** つなげずに待っているところなら、すぐにやり直して true を返す */
  retryNow: () => boolean;
  /** やめる（ログアウト・別の人のログイン） */
  stop: () => void;
}

/**
 * つなぎ始める。失敗したら、時間をおいてやり直す（通信が戻ったときや、もう一度ログインを押したときは
 * retryNow ですぐに）。connect に渡す isCurrent は、途中でやめたら false になる
 */
export function startConnecting(
  connect: (isCurrent: () => boolean) => Promise<void>,
  onFail: (error: unknown) => void,
  delayMs = 15_000,
): Connector {
  let stopped = false;
  let waiting = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function run() {
    waiting = false;
    clearTimeout(timer);
    connect(() => !stopped).catch((error: unknown) => {
      if (stopped) return;
      waiting = true;
      timer = setTimeout(run, delayMs);
      onFail(error);
    });
  }

  run();
  return {
    retryNow() {
      if (!waiting) return false;
      run();
      return true;
    },
    stop() {
      stopped = true;
      waiting = false;
      clearTimeout(timer);
    },
  };
}
