import { expect, test, type Locator, type Page } from '@playwright/test';
import { editTask, expectTaskShown } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

const WEEKDAYS = '日月火水木金土';

function shifted(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

function iso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 画面の日付の読み上げ名（例：12月10日(木)） */
function dayLabel(date: Date): string {
  return `${String(date.getMonth() + 1)}月${String(date.getDate())}日(${WEEKDAYS.charAt(date.getDay())})`;
}

/** 同じ週の中で隣の日（土曜なら前の日） */
const step = new Date().getDay() === 6 ? -1 : 1;

function calendar(page: Page) {
  return page.getByRole('region', { name: 'すべてのタスクのカレンダー' });
}

function bar(page: Page, title: string) {
  return calendar(page).getByRole('button', { name: new RegExp(`^${title}`) });
}

async function center(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('要素が見つかりません');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function addOnDay(page: Page, date: Date, title: string) {
  await calendar(page)
    .getByRole('button', { name: `${dayLabel(date)}にタスクを追加` })
    .click();
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

async function dueDateOf(page: Page, title: string): Promise<string> {
  await bar(page, title).click();
  const panel = page.getByRole('dialog');
  await expectTaskShown(page, title);
  await editTask(page);
  const value = await panel.getByLabel('期日', { exact: true }).inputValue();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  return value;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await page.getByRole('button', { name: 'カレンダー', exact: true }).click();
  await expect(calendar(page)).toBeVisible();
});

test('日付の場所を押すと、その日が期日のタスクを追加でき、帯を押すと詳細が開く', async ({
  page,
}) => {
  await addOnDay(page, new Date(), '歯医者');
  await expect(bar(page, '歯医者')).toBeVisible();
  expect(await dueDateOf(page, '歯医者')).toBe(iso(new Date()));
});

test('ドラッグで期日を動かせる', async ({ page }) => {
  await page.getByRole('button', { name: '週', exact: true }).click();
  await addOnDay(page, new Date(), '動かす予定');

  // 日付の場所（その日の枠いっぱいのボタン）を目印に、その日の枠の中へ落とす
  const target = calendar(page).getByRole('button', {
    name: `${dayLabel(shifted(step))}にタスクを追加`,
  });
  const from = await center(bar(page, '動かす予定'));
  const to = await center(target);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y, { steps: 5 });
  await page.mouse.move(to.x, to.y + 40, { steps: 20 });
  await page.mouse.move(to.x, to.y + 42, { steps: 2 });
  await page.mouse.up();
  await page.waitForTimeout(500);

  expect(await dueDateOf(page, '動かす予定')).toBe(iso(shifted(step)));
});

test('前後の月へ移り、「今日」で戻る。日付のないタスクは件数で知らせる', async ({ page }) => {
  const heading = page.getByRole('heading', { level: 2, name: /年.+月$/ });
  const current = await heading.textContent();
  await page.getByRole('button', { name: '次の月' }).click();
  await expect(heading).not.toHaveText(current ?? '');
  await page.getByRole('button', { name: '今日', exact: true }).click();
  await expect(heading).toHaveText(current ?? '');

  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  await page.keyboard.type('いつか');
  await page.keyboard.press('Enter');
  await expect(page.getByText('期日も開始日もないタスク 1 件は')).toBeVisible();
});

test('カレンダーは日・週・月を切り替えられ、今日・今週の予定をここで見る', async ({ page }) => {
  const range = page.getByRole('group', { name: 'カレンダーの範囲' });
  await expect(range.getByRole('button')).toHaveText(['日', '週', '月']);
  await expect(range.getByRole('button', { name: '月' })).toHaveAttribute('aria-pressed', 'true');

  await range.getByRole('button', { name: '日', exact: true }).click();
  // 1 日表示では、その日だけを押して追加できる
  await expect(calendar(page).getByRole('button', { name: /にタスクを追加$/ })).toHaveCount(1);
  await expect(
    calendar(page).getByRole('button', { name: `${dayLabel(new Date())}にタスクを追加` }),
  ).toBeVisible();
  await page.getByRole('button', { name: '次の日' }).click();
  await expect(
    calendar(page).getByRole('button', { name: `${dayLabel(shifted(1))}にタスクを追加` }),
  ).toBeVisible();

  await range.getByRole('button', { name: '週' }).click();
  await expect(calendar(page).getByRole('button', { name: /にタスクを追加$/ })).toHaveCount(7);
});
