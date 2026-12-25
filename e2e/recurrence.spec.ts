import { expect, test, type Page } from '@playwright/test';
import { menu } from './menu';
import { countShakes, expectShakes } from './shakes';
import { card, cardMenu, closeTask, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function dateOnly(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shortLabel(date: Date): string {
  return `${String(date.getMonth() + 1)}月${String(date.getDate())}日(${WEEKDAYS[date.getDay()] ?? ''})`;
}

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

const panel = (page: Page) => page.getByRole('dialog');
const list = (page: Page) => page.getByRole('region', { name: 'すべてのタスク', exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
});

test('期日がないと繰り返しは選べない', async ({ page }) => {
  await addTask(page, '期日なし');
  await openTask(page, '期日なし');
  await expect(panel(page).getByLabel('繰り返し')).toBeDisabled();
  // 「期日を入れると設定できます」の文言はなくした（2026-12-21 の依頼）
  await expect(panel(page).getByText('期日を入れると設定できます')).toHaveCount(0);
});

test('毎週の繰り返しを完了にすると、次回分ができ、取り消すと消える', async ({ page }) => {
  const today = new Date();
  const nextWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);

  await addTask(page, '週次の振り返り');
  await openTask(page, '週次の振り返り');
  await panel(page).getByLabel('期日', { exact: true }).fill(dateOnly(today));
  await panel(page)
    .getByLabel('繰り返し')
    .selectOption({ label: `毎週 ${WEEKDAYS[today.getDay()] ?? ''}` });
  await expect(panel(page).getByText(`次回分（${shortLabel(nextWeek)}）`)).toBeVisible();

  // 曜日を足せる（今日の曜日は 1 つだけなので外せない）
  await expect(
    panel(page).getByRole('button', { name: `${WEEKDAYS[today.getDay()] ?? ''}曜日` }),
  ).toBeDisabled();
  await closeTask(page);
  await expect(list(page).getByText(/繰り返し：毎週/)).toBeVisible();

  await cardMenu(page, '週次の振り返り', '完了にする');
  await expect(page.getByText(`次回分を作りました（${shortLabel(nextWeek)}）`)).toBeVisible();
  // 完了した方は「完了」へ移り、「すべてのタスク」には繰り返しの印のある次回分だけが残る
  await expect(card(page, '週次の振り返り')).toHaveCount(1);
  await expect(list(page).getByText(/繰り返し：毎週/)).toHaveCount(1);

  // 「完了」で未完了に戻すと、作った次回分は消える
  const nav = await menu(page);
  await nav.getByRole('link', { name: '完了', exact: true }).click();
  await cardMenu(page, '週次の振り返り', '未完了に戻す');
  await expect(card(page, '週次の振り返り')).toHaveCount(0);
  await (await menu(page)).getByRole('link', { name: 'すべてのタスク' }).click();
  await expect(card(page, '週次の振り返り')).toHaveCount(1);
  await expect(list(page).getByText(/繰り返し：毎週/)).toHaveCount(1);
});

test('タスクでも日付のルール（関数の式）で繰り返せ、完了にすると次回分ができる', async ({
  page,
}) => {
  await addTask(page, '月次の締め');
  await openTask(page, '月次の締め');
  await panel(page).getByLabel('期日', { exact: true }).fill(dateOnly(new Date()));
  await panel(page).getByLabel('繰り返し', { exact: true }).selectOption('rule:formula');
  // 予定と同じ式（スプレッドシートの関数）。5 のつく日
  await panel(page).getByRole('combobox', { name: '式', exact: true }).fill('=MOD(DAY(D),10)=5');
  await expect(panel(page).getByText(/^完了にすると、次回分（.+）を作ります$/)).toBeVisible();
  await closeTask(page);
  await expect(list(page).getByText('繰り返し：式「=MOD(DAY(D),10)=5」')).toBeVisible();

  await cardMenu(page, '月次の締め', '完了にする');
  await expect(page.getByText(/^次回分を作りました（.+）$/)).toBeVisible();
  await expect(list(page).getByText('繰り返し：式「=MOD(DAY(D),10)=5」')).toHaveCount(1);
});

test('タスクも、無効な式で確定するとシェイクして知らせ、保存しない', async ({ page }) => {
  await countShakes(page);
  const invalid = '=MOD(DAY(D),0)=5';

  // 追加の画面：繰り返しなしのタスクを作らずに止まる
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const add = page.getByRole('dialog', { name: 'タスクを追加' });
  await add.getByRole('textbox', { name: 'タイトル', exact: true }).fill('月次の締め');
  await add.getByLabel('期日', { exact: true }).fill(dateOnly(new Date()));
  await add.getByLabel('繰り返し', { exact: true }).selectOption('rule:formula');
  const addFormula = add.getByRole('combobox', { name: '式', exact: true });
  await addFormula.fill(invalid);
  await expectShakes(page, 0);
  await add.getByRole('button', { name: '追加する' }).click();
  await expectShakes(page, 1);
  await expect(addFormula).toBeFocused();
  await addFormula.fill('=MOD(DAY(D),10)=5');
  await add.getByRole('button', { name: '追加する' }).click();
  await expect(add).toBeHidden();

  // 編集の画面：Enter でも保存ボタンでも同じで、前の繰り返しは消えない
  await openTask(page, '月次の締め');
  const formula = panel(page).getByRole('combobox', { name: '式', exact: true });
  await formula.fill(invalid);
  await formula.press('Enter');
  await expectShakes(page, 2);
  await panel(page).getByRole('button', { name: '保存', exact: true }).click();
  await expectShakes(page, 3);
  await expect(formula).toBeFocused();
  await panel(page).getByRole('button', { name: 'キャンセル' }).click();
  await expect(list(page).getByText('繰り返し：式「=MOD(DAY(D),10)=5」')).toBeVisible();
});
