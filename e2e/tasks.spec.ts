import { expect, test, type Page } from '@playwright/test';
import { card, cardMenu, column, expectTaskShown, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

function taskList(page: Page) {
  return page.getByRole('region', { name: 'すべてのタスク', exact: true });
}

async function addTaskWithShortcut(page: Page, title: string) {
  // 見出しをクリックして、入力欄の外にフォーカスがある状態で Q を押す
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await expect(dialog).toBeVisible();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('Q キーで追加でき、リロードしても残っている', async ({ page }) => {
  await addTaskWithShortcut(page, '請求書を送る');
  await expect(taskList(page).getByText('請求書を送る')).toBeVisible();
  await expect(page.getByText('「請求書を送る」を追加しました')).toBeVisible();

  await page.reload();
  await expect(taskList(page).getByText('請求書を送る')).toBeVisible();
});

test('ボタンから期日・時刻つきで追加できる', async ({ page }) => {
  await page.getByRole('main').getByRole('button', { name: '新しいタスク' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await dialog.getByRole('textbox', { name: 'タイトル', exact: true }).fill('歯医者');
  await dialog.getByLabel('期日', { exact: true }).fill('2030-01-15');
  await dialog.getByLabel('期日の時刻').fill('10:30');
  await dialog.getByRole('button', { name: '追加する' }).click();

  const list = taskList(page);
  await expect(list.getByText('歯医者')).toBeVisible();
  await expect(list.getByText('2030年1月15日(火) 10:30')).toBeVisible();
});

test('タイトルが空のあいだは「追加する」を押せず、入れると押せる', async ({ page }) => {
  await page.getByRole('main').getByRole('button', { name: '新しいタスク' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  const submit = dialog.getByRole('button', { name: '追加する' });
  await expect(submit).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'タイトル', exact: true }).fill('  ');
  await expect(submit).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'タイトル', exact: true }).fill('書類');
  await expect(submit).toBeEnabled();
});

test('詳細パネルと同じ項目・メモ・サブタスクを指定して追加できる', async ({ page }) => {
  await page.getByRole('main').getByRole('button', { name: '新しいタスク' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await dialog.getByRole('textbox', { name: 'タイトル', exact: true }).fill('出張の準備');
  await dialog.getByLabel('ステータス', { exact: true }).selectOption({ label: '進行中' });
  await dialog.getByLabel('開始日', { exact: true }).fill('2030-02-01');
  await dialog.getByLabel('期日', { exact: true }).fill('2030-02-03');
  // 色はタイトルの左の丸から選ぶ
  await dialog.getByRole('button', { name: /^色：/ }).click();
  await page.getByRole('radiogroup', { name: '色' }).getByTitle('グリーン').click();
  await expect(dialog.getByRole('button', { name: '色：グリーン' })).toBeVisible();
  await dialog.getByRole('textbox', { name: 'タグを追加' }).fill('仕事');
  await dialog.getByRole('textbox', { name: 'タグを追加' }).press('Enter');
  await expect(dialog.getByRole('button', { name: 'タグ「仕事」を外す' })).toBeVisible();
  await dialog.getByLabel('メモ', { exact: true }).fill('持ち物を確認');
  const subtask = dialog.getByRole('textbox', { name: 'サブタスクを追加' });
  // 「サブタスクを追加」を押すと名前の欄が出る（2026-12-21）
  if ((await subtask.count()) === 0) {
    await dialog.getByRole('button', { name: 'サブタスクを追加' }).click();
  }
  await subtask.fill('切符を取る');
  await subtask.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('切符を取る', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await expect(dialog).toBeHidden();

  const panel = await openTask(page, '出張の準備');
  await expect(
    panel.getByLabel('ステータス', { exact: true }).locator('option:checked'),
  ).toHaveText('進行中');
  await expect(panel.getByLabel('開始日', { exact: true })).toHaveValue('2030-02-01');
  await expect(panel.getByLabel('期日', { exact: true })).toHaveValue('2030-02-03');
  await expect(panel.getByRole('button', { name: '色：グリーン' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'タグ「仕事」を外す' })).toBeVisible();
  await expect(panel).toContainText('持ち物を確認');
  await expect(panel.getByRole('list', { name: 'サブタスク' })).toContainText('切符を取る');
});

test('入力欄の中で Q を押してもダイアログは開かない', async ({ page }) => {
  await addTaskWithShortcut(page, 'メモ');
  const panel = await openTask(page, 'メモ');
  const input = panel.getByRole('textbox', { name: 'タイトル', exact: true });
  await input.press('End');
  await input.press('q');
  await expect(input).toHaveValue('メモq');
  await expect(page.getByRole('dialog', { name: 'タスクを追加' })).toBeHidden();
});

test('右クリックメニューで完了・未完了を切り替えられる', async ({ page }) => {
  await addTaskWithShortcut(page, '洗濯');
  await cardMenu(page, '洗濯', '完了にする');
  // 完了にすると「すべてのタスク」から消え、「完了」に出る
  await expect(card(page, '洗濯')).toHaveCount(0);
  await page.goto('./#/done');
  await expect(card(page, '洗濯')).toBeVisible();

  // 「完了」で戻すと、「すべてのタスク」に戻る
  await cardMenu(page, '洗濯', '未完了に戻す');
  await expect(card(page, '洗濯')).toHaveCount(0);
  await page.goto('./');
  await expect(column(page, '未着手')).toContainText('洗濯');
});

test('詳細で名前を変更できる（タイトルで Enter を押すと保存して、見るだけの表示に戻る）', async ({
  page,
}) => {
  await addTaskWithShortcut(page, '買い物');
  const panel = await openTask(page, '買い物');
  await panel.getByRole('textbox', { name: 'タイトル', exact: true }).fill('夕飯の買い物');
  await page.keyboard.press('Enter');
  await expectTaskShown(page, '夕飯の買い物');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(card(page, '夕飯の買い物')).toBeVisible();
});

test('削除すると一覧から消え、「元に戻す」で戻せる', async ({ page }) => {
  await addTaskWithShortcut(page, '残すタスク');
  await addTaskWithShortcut(page, '消すタスク');

  await cardMenu(page, '消すタスク', '削除');
  await expect(card(page, '消すタスク')).toHaveCount(0);
  await expect(page.getByText('「消すタスク」を削除しました')).toBeVisible();

  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(card(page, '消すタスク')).toBeVisible();
  await expect(card(page, '残すタスク')).toBeVisible();
});
