import { expect, test, type Page } from '@playwright/test';
import { cards, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

const title = (page: Page) => page.getByRole('textbox', { name: 'タイトル', exact: true });
const memo = (page: Page) => page.getByRole('textbox', { name: 'メモ', exact: true });
const inboxCards = (page: Page) =>
  page.getByRole('list', { name: '書き出したもの' }).getByRole('listitem');
const card = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const editor = (page: Page) => page.getByRole('dialog', { name: 'Inbox を編集' });
const logo = (page: Page) =>
  page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('link', { name: /^Inbox/ });
const dot = (page: Page) => page.getByTestId('capture-dot').filter({ visible: true });

async function write(page: Page, text: string) {
  await title(page).fill(text);
  await title(page).press('Enter');
  await expect(title(page)).toHaveValue('');
}

async function organize(page: Page, name: string, choice: 'あとで' | 'ノートにする' | 'ゴミ箱') {
  await page.getByRole('button', { name: `「${name}」を整理する` }).click();
  await page
    .getByRole('dialog', { name: `「${name}」を整理する` })
    .getByRole('button', { name: choice })
    .click();
  await expect(page.getByRole('button', { name: `「${name}」を整理する` })).toHaveCount(0);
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

test('書くとカードになり、整理するまではほかの画面に出さない', async ({ page }) => {
  await expect(dot(page)).toHaveCount(0);
  await logo(page).click();
  await expect(title(page)).toBeFocused();
  await write(page, '請求書を送る 明日');
  await write(page, 'コピー用紙が少ない');
  await expect(inboxCards(page)).toHaveCount(2);
  // 新しいものが先頭
  await expect(inboxCards(page).first()).toContainText('コピー用紙が少ない');
  await expect(inboxCards(page).first().getByText('今日', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /の期日を外す$/ })).toHaveCount(1);
  await expect(dot(page)).toHaveCount(1);

  // 日付を読み取れたものだけが、すべてのタスクに出る
  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('請求書を送る 明日');

  await logo(page).click();
  await expect(inboxCards(page)).toHaveCount(1);
  await organize(page, 'コピー用紙が少ない', 'あとで');
  await expect(title(page)).toBeFocused();
  await expect(dot(page)).toHaveCount(0);
  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(2);
});

test('メモは、タスクのメモにもノートの本文にもなる', async ({ page }) => {
  await logo(page).click();
  await title(page).fill('備品の注文');
  await memo(page).fill('コピー用紙');
  await memo(page).press('Shift+Enter');
  await memo(page).pressSequentially('ホチキスの針');
  await memo(page).press('Enter');
  await expect(memo(page)).toHaveValue('');
  await expect(title(page)).toBeFocused();
  await expect(inboxCards(page).getByText('コピー用紙 ホチキスの針')).toBeVisible();
  await organize(page, '備品の注文', 'あとで');

  await title(page).fill('会議で聞いたこと');
  await memo(page).fill('来期の予定\n担当の変更');
  await memo(page).press('Enter');
  await organize(page, '会議で聞いたこと', 'ノートにする');

  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(1);
  const panel = await openTask(page, '備品の注文');
  await expect(panel.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue(
    'コピー用紙\nホチキスの針',
  );

  await page.goto('./#/notes');
  await page.reload();
  await page
    .getByRole('main')
    .getByRole('link', { name: /^会議で聞いたこと/ })
    .dblclick();
  // 改行が段落として残る
  await expect(page.getByRole('main').getByText('来期の予定', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText('担当の変更', { exact: true })).toBeVisible();
});

test('W キーで開き、キーボードだけで整理して元に戻せる', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('w');
  await expect(title(page)).toBeFocused();
  await page.keyboard.type('棚を片付ける');
  await page.keyboard.press('Enter');
  await expect(inboxCards(page)).toHaveCount(1);
  await page.getByRole('button', { name: '「棚を片付ける」を整理する' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /^今日/ })).toBeFocused();
  // Esc で閉じると「…」へ戻る
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '「棚を片付ける」を整理する' })).toBeFocused();
  await organize(page, '棚を片付ける', 'ゴミ箱');
  await expect(inboxCards(page)).toHaveCount(0);

  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(inboxCards(page)).toHaveCount(1);
});

