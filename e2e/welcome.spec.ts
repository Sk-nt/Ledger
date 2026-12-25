import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test('ログインの画面は、アプリの枠のない別のページ', async ({ page }) => {
  await page.goto('./#/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Ledger へようこそ' })).toBeVisible();
  // サイドバー・上のバーは出さない
  await expect(page.getByRole('navigation', { name: 'メインメニュー' })).toHaveCount(0);
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test.describe('まだ選んでいない端末', () => {
  // この画面へ移るのは、同期の接続先が入ったビルドのときだけ（CI では Variables があれば入る）
  test.skip(
    process.env.SYNC_CONFIGURED !== 'true',
    '同期の接続先がないビルドでは、ログインの画面へ移さない',
  );
  // ほかのテストとちがい、「ログインせずに使う」をまだ選んでいない端末にする
  test.use({ storageState: { cookies: [], origins: [] } });

  test('はじめはログインの画面へ移り、ログインせずに使うと次からは移らない', async ({ page }) => {
    await page.goto('./');
    await expect(page).toHaveURL(/#\/login$/);
    await expect(page.getByRole('button', { name: 'Google でログイン' })).toBeVisible();

    await page.getByRole('button', { name: 'ログインせずに使う' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
    // ログインの確認（Firebase）が終わるのを待ってから、移っていないことを確かめる
    await page.waitForTimeout(2000);
    await expect(page).not.toHaveURL(/#\/login$/);
  });
});
