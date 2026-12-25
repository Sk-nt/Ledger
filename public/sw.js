/*
 * Ledger の Service Worker（オフラインで開けるようにする）
 *
 * - 画面（HTML）：まずネットから取り、取れなければ保存しておいたものを使う。
 *   いつも最新の画面が届くので、更新のお知らせは要らない
 * - assets/ のファイル：名前に内容のハッシュが入っていて中身が変わらないので、保存したものを優先する。
 *   まだ開いていない画面の部品も、一覧（assets.json。ビルドのときに作る）を見てすべて保存しておく
 * - データは IndexedDB にあり、ここでは扱わない
 */
const CACHE = 'kinari-v1';
const SHELL = ['./', 'manifest.webmanifest', 'favicon.svg', 'icons/icon-192.png'];

const scopeUrl = new URL(self.registration.scope);
// JS モジュールの読み込みには Origin ヘッダーが付くので、Vary を無視して探す
const MATCH = { ignoreVary: true };

/** HTML の中から assets/ のファイルを探す */
function assetUrls(html) {
  const urls = new Set();
  for (const match of html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)) {
    urls.add(new URL(match[1], scopeUrl).href);
  }
  return [...urls];
}

/** 部品の一覧から、すべての画面の assets/ のファイルを集める */
async function allAssetUrls() {
  const response = await fetch(new URL('assets.json', scopeUrl).href, { cache: 'no-cache' });
  if (!response.ok) throw new Error('部品の一覧を読めませんでした');
  const urls = new Set();
  for (const { file, css = [], assets = [] } of Object.values(await response.json())) {
    for (const path of [file, ...css, ...assets]) urls.add(new URL(path, scopeUrl).href);
  }
  return urls;
}

/**
 * 最新の画面と、すべての部品を保存する。使わなくなった古い部品は消す。
 * 途中で失敗したら古い部品を残し、次に開いたときにやり直す
 */
async function storeShell(response) {
  const cache = await caches.open(CACHE);
  const html = await response.clone().text();
  await cache.put(scopeUrl.href, response);
  const store = (urls) =>
    Promise.all(
      [...urls].map(async (url) => {
        if (!(await cache.match(url, MATCH))) await cache.add(url);
      }),
    );
  const first = assetUrls(html);
  await store(first);
  const keep = await allAssetUrls();
  // 公開の途中で、画面と一覧の版が違うことがある。次に開いたときにやり直す
  if (first.some((url) => !keep.has(url))) return;
  await store(keep);
  // 前の版の画面がまだ開いているかもしれない間は、古い部品を消さない（その画面から移れるように）
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.length > 1) return;
  for (const request of await cache.keys()) {
    if (request.url.includes('/assets/') && !keep.has(request.url)) await cache.delete(request);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL.slice(1).map((path) => new URL(path, scopeUrl).href));
      // 部品をすべて保存できなくても、使い始める（残りは次に開いたとき）
      await storeShell(await fetch(scopeUrl.href, { cache: 'no-cache' })).catch((error) => {
        console.error('オフライン用の保存が終わりませんでした', error);
      });
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scopeUrl.origin || !url.href.startsWith(scopeUrl.href)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) event.waitUntil(storeShell(response.clone()).catch(() => undefined));
          return response;
        } catch {
          const cached = await caches.match(scopeUrl.href, MATCH);
          return cached ?? Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request, MATCH);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && url.pathname.includes('/assets/')) {
        const cache = await caches.open(CACHE);
        event.waitUntil(cache.put(request, response.clone()));
      }
      return response;
    })(),
  );
});

// 通知を押したら、開いている Ledger を前に出してその画面へ。なければ新しく開く（2026-12-18）
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? './', scopeUrl).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => client.url.startsWith(scopeUrl.href));
      if (open) {
        await open.focus();
        await open.navigate(url);
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
