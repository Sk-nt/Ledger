import { expect, test, type Page } from '@playwright/test';
import { card, closeTask, expectTaskShown, openTask } from './taskBoard';
import { menu } from './menu';

test.use({ viewport: { width: 1280, height: 800 } });

function iso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

async function openMenu(page: Page, title: string) {
  await card(page, title).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: `「${title}」の操作` });
  await expect(menu).toBeVisible();
  return menu;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
  await addTask(page, '右クリックのタスク');
});

/** 詳細を開いて期日を確かめ、閉じる */
async function expectDue(page: Page, value: string) {
  const panel = await openTask(page, '右クリックのタスク');
  await expect(panel.getByLabel('期日', { exact: true })).toHaveValue(value);
  await closeTask(page);
}

test('右クリックで期日を今日・明日にし、完了にできる', async ({ page }) => {
  await (
    await openMenu(page, '右クリックのタスク')
  )
    .getByRole('menuitem', { name: '今日にする' })
    .click();
  await expectDue(page, iso(0));

  await (
    await openMenu(page, '右クリックのタスク')
  )
    .getByRole('menuitem', { name: '明日にする' })
    .click();
  await expectDue(page, iso(1));

  await (
    await openMenu(page, '右クリックのタスク')
  )
    .getByRole('menuitem', { name: '期日をなくす' })
    .click();
  await expectDue(page, '');

  await (
    await openMenu(page, '右クリックのタスク')
  )
    .getByRole('menuitem', { name: '完了にする' })
    .click();
  // 完了にすると「すべてのタスク」から消え、「完了」へ移る
  await expect(
    page.getByText('「右クリックのタスク」を完了にしました。「完了」で見られます'),
  ).toBeVisible();
  await expect(card(page, '右クリックのタスク')).toHaveCount(0);
  await (await menu(page)).getByRole('link', { name: '完了', exact: true }).click();
  await expect(card(page, '右クリックのタスク')).toBeVisible();
});

test('右クリックで削除でき、「元に戻す」で戻る', async ({ page }) => {
  await (
    await openMenu(page, '右クリックのタスク')
  )
    .getByRole('menuitem', { name: '削除' })
    .click();
  await expect(card(page, '右クリックのタスク')).toHaveCount(0);
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(card(page, '右クリックのタスク')).toBeVisible();
});

test('右クリックで詳細を開ける', async ({ page }) => {
  await card(page, '右クリックのタスク').click({ button: 'right' });
  await page
    .getByRole('menu', { name: '「右クリックのタスク」の操作' })
    .getByRole('menuitem', { name: '詳細を開く' })
    .click();
  await expectTaskShown(page, '右クリックのタスク');
  await page.keyboard.press('Escape');
});
