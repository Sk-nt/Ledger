import { expect, test } from '@playwright/test';

test('すべてのタスクが開き、空の状態が表示される', async ({ page }) => {
  await page.goto('./#/');

  await expect(page).toHaveTitle('Ledger');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});
