import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('#root 要素が見つかりません');
}

// オフラインでも開けるように、公開版だけ Service Worker を登録する（public/sw.js）
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error: unknown) => {
      console.error('Service Worker を登録できませんでした', error);
    });
  });
}

// アドレスに画面の指定がないとき（アプリとして開いた・サイトの名前だけで開いた）は、Inbox から始める
// （2026-12-25 の依頼）。#/ は「すべてのタスク」のままにして、通知（#/?task=…）や読み込み直しに影響させない
if (window.location.hash === '') window.history.replaceState(null, '', '#/inbox');

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
