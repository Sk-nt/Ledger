import { expect, test } from '@playwright/test';
import { openSettings } from './menu';

test('すべてのタスクが開き、空の状態が表示される', async ({ page }) => {
  await page.goto('./#/');

  await expect(page).toHaveTitle('Ledger');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('開いている間に新しい版が公開されて部品がなくなっても、読み直して画面を開く', async ({
  page,
}) => {
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
  // 前の版の部品がもうない（404）のと同じ形にする。読み直したあとは、ふつうに届く
  let missing = 0;
  await page.route('**/assets/SettingsPage-*.js', async (route) => {
    missing += 1;
    if (missing === 1) await route.fulfill({ status: 404, body: '' });
    else await route.continue();
  });
  await openSettings(page);
  expect(missing).toBe(2);
});
