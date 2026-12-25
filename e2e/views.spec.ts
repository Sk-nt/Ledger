import { expect, test, type Page } from '@playwright/test';
import { cardTitles, cards, setTaskField } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

async function setStatus(page: Page, title: string, status: string) {
  await setTaskField(page, title, 'ステータス', status);
}

/** フィルターの行の「ステータス」のボタンで、<status> を選ぶ */
async function filterByStatus(page: Page, status: string) {
  await page.getByRole('button', { name: 'ステータス', exact: true }).click();
  await page.getByRole('checkbox', { name: status }).check();
  await page.keyboard.press('Escape');
}

const DETAIL = /^詳細なフィルター\s*(（\s*\d+\s*）)?$/;

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('ステータスのボタンで絞り込め、リロードしても残る。右端の × で解除する', async ({ page }) => {
  await addTask(page, '買い物');
  await addTask(page, '資料作成');
  await setStatus(page, '資料作成', '進行中');

  await filterByStatus(page, '進行中');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('資料作成');
  await expect(page.getByRole('button', { name: 'ステータス：進行中' })).toBeVisible();

  await page.reload();
  await expect(cards(page)).toHaveCount(1);

  // 行の右端の × で、フィルターをまとめて解除する
  await page.getByRole('button', { name: 'フィルターを解除' }).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'ステータス', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'フィルターを解除' })).toHaveCount(0);
});

test('詳細なフィルターでタイトルの文字で絞り込め、欄は外を押すと閉じる', async ({ page }) => {
  await addTask(page, '月次レポート');
  await addTask(page, '歯医者');

  await page.getByRole('button', { name: DETAIL }).click();
  await page.getByRole('button', { name: '条件を追加' }).click();
  const value = page.getByRole('textbox', { name: '条件 1 の値' });
  await value.fill('レポ');
  await expect(cards(page)).toHaveCount(1);
  // 解除の × と紛らわしいので、欄の中に閉じるボタンは置かない
  await expect(page.getByRole('button', { name: 'フィルターの設定を閉じる' })).toHaveCount(0);
  await page.getByRole('heading', { level: 1 }).click();
  await expect(value).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: /^詳細なフィルター\s*（\s*1\s*）$/ }),
  ).toBeVisible();

  await page.getByRole('button', { name: DETAIL }).click();
  await value.fill('存在しない言葉');
  await page.keyboard.press('Escape');
  await expect(page.getByText('条件に合うタスクはありません')).toBeVisible();

  await page.getByRole('button', { name: DETAIL }).click();
  await page.getByRole('button', { name: '条件 1 を削除' }).click();
  await page.keyboard.press('Escape');
  await expect(cards(page)).toHaveCount(2);
});

test('タイトルで並び替え、右の矢印で昇順・降順を入れ替え、× で解除する', async ({ page }) => {
  await addTask(page, 'いちご');
  await addTask(page, 'あんず');
  await addTask(page, 'うめ');

  await page.getByRole('button', { name: 'タイトル', exact: true }).click();
  await expect(page.getByRole('button', { name: 'タイトル', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(() => cardTitles(page)).toEqual(['あんず', 'いちご', 'うめ']);

  await page.getByRole('button', { name: 'タイトルの向き：昇順' }).click();
  await expect.poll(() => cardTitles(page)).toEqual(['うめ', 'いちご', 'あんず']);
  await expect(page.getByRole('button', { name: 'タイトルの向き：降順' })).toBeVisible();

  await page.getByRole('button', { name: '並び替えを解除' }).click();
  await expect(page.getByRole('button', { name: 'タイトル', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.getByRole('button', { name: '並び替えを解除' })).toHaveCount(0);
});

test('グループの切り替えはない（ボードはステータスの列で分ける）', async ({ page }) => {
  await expect(page.getByLabel('グループ')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '表示する列' })).toHaveCount(0);
});

test('ビューを保存する機能はない', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'ビューとして保存' })).toHaveCount(0);
  await expect(page.getByRole('complementary').getByText('ビュー', { exact: true })).toHaveCount(0);
});

test('並び替えの行はボードだけに出し、カレンダー・タイムラインでは出さない', async ({ page }) => {
  const sortRow = page.getByRole('group', { name: '並び替え', exact: true });
  const filterRow = page.getByRole('group', { name: 'フィルター', exact: true });
  await expect(sortRow).toBeVisible();

  for (const layout of ['カレンダー', 'タイムライン']) {
    await page.getByRole('button', { name: layout, exact: true }).click();
    await expect(filterRow).toBeVisible();
    await expect(sortRow).toHaveCount(0);
  }

  await page.getByRole('button', { name: 'ボード', exact: true }).click();
  await expect(sortRow).toBeVisible();
});
