import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cardMenu, closeTask, expectTaskShown, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

function palette(page: Page) {
  return page.getByRole('dialog', { name: 'コマンドパレット' });
}

async function openPalette(page: Page) {
  await page.keyboard.press('Control+k');
  await expect(palette(page)).toBeVisible();
  return palette(page).getByRole('combobox');
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  // 画面ができてから（キー操作を受け付けるようになってから）始める
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
});

test('Ctrl + K で開き、画面の名前を入れて Enter で移動する', async ({ page }) => {
  const input = await openPalette(page);
  await expect(input).toBeFocused();
  await input.fill('せってい');
  await expect(palette(page).getByRole('option', { name: /設定/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Enter');
  await expect(palette(page)).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
});

test('タイトルはカタカナ・ひらがなを区別せずに探せ、選ぶと詳細が開く', async ({ page }) => {
  await addTask(page, 'カイギの資料');
  await addTask(page, '買い物');
  const input = await openPalette(page);
  await input.fill('かいぎ');
  const option = palette(page).getByRole('option', { name: /カイギの資料/ });
  await expect(option).toBeVisible();
  await expect(palette(page).getByRole('option', { name: /買い物/ })).toHaveCount(0);
  await option.click();
  await expectTaskShown(page, 'カイギの資料');
});

test('メモの中身でも探せ、抜粋を表示する', async ({ page }) => {
  await addTask(page, '旅行の準備');
  await openTask(page, '旅行の準備');
  await page
    .getByRole('dialog')
    .getByRole('textbox', { name: 'メモ', exact: true })
    .fill('- [ ] パスポートを探す');
  await closeTask(page);

  const input = await openPalette(page);
  await input.fill('ぱすぽーと');
  const option = palette(page).getByRole('option', { name: /旅行の準備/ });
  await expect(option).toContainText('パスポートを探す');
});

test('矢印キーで選び、「新しいタスク」から追加ダイアログを開ける。Esc で閉じる', async ({
  page,
}) => {
  let input = await openPalette(page);
  await input.fill('ついか');
  await expect(palette(page).getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(palette(page).getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'タスクを追加' })).toBeVisible();
  await page.keyboard.press('Escape');

  input = await openPalette(page);
  await input.fill('見つからない言葉');
  await expect(palette(page).getByText('見つかりませんでした')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(palette(page)).toBeHidden();
});

test('左の検索アイコンで中央に検索の小窓が開き、タスク・ノート・予定を探せる', async ({ page }) => {
  // 上部メニューに検索窓はない
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  await page.keyboard.type('探すタスク');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'タスクを追加' })).toBeHidden();

  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('button', { name: '検索', exact: true })
    .click();
  await expect(palette(page)).toBeVisible();
  const input = palette(page).getByRole('combobox');
  await expect(input).toBeFocused();
  // 何も打っていないときは、最近変えたものを出す
  await expect(palette(page).getByRole('group', { name: '最近' })).toContainText('探すタスク');
  await input.fill('探す');
  await expect(palette(page).getByRole('group', { name: 'タスク' })).toContainText('探すタスク');
  await page.keyboard.press('Escape');
  await expect(palette(page)).toBeHidden();
});

test('Inbox に書いたままのものも見つかり、選ぶとその編集の窓が開く', async ({ page }) => {
  await page.goto('./#/inbox');
  const title = page.getByRole('textbox', { name: 'タイトル', exact: true });
  await title.fill('コピー用紙を頼む');
  await title.press('Enter');
  await expect(title).toHaveValue('');
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();

  const input = await openPalette(page);
  await input.fill('こぴー');
  const option = palette(page).getByRole('option', { name: /コピー用紙を頼む/ });
  await expect(option).toContainText('Inbox');
  await option.click();
  const editor = page.getByRole('dialog', { name: 'Inbox を編集' });
  await expect(editor.getByRole('textbox', { name: 'タイトル' })).toHaveValue('コピー用紙を頼む');
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();

  // 読み込み直しても、閉じた窓はまた開かない
  await page.reload();
  await expect(page.getByRole('button', { name: 'コピー用紙を頼む', exact: true })).toBeVisible();
  await expect(editor).toHaveCount(0);
});

test('ノートは当たった文と置き場所・日付が出て、期間でも絞れる。なければ Inbox に書ける', async ({
  page,
}) => {
  await page.goto('./#/notes');
  await page.getByRole('main').getByRole('button', { name: '新しいノート' }).first().click();
  await page.getByRole('textbox', { name: 'ノートのタイトル' }).fill('部長打ち合わせ');
  await page.getByRole('textbox', { name: '本文' }).fill('宿題は見積もりを 2 社から取ること');
  await expect(page.getByRole('textbox', { name: '本文' })).toContainText('見積もり');
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();

  const input = await openPalette(page);
  await input.fill('見積');
  const note = palette(page).getByRole('option', { name: /部長打ち合わせ/ });
  await expect(note).toContainText('見積もりを 2 社から取る');
  await expect(note).toContainText('今日');
  await expect(note.locator('mark')).toHaveText('見積');

  // 期間はボタンでも、言葉でも選べる。もう一度押すと外れる
  const period = palette(page).getByRole('group', { name: '直した日で絞る' });
  await period.getByRole('button', { name: '先週' }).click();
  await expect(input).toBeFocused();
  await expect(note).toHaveCount(0);
  await period.getByRole('button', { name: '先週' }).click();
  await expect(note).toBeVisible();
  await input.fill('今週');
  await expect(period.getByRole('button', { name: '今週' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(note).toBeVisible();
  await expectAccessible(page);

  await input.fill('電卓を返す');
  await expect(palette(page).getByText('見つかりませんでした')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('「電卓を返す」を Inbox に書きました')).toBeVisible();
  await page.goto('./#/inbox');
  await expect(page.getByRole('button', { name: '電卓を返す', exact: true })).toBeVisible();
});

test('ゴミ箱の中のものも、いちばん下に分けて見つかる', async ({ page }) => {
  await addTask(page, '古い見積もり');
  await cardMenu(page, '古い見積もり', '削除');
  const input = await openPalette(page);
  await input.fill('見積');
  const trash = palette(page).getByRole('group', { name: 'ゴミ箱' });
  await expect(trash.getByRole('option')).toContainText('タスク・あと 30 日で削除');
  await trash.getByRole('option').click();
  await expect(page.getByRole('heading', { level: 2, name: 'ゴミ箱' })).toBeVisible();
});
