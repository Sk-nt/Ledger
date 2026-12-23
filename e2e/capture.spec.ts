import { expect, test, type Page } from '@playwright/test';
import { cards } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

const input = (page: Page) => page.getByRole('textbox', { name: '書き出すこと' });
const rows = (page: Page) =>
  page.getByRole('list', { name: '書き出したもの' }).getByRole('listitem');
const logo = (page: Page) =>
  page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('link', { name: /^書き出し/ });
const dot = (page: Page) => page.getByTestId('capture-dot').filter({ visible: true });

async function write(page: Page, text: string) {
  await input(page).fill(text);
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
}

async function openAllTasks(page: Page) {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'タスク', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
});

test('ロゴから開いて書き、決めるまではほかの画面に出さない', async ({ page }) => {
  await expect(dot(page)).toHaveCount(0);
  await logo(page).click();
  await expect(input(page)).toBeFocused();
  await write(page, '請求書を送る 明日');
  await write(page, 'コピー用紙が少ない');
  await write(page, '田中さんに折り返し');
  await expect(rows(page)).toHaveCount(3);
  await expect(
    rows(page)
      .first()
      .getByRole('button', { name: /の期日を外す$/ }),
  ).toBeVisible();
  await expect(dot(page)).toHaveCount(1);

  // 日付を読み取れたものだけが、すべてのタスクに出る
  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('請求書を送る 明日');

  // 続きから決める（日付のないものだけを聞く）
  await logo(page).click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('button', { name: '全部出した' }).click();
  await expect(page.getByText('あと 2 件')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'コピー用紙が少ない' })).toBeFocused();
  await page.getByRole('button', { name: /^来週/ }).click();
  await expect(page.getByRole('heading', { name: '田中さんに折り返し' })).toBeVisible();
  await page.getByRole('button', { name: 'あとで', exact: true }).click();
  await expect(page.getByRole('heading', { name: '頭の中が空になりました' })).toBeFocused();
  await expect(dot(page)).toHaveCount(0);

  await page.getByRole('link', { name: 'すべてのタスクを見る' }).click();
  await expect(cards(page)).toHaveCount(3);
});

test('W キーで開き、キーボードだけで決められる。元に戻すこともできる', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('w');
  await expect(input(page)).toBeFocused();
  await page.keyboard.type('棚を片付ける');
  // Enter を押していない 1 行も、決める画面に入る
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '全部出した' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '棚を片付ける' })).toBeVisible();
  await page.getByRole('button', { name: /^今日/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '頭の中が空になりました' })).toBeVisible();

  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(page.getByRole('heading', { name: '棚を片付ける' })).toBeVisible();
});

test('日付を選ぶ・ノートにする・捨てる', async ({ page }) => {
  await logo(page).click();
  await write(page, '一つ目');
  await write(page, '二つ目');
  await write(page, '三つ目');
  await expect(rows(page)).toHaveCount(3);
  await page.getByRole('button', { name: '全部出した' }).click();
  await page.getByLabel('日付を選ぶ').fill('2099-01-05');
  await expect(page.getByRole('heading', { name: '二つ目' })).toBeVisible();
  await page.getByRole('button', { name: 'ノートにする' }).click();
  await expect(page.getByRole('heading', { name: '三つ目' })).toBeVisible();
  await page.getByRole('button', { name: '捨てる', exact: true }).click();
  await expect(page.getByRole('heading', { name: '頭の中が空になりました' })).toBeVisible();

  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('一つ目');
  await page.goto('./#/notes');
  await expect(page.getByText('二つ目').first()).toBeVisible();
});

test('複数行を貼ると 1 行が 1 件になり、読み取った日付は外せる', async ({ page }) => {
  await logo(page).click();
  await input(page).evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/plain', '・見積もり 明日\n\n・備品を頼む\n');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: '書き出したこと' }).first()).toHaveValue(
    '見積もり 明日',
  );
  await page.getByRole('button', { name: /の期日を外す$/ }).click();
  await expect(page.getByRole('button', { name: /の期日を外す$/ })).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);

  // 文字を直して日付を書くと、また読み取る
  const second = page.getByRole('textbox', { name: '書き出したこと' }).nth(1);
  await second.fill('備品を頼む 今日');
  await second.press('Enter');
  await expect(page.getByRole('button', { name: /の期日を外す$/ })).toHaveCount(1);
});

test('書きかけの 1 行は、ほかの画面へ移っても残る', async ({ page }) => {
  await logo(page).click();
  await input(page).fill('書きかけ');
  await openAllTasks(page);
  await logo(page).click();
  await expect(input(page)).toHaveValue('書きかけ');
});
