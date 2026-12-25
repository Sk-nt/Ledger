import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1600, height: 900 } });

function quickCalendar(page: Page) {
  return page.getByRole('region', { name: /^\d{4}年\d{1,2}月$/ });
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('広い画面では右にクイックカレンダーが出て、今日の予定を押すと詳細が開く', async ({ page }) => {
  const calendar = quickCalendar(page);
  await expect(calendar.getByRole('heading', { name: '今日の予定' })).toBeVisible();
  await expect(calendar.getByText('予定はありません')).toBeVisible();

  // 期日を今日にしたタスクを足す
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type('朝会');
  const now = new Date();
  const today = `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await dialog.getByLabel('期日', { exact: true }).fill(today);
  await dialog.getByLabel('期日の時刻').fill('09:30');
  await dialog.getByRole('textbox').first().press('Enter');
  await expect(dialog).toBeHidden();

  const item = calendar.getByRole('button', { name: '09:30 朝会' });
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('朝会');
  await page.keyboard.press('Escape');

  await calendar.getByRole('button', { name: '次の週' }).click();
  await expect(calendar.getByRole('heading', { name: /の予定$/ })).not.toHaveText('今日の予定');
  await calendar.getByRole('button', { name: '今日', exact: true }).click();
  await expect(calendar.getByRole('heading', { name: '今日の予定' })).toBeVisible();
});

test('狭い画面ではクイックカレンダーを出さない', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('heading', { name: '今日の予定' })).toBeHidden();
});

test('予定もタスクと一緒に出て、押すと予定の小窓が開く', async ({ page }) => {
  const now = new Date();
  const today = `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'カレンダー', exact: true })
    .click();
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  const eventDialog = page.getByRole('dialog', { name: '予定を作成' });
  await eventDialog.getByRole('textbox', { name: 'タイトル' }).fill('歯医者');
  await eventDialog.getByLabel('開始日').fill(today);
  await eventDialog.getByRole('checkbox', { name: '終日' }).uncheck();
  await eventDialog.getByLabel('開始時刻').fill('08:15');
  await eventDialog.getByLabel('終了時刻').fill('09:00');
  await eventDialog.getByRole('button', { name: '保存' }).click();
  await expect(eventDialog).toBeHidden();

  // 「（予定）」は読み上げ用の見えない文字（sr-only）。位置を絶対指定するのでブロック扱いになり、
  // 名前を作るときに前に空白が入る（「08:15 歯医者 （予定）」）。空白のあるなしは問わない
  const item = quickCalendar(page).getByRole('button', { name: /^08:15 歯医者\s*（予定）$/ });
  await expect(item).toBeVisible();
  await item.click();
  // 見るだけの表示で開く（小窓の名前は予定の名前）
  await expect(page.getByRole('dialog', { name: '歯医者' })).toBeVisible();
});
