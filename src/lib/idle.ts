/** 画面を出したあとの空いた時間に動かす（requestIdleCallback がなければ少し待ってから） */
export function whenIdle(run: () => void): void {
  // Safari など requestIdleCallback のないブラウザもあるので、ないこともある形で読む
  const idle: Partial<Pick<Window, 'requestIdleCallback'>> = window;
  if (idle.requestIdleCallback) {
    idle.requestIdleCallback(run, { timeout: 5000 });
  } else {
    window.setTimeout(run, 1500);
  }
}
