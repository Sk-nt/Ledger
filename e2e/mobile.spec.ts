import { expect, test, type Page } from '@playwright/test';
import { card, column, expectTaskShown } from './taskBoard';

/** スマホの画面幅で、主な流れが使えるかを確かめる */

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('＋ボタンで追加し、タップで開く詳細の小窓で編集できる', async ({ page }) => {
  await page.getByRole('button', { name: '新しいタスク' }).first().click();
  await page.keyboard.type('スマホで追加');
  await page.keyboard.press('Enter');
  const target = card(page, 'スマホで追加');
  await expect(target).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // 指では 1 回のタップで開く
  await target.tap();
  const panel = page.getByRole('dialog');
  await expectTaskShown(page, 'スマホで追加');
  await panel.getByRole('button', { name: 'タスクを編集' }).tap();
  await expect(panel.getByRole('textbox', { name: 'タイトル', exact: true })).toHaveValue(
    'スマホで追加',
  );
  const box = await panel.boundingBox();
  // 小窓は画面の幅いっぱい近くまで広がる（左右に 1rem ずつの余白）
  expect(box?.width).toBeGreaterThanOrEqual(340);

  // 狭い画面でも、項目は詳細の 1 列の中にそのまま並ぶ
  await panel.getByLabel('ステータス', { exact: true }).selectOption({ label: '進行中' });
  // 保存すると小窓ごと閉じる（2026-12-21）
  await panel.getByRole('button', { name: '保存', exact: true }).tap();
  await expect(panel).toBeHidden();
  await expect(column(page, '進行中')).toContainText('スマホで追加');
});

test('ボードはページ全体からはみ出さない', async ({ page }) => {
  await page.getByRole('button', { name: '新しいタスク' }).first().click();
  await page.keyboard.type('横幅の確認');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'すべてのタスク' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('設定画面ははみ出さず、操作できる', async ({ page }) => {
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page
    .getByRole('dialog', { name: 'メニュー' })
    .getByRole('button', { name: 'その他のメニュー' })
    .click();
  await page
    .getByRole('dialog', { name: 'その他のメニュー' })
    .getByRole('link', { name: '設定' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();

  // 設定の区分は、メニューの中のサイドパネルから選ぶ
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page
    .getByRole('dialog', { name: 'メニュー' })
    .getByRole('link', { name: 'タグ', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: 'タグ', exact: true })).toBeVisible();
  await page.getByLabel('新しいタグの名前').fill('スマホのタグ');
  await page.getByRole('button', { name: 'タグを追加' }).click();
  await expect(page.getByRole('textbox', { name: 'タグ「スマホのタグ」の名前' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
