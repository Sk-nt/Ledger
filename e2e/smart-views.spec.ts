import { expect, test, type Page } from '@playwright/test';
import { menu } from './menu';
import { card, cardMenu, closeTask, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

/** 今日から days 日後の日付（yyyy-MM-dd、ブラウザと同じ地域の時刻で） */
function dateFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function addTask(page: Page, title: string, due: string | null) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  if (due !== null) {
    const panel = await openTask(page, title);
    await panel.getByLabel('期日', { exact: true }).fill(due);
    await closeTask(page);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await addTask(page, '去年の宿題', dateFromToday(-400));
  await addTask(page, '今日の買い物', dateFromToday(0));
  await addTask(page, 'いつかやる', null);
});

test('サイドバーには「完了」と件数付きの「期限切れ」が出て、「未完了」「今日」「今週」はない', async ({
  page,
}) => {
  await expect((await menu(page)).getByRole('link', { name: '完了', exact: true })).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: /^未完了/ })).toHaveCount(0);
  await expect(
    (await menu(page)).getByRole('link', { name: /^期限切れ\s*（未完了\s*1\s*件）$/ }),
  ).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: /^今日/ })).toHaveCount(0);
  await expect((await menu(page)).getByRole('link', { name: /^今週/ })).toHaveCount(0);

  // 前のアドレスは「すべてのタスク」へ移る
  await page.goto('./#/today');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
});

test('「期限切れ」で完了にすると一覧と件数から消える', async ({ page }) => {
  await (await menu(page)).getByRole('link', { name: /^期限切れ/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '期限切れ' })).toBeVisible();
  await cardMenu(page, '去年の宿題', '完了にする');
  await expect(page.getByText('期限切れのタスクはありません')).toBeVisible();
  await expect(
    (await menu(page)).getByRole('link', { name: '期限切れ', exact: true }),
  ).toBeVisible();
});

test('「すべてのタスク」に完了したタスクは出ず、「完了」に出る（「未完了」はない）', async ({
  page,
}) => {
  await cardMenu(page, 'いつかやる', '完了にする');
  await expect(card(page, 'いつかやる')).toHaveCount(0);
  await expect(card(page, '去年の宿題')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: /^未完了/ })).toHaveCount(0);

  await (await menu(page)).getByRole('link', { name: '完了', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: '完了' })).toBeVisible();
  await expect(card(page, 'いつかやる')).toBeVisible();
  await expect(card(page, '去年の宿題')).toHaveCount(0);
});
