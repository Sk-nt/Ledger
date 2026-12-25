import { useEffect, useRef } from 'react';

/**
 * 画面を閉じる・隠す直前に呼ぶ（タブを閉じる・再読み込み・別のアプリへ移る）。
 * 閉じるときは続けて 2 回呼ばれることがある
 */
export function useBeforeLeave(handler: () => void): void {
  // 描画のたびに変わりうるので、最新のものを覚えておいて使う
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useEffect(() => {
    const leave = () => {
      handlerRef.current();
    };
    const hide = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);
}
