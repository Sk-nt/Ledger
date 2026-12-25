import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './menu';
import { cardMenu, cards, closeTask, openTask, setTaskField } from './taskBoard';

/**
 * axe-core で WCAG 2.2 AA までの自動で調べられる項目を点検する。
 * 自動点検で見つかるのは一部なので、キーボード操作は keyboard.spec.ts で別に確かめる。
 */

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// 色の移り変わりの途中で点検しないよう、動きを止める
test.use({ reducedMotion: 'reduce' });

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

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

/** 色々な状態のタスクを用意する（期限切れ・タグ付き・完了・ゴミ箱） */
async function seed(page: Page) {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
  await addTask(page, '資料を作る');
  await addTask(page, '請求書を送る');
  await addTask(page, '古いタスク');
  const panel = await openTask(page, '資料を作る');
  await panel.getByLabel('期日', { exact: true }).fill('2020-01-01');
  await panel.getByRole('textbox', { name: 'タグを追加' }).fill('仕事');
  await page.keyboard.press('Enter');
  await closeTask(page);
  await setTaskField(page, '請求書を送る', 'ステータス', '完了');
  await cardMenu(page, '古いタスク', '削除');
  // 完了にした「請求書を送る」は「すべてのタスク」には出ない
  await expect(cards(page)).toHaveCount(1);
}

test.describe('PC', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('すべてのタスク（ボード・タイムライン）', async ({ page }) => {
    await seed(page);
    await expect(page.getByRole('region', { name: 'すべてのタスク' })).toBeVisible();
    await expectAccessible(page, 'ボード');

    await page.getByRole('button', { name: 'タイムライン', exact: true }).click();
    await expect(page.getByRole('region', { name: 'すべてのタスクのタイムライン' })).toBeVisible();
    await expectAccessible(page, 'タイムライン');
    await page.getByRole('button', { name: 'ボード', exact: true }).click();
  });

  test('ダイアログとポップオーバー', async ({ page }) => {
    await seed(page);

    await page.getByRole('button', { name: /^詳細なフィルター\s*(（\s*\d+\s*）)?$/ }).click();
    await page.getByRole('button', { name: '条件を追加' }).click();
    await expectAccessible(page, '詳細なフィルター');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'ステータス', exact: true }).click();
    await expectAccessible(page, 'ステータスで絞り込む');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'タイトル', exact: true }).click();
    await expectAccessible(page, '並び替え');
    await page.getByRole('button', { name: '並び替えを解除' }).click();

    await page.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('q');
    await expect(page.getByRole('dialog', { name: 'タスクを追加' })).toBeVisible();
    await expectAccessible(page, 'クイック追加');
    await page.keyboard.press('Escape');

    await openTask(page, '資料を作る');
    await expectAccessible(page, 'タスクの詳細');
  });

  test('Drop', async ({ page }) => {
    await page.goto('./#/inbox');
    const input = page.getByRole('textbox', { name: 'タイトル', exact: true });
    await input.fill('請求書を送る 今日');
    await input.press('Enter');
    await expect(page.getByRole('list', { name: '今日のどこかで' })).toBeVisible();
    await input.fill('コピー用紙が少ない');
    await input.press('Enter');
    await expect(page.getByRole('list', { name: 'Inbox', exact: true })).toBeVisible();
    await input.fill('見積もりを頼む');
    await input.press('Enter');
    await page.getByRole('button', { name: '「見積もりを頼む」は 1 週間後に聞く' }).click();
    await page.getByRole('button', { name: 'あとで聞く 1 件' }).click();
    await page.getByRole('button', { name: '「見積もりを頼む」をいま決める' }).click();
    await input.fill('書きかけ');
    await input.press('Tab');
    await expect(page.getByRole('textbox', { name: 'メモ', exact: true })).toBeFocused();
    await expectAccessible(page, 'Drop');
    await page.getByRole('button', { name: '「コピー用紙が少ない」のほかの整理' }).click();
    await expect(page.getByRole('button', { name: 'ノートにする' })).toBeVisible();
    await expectAccessible(page, 'ほかの整理');
    await page.keyboard.press('Escape');
    const row = page.getByRole('button', { name: 'コピー用紙が少ない', exact: true });
    await row.click({ button: 'right' });
    await expect(page.getByText('いつやりますか？')).toBeVisible();
    await expectAccessible(page, '選んで、右クリックの整理');
    await page.keyboard.press('Escape');
    await row.dblclick();
    await expect(page.getByRole('dialog', { name: 'Inbox を編集' })).toBeVisible();
    await expectAccessible(page, 'Inbox を編集');
  });

  test('設定', async ({ page }) => {
    await seed(page);

    await openSettings(page, 'ゴミ箱');
    await expect(page.getByRole('list', { name: 'ゴミ箱のタスク' })).toBeVisible();
    await expectAccessible(page, '設定');
    await openSettings(page, '日付の式');
    await expectAccessible(page, '設定の日付の式');
    await openSettings(page, '通知');
    await expect(page.getByRole('checkbox', { name: '通知を使う' })).toBeVisible();
    await expectAccessible(page, '設定の通知');
    await openSettings(page, 'ステータス');

    await page.getByRole('button', { name: '「完了」を削除' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expectAccessible(page, 'ステータスの削除確認');
  });
});

test.describe('スマホ', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('ボード・メニュー・詳細', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: '新しいタスク' }).first().click();
    await page.keyboard.type('スマホのタスク');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'すべてのタスク' })).toBeVisible();
    await expectAccessible(page, 'スマホのボード');

    await page.getByRole('button', { name: 'メニューを開く' }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
    await expectAccessible(page, 'スマホのメニュー');
    await page.keyboard.press('Escape');

    // 指で操作する画面ではないので、ここでもダブルクリックで開く
    await openTask(page, 'スマホのタスク');
    await expectAccessible(page, 'スマホの詳細');
  });
});
