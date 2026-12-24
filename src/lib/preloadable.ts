import { createElement, lazy, useState, type ComponentType } from 'react';

/**
 * 分けて読み込む部品。先に読み込んでおけば（preload）、出すときに待たずに描ける（2026-12-24 の依頼）。
 * React の lazy は、読み込みが済んでいても、はじめて出すときに一度「読み込み中」を挟み、
 * そのあと 0.3 秒ほど待つことがあるので、済んでいるときは部品をそのまま使う
 */
export function preloadable<P extends object>(
  load: () => Promise<ComponentType<P>>,
): { Component: ComponentType<P>; preload: () => void } {
  let loaded: ComponentType<P> | null = null;

  async function start() {
    const component = await load();
    loaded = component;
    return { default: component };
  }

  const Lazy = lazy(start) as unknown as ComponentType<P>;

  function Preloadable(props: P) {
    // 出している途中で読み込みが済んでも、部品を取り替えない（取り替えると中身が作り直される）
    const [Current] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return createElement(Current, props);
  }

  return {
    Component: Preloadable,
    preload: () => {
      if (loaded !== null) return;
      start().catch(() => {
        // 先に読めなくても、出すときにもう一度読む
      });
    },
  };
}
