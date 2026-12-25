import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './menu';
import { closeTask, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page, screen: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const problems = results.violations.map((violation) => {
    const targets = violation.nodes
      .slice(0, 3)
      .map((node) => node.target.join(' '))
      .join(' | ');
    return `${violation.id}（${violation.impact ?? '-'}）${violation.help} → ${targets}`;
  });
  expect(problems, `${screen}でアクセシビリティの問題が見つかりました`).toEqual([]);
}

const html = (page: Page) => page.locator('html');

test('設定でダークを選ぶと切り替わり、読み込み直しても残る', async ({ page }) => {
  await page.goto('./#/settings/theme');
  await expect(html(page)).not.toHaveClass(/dark/);
  await page.getByRole('radio', { name: 'ダーク' }).check();
  await expect(html(page)).toHaveClass(/dark/);
  await page.reload();
  await expect(html(page)).toHaveClass(/dark/);
  await expect(page.getByRole('radio', { name: 'ダーク' })).toBeChecked();

  await page.getByRole('radio', { name: 'ライト' }).check();
  await expect(html(page)).not.toHaveClass(/dark/);
});

test.describe('OS がダークのとき', () => {
  test.use({ colorScheme: 'dark' });

  test('「システムに合わせる」ならダークになり、色のコントラストも保たれる', async ({ page }) => {
    await page.goto('./#/');
    await expect(html(page)).toHaveClass(/dark/);

    await page.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('q');
    await page.keyboard.type('暗い画面のタスク');
    await page.keyboard.press('Enter');
    const panel = await openTask(page, '暗い画面のタスク');
    await panel.getByLabel('期日', { exact: true }).fill('2020-01-01');
    await panel.getByRole('textbox', { name: 'タグを追加' }).fill('仕事');
    await page.keyboard.press('Enter');
    await expectAccessible(page, 'ダークのタスクの詳細');
    await closeTask(page);

    await expectAccessible(page, 'ダークのボード');

    await page.getByRole('button', { name: 'カレンダー', exact: true }).click();
    await expectAccessible(page, 'ダークのカレンダー');

    await openSettings(page, '表示テーマ');
    await expect(page.getByRole('radio', { name: 'システムに合わせる' })).toBeChecked();
    await expectAccessible(page, 'ダークの設定');

    await page.getByRole('radio', { name: 'ライト' }).check();
    await expect(html(page)).not.toHaveClass(/dark/);
  });
});