test('複数行を貼ると 1 行が 1 枚になり、読み取った日付は外せる', async ({ page }) => {
  await logo(page).click();
  await title(page).evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/plain', '・見積もり 明日\n\n・備品を頼む\n');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(inboxCards(page)).toHaveCount(2);
  await page.getByRole('button', { name: /の期日を外す$/ }).click();
  await expect(page.getByRole('button', { name: /の期日を外す$/ })).toHaveCount(0);
  await expect(inboxCards(page)).toHaveCount(2);

  // 編集して日付を書くと、また読み取る
  await page.getByRole('button', { name: '「備品を頼む」を編集' }).click();
  const field = editor(page).getByRole('textbox', { name: 'タイトル', exact: true });
  await expect(field).toHaveValue('備品を頼む');
  await field.fill('備品を頼む 今日');
  await field.press('Enter');
  await expect(editor(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /の期日を外す$/ })).toHaveCount(1);
  // 期日の付いたカードは、整理すると一覧から外れる（タスクは期日つきのまま）
  await organize(page, '備品を頼む 今日', 'あとで');
  await expect(inboxCards(page)).toHaveCount(1);
});

test('ダブルクリックで編集の窓を開き、保存・キャンセルできる', async ({ page }) => {
  await logo(page).click();
  await write(page, '電話する');
  await card(page, '電話する').dblclick();
  await expect(editor(page).getByRole('textbox', { name: 'タイトル', exact: true })).toBeFocused();
  await editor(page).getByRole('textbox', { name: 'タイトル', exact: true }).fill('田中さんに電話');
  await editor(page).getByRole('textbox', { name: 'メモ', exact: true }).fill('請求書の件');
  await editor(page).getByRole('button', { name: '保存' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(card(page, '田中さんに電話')).toBeFocused();
  await expect(inboxCards(page).getByText('請求書の件')).toBeVisible();

  // 編集中の Delete・Backspace は、カードを消さない。キャンセルすると変わらない
  await card(page, '田中さんに電話').dblclick();
  await page.keyboard.press('Backspace');
  await editor(page).getByRole('button', { name: 'キャンセル' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(card(page, '田中さんに電話')).toBeVisible();
});

test('「…」の「いつやりますか？」で期日を決めると、すべてのタスクへ移る', async ({ page }) => {
  await logo(page).click();
  const menu = (name: string) => page.getByRole('dialog', { name: `「${name}」を整理する` });
  const openMenu = async (name: string) => {
    await page.getByRole('button', { name: `「${name}」を整理する` }).click();
    await expect(menu(name).getByText('いつやりますか？')).toBeVisible();
  };
  await write(page, '電話する');
  await write(page, '予約する');
  await expect(inboxCards(page)).toHaveCount(2);

  await openMenu('電話する');
  await menu('電話する').getByRole('button', { name: /^明日/ }).click();
  await expect(inboxCards(page)).toHaveCount(1);
  await expect(title(page)).toBeFocused();
  // 元に戻すと、まだ決めていないカードに戻る
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(inboxCards(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: /の期日を外す$/ })).toHaveCount(0);

  await openMenu('電話する');
  await menu('電話する').getByRole('button', { name: /^来週/ }).click();
  await expect(inboxCards(page)).toHaveCount(1);
  await openMenu('予約する');
  await menu('予約する').getByLabel('日付を選ぶ').fill('2099-01-15');
  await expect(inboxCards(page)).toHaveCount(0);

  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(2);
  const panel = await openTask(page, '予約する');
  await expect(panel.getByLabel('期日', { exact: true })).toHaveValue('2099-01-15');
});

test('カードの右クリックで、編集も整理もできる', async ({ page }) => {
  await logo(page).click();
  await write(page, '電話する');
  await write(page, '予約する');
  await expect(inboxCards(page)).toHaveCount(2);
  const menu = page.getByRole('dialog', { name: '「電話する」を整理する' });

  // 押したカードが選ばれ、「…」と同じ中身に「編集」が加わる
  await card(page, '電話する').click({ button: 'right' });
  await expect(menu.getByText('いつやりますか？')).toBeVisible();
  await expect(menu.getByRole('button')).toHaveText([
    /^今日/,
    /^明日/,
    /^来週/,
    '編集',
    'あとで',
    'ノートにする',
    'ゴミ箱',
  ]);
  await expect(card(page, '電話する')).toHaveAttribute('aria-pressed', 'true');
  // Esc で閉じると、押したカードへ戻る
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(card(page, '電話する')).toBeFocused();

  await card(page, '電話する').click({ button: 'right' });
  await menu.getByRole('button', { name: '編集' }).click();
  await expect(editor(page).getByRole('textbox', { name: 'タイトル', exact: true })).toHaveValue(
    '電話する',
  );
  await expect(editor(page).getByRole('textbox', { name: 'タイトル', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeHidden();

  await card(page, '電話する').click({ button: 'right' });
  await menu.getByRole('button', { name: /^明日/ }).click();
  await expect(inboxCards(page)).toHaveCount(1);
  await expect(title(page)).toBeFocused();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(inboxCards(page)).toHaveCount(2);
});

test('複数選んで右クリックすると、選んだものをまとめて整理できる', async ({ page }) => {
  await logo(page).click();
  for (const [index, name] of ['一', '二', '三'].entries()) {
    await write(page, name);
    await expect(inboxCards(page)).toHaveCount(index + 1);
  }
  const both = page.getByRole('dialog', { name: '選んだ 2 件を整理する' });

  await card(page, '一').click();
  await card(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await card(page, '三').click({ button: 'right' });
  await expect(both.getByText('選んだ 2 件を、いつやりますか？')).toBeVisible();
  // 編集は 1 枚ずつなので、まとめて選んでいるときは出さない
  await expect(both.getByRole('button', { name: '編集' })).toHaveCount(0);
  await both.getByRole('button', { name: 'あとで' }).click();
  await expect(inboxCards(page)).toHaveCount(1);
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(inboxCards(page)).toHaveCount(3);

  // 選んでいないカードを右クリックしたら、そのカードだけになる
  await card(page, '一').click();
  await card(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await card(page, '二').click({ button: 'right' });
  const one = page.getByRole('dialog', { name: '「二」を整理する' });
  await expect(one).toBeVisible();
  await expect(card(page, '一')).toHaveAttribute('aria-pressed', 'false');
  await one.getByRole('button', { name: 'ゴミ箱' }).click();
  await expect(inboxCards(page)).toHaveCount(2);
  await expect(card(page, '二')).toHaveCount(0);
});

test('クリックで選び、Delete キーでゴミ箱に入れて元に戻せる', async ({ page }) => {
  await logo(page).click();
  await write(page, '残すもの');
  await write(page, '消すもの');
  await expect(inboxCards(page)).toHaveCount(2);

  // 選んだあと入力欄で Delete を押しても、カードは消えない
  await card(page, '消すもの').click();
  await expect(card(page, '消すもの')).toHaveAttribute('aria-pressed', 'true');
  await title(page).click();
  await expect(card(page, '消すもの')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Delete');
  await expect(inboxCards(page)).toHaveCount(2);

  await card(page, '消すもの').click();
  await page.keyboard.press('Delete');
  await expect(inboxCards(page)).toHaveCount(1);
  await expect(card(page, '残すもの')).toBeVisible();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(card(page, '消すもの')).toBeVisible();
});

test('Ctrl・Shift＋クリックで複数選び、Delete キーでまとめて消して戻せる', async ({ page }) => {
  await logo(page).click();
  for (const [index, name] of ['一', '二', '三', '四'].entries()) {
    await write(page, name);
    await expect(inboxCards(page)).toHaveCount(index + 1);
  }
  const pressed = page
    .getByRole('list', { name: '書き出したもの' })
    .locator('[aria-pressed="true"]');

  await card(page, '一').click();
  await card(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await expect(pressed).toHaveText(['三', '一']);
  await card(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await expect(pressed).toHaveText(['一']);
  await card(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await page.keyboard.press('Delete');
  await expect(inboxCards(page)).toHaveCount(2);
  await expect(card(page, '二')).toBeVisible();
  await expect(card(page, '四')).toBeVisible();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(inboxCards(page)).toHaveCount(4);

  // Shift＋クリックで範囲、Esc で外す、Ctrl＋A ですべて
  await card(page, '四').click();
  await card(page, '二').click({ modifiers: ['Shift'] });
  await expect(pressed).toHaveText(['四', '三', '二']);
  await page.keyboard.press('Escape');
  await expect(pressed).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+a');
  await expect(pressed).toHaveCount(4);
  await page.keyboard.press('Delete');
  await expect(inboxCards(page)).toHaveCount(0);
});

test('カードの大きさは、メモの長さにかかわらず同じ', async ({ page }) => {
  await logo(page).click();
  await write(page, 'メモなし');
  await expect(inboxCards(page)).toHaveCount(1);
  const empty = await inboxCards(page).first().boundingBox();
  await title(page).fill('長いメモ'.repeat(20));
  await memo(page).fill(['1', '2', '3', '4', '5', '6'].join('\n'));
  await memo(page).press('Enter');
  await expect(inboxCards(page)).toHaveCount(2);
  const long = await inboxCards(page).first().boundingBox();
  expect(empty?.height).toBeGreaterThan(100);
  expect(long?.height).toBe(empty?.height);
  expect(long?.width).toBe(empty?.width);
});

test('カードは横 4 列に並び、3 段目までスクロールせずに見える', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await logo(page).click();
  for (let index = 1; index <= 12; index += 1) {
    await write(page, `カード${String(index)}`);
    await expect(inboxCards(page)).toHaveCount(index);
  }
  const first = await inboxCards(page).nth(0).boundingBox();
  const fourth = await inboxCards(page).nth(3).boundingBox();
  const fifth = await inboxCards(page).nth(4).boundingBox();
  expect(fourth?.y).toBe(first?.y);
  expect(fifth?.x).toBe(first?.x);
  // カードの間は、縦も横も同じ
  const second = await inboxCards(page).nth(1).boundingBox();
  if (!first || !second || !fifth) throw new Error('カードが見つかりません');
  expect(fifth.y - first.y - first.height).toBeCloseTo(second.x - first.x - first.width, 0);
  await expect(inboxCards(page).nth(11)).toBeInViewport({ ratio: 1 });
});

test('書きかけは、ほかの画面へ移っても残る', async ({ page }) => {
  await logo(page).click();
  await title(page).fill('書きかけ');
  await memo(page).fill('途中のメモ');
  await openAllTasks(page);
  await logo(page).click();
  await expect(title(page)).toHaveValue('書きかけ');
  await expect(memo(page)).toHaveValue('途中のメモ');
});

test('Inbox の前のアドレスを開いたあとも、すべてのタスクを開ける', async ({ page }) => {
  await page.goto('./#/capture');
  await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
  await openAllTasks(page);

  // 前の版で間違って覚えてしまった端末でも、開き直すと直る
  await logo(page).click();
  await page.evaluate(() => {
    localStorage.setItem(
      'ledger:last-places',
      JSON.stringify({ state: { pages: { tasks: '/capture' }, calendarMode: 'week' }, version: 1 }),
    );
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();
  await openAllTasks(page);
});

test('通知が出ているときにタスクを開いても、通知は画面の右下に出る', async ({ page }) => {
  await logo(page).click();
  await write(page, 'お腹すいた');
  await organize(page, 'お腹すいた', 'あとで');
  await openAllTasks(page);
  const panel = await openTask(page, 'お腹すいた');
  const toast = page.getByRole('region', { name: '通知' }).getByRole('listitem').first();
  // 通知が消えないよう、マウスを乗せておく
  await toast.hover();
  const toastBox = await toast.boundingBox();
  const panelBox = await panel.boundingBox();
  if (toastBox === null || panelBox === null) throw new Error('通知か小窓が見つかりません');
  // 画面（1280×800）の右下
  expect(toastBox.x + toastBox.width).toBeGreaterThan(1200);
  expect(toastBox.y + toastBox.height).toBeGreaterThan(740);
  // 小窓は画面の中央のまま
  expect(Math.abs(panelBox.x + panelBox.width / 2 - 640)).toBeLessThan(12);
  expect(Math.abs(panelBox.y + panelBox.height / 2 - 400)).toBeLessThan(12);
});
