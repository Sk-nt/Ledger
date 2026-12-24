import { expect, type Page } from '@playwright/test';

/** 式の欄がシェイクした回数を数え始める（ページの <html> に書いておく） */
export async function countShakes(page: Page) {
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.shakes = '0';
    document.addEventListener('animationstart', (event) => {
      if (event.animationName === 'shake') {
        root.dataset.shakes = String(Number(root.dataset.shakes) + 1);
      }
    });
  });
}

export async function expectShakes(page: Page, count: number) {
  await expect(page.locator('html')).toHaveAttribute('data-shakes', String(count));
  // 次の確定でもう一度シェイクできるよう、終わるのを待つ
  await expect(page.locator('.animate-shake')).toHaveCount(0);
}
