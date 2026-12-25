import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// GitHub Pages では https://sk-nt.github.io/Ledger/ で公開される。
// パスは大文字・小文字を区別するので、リポジトリ名と完全に一致させる。
const BASE_PATH = '/Ledger/';

export default defineConfig({
  base: BASE_PATH,
  plugins: [react(), tailwindcss()],
  build: {
    // すべての部品の一覧。オフライン用に保存するとき、Service Worker（public/sw.js）が読む
    manifest: 'assets.json',
    rolldownOptions: {
      output: {
        // よく変わらないライブラリを別のファイルに分ける（2026-12-21）。アプリを更新しても、
        // こちらはブラウザに残ったものを使えるので、2 回目からの読み込みが軽くなる
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
              priority: 20,
            },
            { name: 'dexie', test: /node_modules[\\/]dexie[\\/]/, priority: 15 },
            { name: 'radix', test: /node_modules[\\/]@radix-ui[\\/]/, priority: 15 },
            { name: 'date-fns', test: /node_modules[\\/]date-fns[\\/]/, priority: 15 },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    // テストでは本物の IndexedDB の代わりにメモリ上の実装を使う
    setupFiles: ['fake-indexeddb/auto'],
  },
});
