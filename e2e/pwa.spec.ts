import { expect, test } from '@playwright/test';

// このファイルだけ Service Worker を動かす
test.use({ serviceWorkers: 'allow', viewport: { width: 1280, height: 800 } });

test('マニフェストとアイコンが読み込め、ホーム画面に追加できる形になっている', async ({
  page,
  request,
}) => {
  await page.goto('./#/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).not.toBeNull();
  const manifestUrl = new URL(href ?? '', page.url()).href;
  const manifest = (await (await request.get(manifestUrl)).json()) as {
    name: string;
    display: string;
    start_url: string;
    icons: { src: string; sizes: string }[];
  };
  expect(manifest.name).toBe('Ledger');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  for (const icon of manifest.icons) {
    const response = await request.get(new URL(icon.src, manifestUrl).href);
    expect(response.ok(), icon.src).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
  }
});

test('一度開いたあとは、オフラインでも開けてタスクを追加できる', async ({ page, context }) => {
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
  // Service Worker が準備できて、このページを受け持つまで待つ
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          resolve();
        });
      });
    }
  });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();

  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  await page.keyboard.type('オフラインのタスク');
  await page.keyboard.press('Enter');
  await expect(page.getByText('オフラインのタスク').first()).toBeVisible();
  await context.setOffline(false);
});
