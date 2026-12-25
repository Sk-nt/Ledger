import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { card, expectTaskShown } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const problems = violations.map(
    (violation) =>
      `${violation.id} → ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`,
  );
  expect(problems, `${screen}でアクセシビリティの問題が見つかりました`).toEqual([]);
}

const bodyOf = (page: Page) => page.getByRole('textbox', { name: '本文', exact: true });
const toolbarOf = (page: Page) => page.getByRole('toolbar', { name: '書式' });

async function openAllNotes(page: Page) {
  await page
    .getByRole('navigation', { name: 'パンくずリスト' })
    .getByRole('link', { name: 'すべてのノート' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
}

/** 新しいノートを作り、本文にカーソルを置く */
async function newNote(page: Page, title: string) {
  await page.getByRole('main').getByRole('button', { name: '新しいノート' }).first().click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleBox).toHaveValue('');
  await expect(titleBox).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await bodyOf(page).click();
  await expect(bodyOf(page)).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/notes');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
});

test('タイトルで Enter を押すと本文へ移り、書いた直後に読み込み直しても残る', async ({ page }) => {
  await page.getByRole('main').getByRole('button', { name: '新しいノート' }).first().click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleBox).toHaveValue('');
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('電話のメモ');
  await page.keyboard.press('Enter');
  await expect(bodyOf(page)).toBeFocused();
  await page.keyboard.type('折り返しは 15 時');
  // 入力が止まってから保存するまで（0.6 秒）を待たずに読み込み直す
  await page.reload();
  await expect(bodyOf(page)).toHaveText('折り返しは 15 時');
  await expect(titleBox).toHaveValue('電話のメモ');
});

test('チェックボックス・折りたたみ・表を書けて、開き直しても残る', async ({ page }) => {
  await newNote(page, '月次の締め');
  const body = bodyOf(page);
  const toolbar = toolbarOf(page);

  await toolbar.getByRole('button', { name: 'チェックボックス' }).click();
  await expect(body.getByRole('checkbox')).toHaveCount(1);
  await page.keyboard.type('請求書を送る');
  await page.keyboard.press('Enter');
  await page.keyboard.type('振込を確かめる');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(body.getByRole('checkbox')).toHaveCount(2);
  await body.getByRole('checkbox', { name: '請求書を送る' }).click();
  await expect(body.getByRole('checkbox', { name: '請求書を送る' })).toBeChecked();

  // 折りたたみ：見出しから書き始め、Enter で中身へ
  await body.locator(':scope > p').last().click();
  await toolbar.getByRole('button', { name: '折りたたみ' }).click();
  await expect(body.getByRole('button', { name: '閉じる' })).toBeVisible();
  await page.keyboard.type('細かい手順');
  await page.keyboard.press('Enter');
  await page.keyboard.type('共有フォルダを開く');
  await expect(body.getByText('共有フォルダを開く')).toBeVisible();
  await body.getByRole('button', { name: '閉じる' }).click();
  await expect(body.getByText('共有フォルダを開く')).toBeHidden();
  await expect(body.getByText('細かい手順')).toBeVisible();

  // 表：Tab で次のマスへ。表の中では行を足せる
  await body.locator(':scope > p').last().click();
  await toolbar.getByRole('button', { name: '表を入れる' }).click();
  await expect(body.getByRole('row')).toHaveCount(3);
  await page.keyboard.type('品名');
  await page.keyboard.press('Tab');
  await page.keyboard.type('金額');
  await toolbar.getByRole('button', { name: '表の操作' }).click();
  await page.getByRole('button', { name: '下に行を追加' }).click();
  await expect(body.getByRole('row')).toHaveCount(4);
  await expectAccessible(page, 'チェックボックス・折りたたみ・表のあるノート');

  await openAllNotes(page);
  await page
    .getByRole('main')
    .getByRole('link', { name: /^月次の締め/ })
    .dblclick();
  await expect(body.getByRole('checkbox', { name: '請求書を送る' })).toBeChecked();
  await expect(body.getByRole('checkbox', { name: '振込を確かめる' })).not.toBeChecked();
  await expect(body.getByRole('row')).toHaveCount(4);
  await expect(body.getByRole('columnheader', { name: '金額' })).toBeVisible();
  // 開き直したときは閉じている
  await expect(body.getByText('共有フォルダを開く')).toBeHidden();
  await body.getByRole('button', { name: '開く' }).click();
  await expect(body.getByText('共有フォルダを開く')).toBeVisible();
});

test('箇条書きを選んで折りたたみに入れ、もう一度押すと元に戻る', async ({ page }) => {
  await newNote(page, '手順');
  const body = bodyOf(page);
  const toolbar = toolbarOf(page);
  await toolbar.getByRole('button', { name: '箇条書き' }).click();
  await page.keyboard.type('一つ目');
  await page.keyboard.press('Enter');
  await page.keyboard.type('二つ目');
  await page.keyboard.press('Shift+ArrowUp');
  await toolbar.getByRole('button', { name: '折りたたみ' }).click();
  await expect(body.locator('[data-type="detailsContent"] li')).toHaveCount(2);
  await expect(body.getByText('二つ目')).toBeVisible();

  await toolbar.getByRole('button', { name: '折りたたみ' }).click();
  await expect(body.locator('[data-type="details"]')).toHaveCount(0);
  await expect(body.getByText('二つ目')).toBeVisible();
});

test('蛍光ペンを引け、Excel の表は画像ではなく表として貼り付く', async ({ page }) => {
  await newNote(page, '見積もり');
  const body = bodyOf(page);
  await page.keyboard.type('大事な所');
  await page.keyboard.press('Shift+Home');
  await toolbarOf(page)
    .getByRole('button', { name: /^蛍光ペン/ })
    .click();
  await page.getByRole('dialog', { name: '蛍光ペン' }).getByRole('button', { name: '黄' }).click();
  await expect(body.locator('mark')).toHaveText('大事な所');
  await expectAccessible(page, '蛍光ペンを引いたノート');

  await expect(body).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await body.evaluate((element) => {
    const data = new DataTransfer();
    data.setData(
      'text/html',
      '<table><tr><td>用紙</td><td>1,200</td></tr><tr><td>切手</td><td>840</td></tr></table>',
    );
    data.items.add(new File(['x'], 'image.png', { type: 'image/png' }));
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(body.getByRole('row')).toHaveCount(2);
  await expect(body.getByRole('cell', { name: '1,200' })).toBeVisible();
  await expect(body.locator('figure, img')).toHaveCount(0);
});

test('選んだ文字を右クリックでタスクにでき、期日とノートがつながる', async ({ page }) => {
  await newNote(page, '定例の議事録');
  const body = bodyOf(page);
  await page.keyboard.type('明日までに見積もりを送る');
  const make = toolbarOf(page).getByRole('button', { name: '選んだ文字をタスクにする' });
  await expect(make).toBeDisabled();
  await page.keyboard.press('Shift+Home');
  await expect(make).toBeEnabled();
  await body.getByText('明日までに見積もりを送る').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'タスクにする' }).click();

  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await expect(dialog.getByLabel('タイトル', { exact: true })).toHaveValue(
    '明日までに見積もりを送る',
  );
  await expect(dialog.getByText('定例の議事録')).toBeVisible();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await expect(dialog).toBeHidden();
  const settings = page.getByRole('complementary', { name: 'ノートの設定' });
  await settings.getByRole('button', { name: '関連タスク 1 件' }).click();
  await expect(settings.getByText('明日までに見積もりを送る').first()).toBeVisible();
  // 本文はそのまま残る
  await expect(body).toContainText('明日までに見積もりを送る');
});

test('選んだ部分をテンプレートにして、ほかのノートに入れられる', async ({ page }) => {
  await newNote(page, '元のノート');
  await page.keyboard.type('{今日} の議事録');
  await page.keyboard.press('Enter');
  await page.keyboard.type('決まったこと');
  await page.keyboard.press('ControlOrMeta+a');
  const templates = page.getByRole('dialog', { name: 'テンプレート', exact: true });
  const openTemplates = () =>
    toolbarOf(page).getByRole('button', { name: 'テンプレート', exact: true }).click();
  await openTemplates();
  await expect(templates).toContainText('テンプレートはまだありません');
  await expectAccessible(page, 'テンプレートの一覧（空）');
  await templates.getByRole('button', { name: '選んだ部分を保存' }).click();
  const save = page.getByRole('dialog', { name: 'テンプレートとして保存' });
  await save.getByLabel('テンプレート名').fill('議事録');
  await save.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText('テンプレート「議事録」を保存しました')).toBeVisible();

  await openAllNotes(page);
  await newNote(page, '次の会議');
  await openTemplates();
  await templates.getByRole('button', { name: '議事録', exact: true }).click();
  const body = bodyOf(page);
  await expect(body).toContainText(/\d{4}年\d{1,2}月\d{1,2}日 の議事録/);
  await expect(body).toContainText('決まったこと');

  // 名前の変更と、「元に戻す」つきの削除
  await openTemplates();
  await templates.getByRole('button', { name: '「議事録」の名前を変更' }).click();
  const rename = page.getByRole('dialog', { name: 'テンプレートの名前を変更' });
  await rename.getByLabel('テンプレート名').fill('会議のメモ');
  await rename.getByRole('button', { name: '変更する' }).click();
  await expect(rename).toBeHidden();
  await openTemplates();
  await templates.getByRole('button', { name: '「会議のメモ」を削除' }).click();
  await expect(templates).toContainText('テンプレートはまだありません');
  await page.keyboard.press('Escape');
  await page
    .getByRole('listitem')
    .filter({ hasText: 'テンプレート「会議のメモ」を削除しました' })
    .getByRole('button', { name: '元に戻す' })
    .click();
  await openTemplates();
  await expect(templates.getByRole('button', { name: '会議のメモ', exact: true })).toBeVisible();
});

test('Ctrl＋F で本文の中を探し、閉じた折りたたみの中も開いて見せる', async ({ page }) => {
  await newNote(page, '長いノート');
  const body = bodyOf(page);
  await page.keyboard.type('ABC 商事に連絡');
  await page.keyboard.press('Enter');
  await toolbarOf(page).getByRole('button', { name: '折りたたみ' }).click();
  await expect(body.getByRole('button', { name: '閉じる' })).toBeVisible();
  await page.keyboard.type('控え');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ａｂｃ の電話番号');
  await body.getByRole('button', { name: '閉じる' }).click();
  await expect(body.getByText('の電話番号')).toBeHidden();

  await page.keyboard.press('ControlOrMeta+f');
  const bar = page.getByRole('search', { name: '本文の中' });
  const input = bar.getByRole('searchbox');
  await expect(input).toBeFocused();
  // 書式のボタンをもう一度押すと閉じる
  const toggle = toolbarOf(page).getByRole('button', { name: '本文の中を検索' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(bar).toBeHidden();
  await toggle.click();
  await expect(input).toBeFocused();
  await input.fill('abc');
  await expect(bar.getByRole('status')).toHaveText('1 / 2');
  await expect(body.locator('.note-search-current')).toHaveText('ABC');
  await input.press('Enter');
  await expect(bar.getByRole('status')).toHaveText('2 / 2');
  await expect(body.getByText('の電話番号')).toBeVisible();
  await expect(input).toBeFocused();
  await input.press('Enter');
  await expect(bar.getByRole('status')).toHaveText('1 / 2');
  await expectAccessible(page, 'ノートの中の検索');
  await input.fill('ない言葉');
  await expect(bar.getByRole('status')).toHaveText('見つかりません');

  await input.press('Escape');
  await expect(bar).toBeHidden();
  await expect(body.locator('.note-search-match')).toHaveCount(0);
  await expect(body).toBeFocused();
});

test('折りたたみにマウスを乗せると、見出しと中身を細い線で囲む', async ({ page }) => {
  await newNote(page, '範囲');
  const body = bodyOf(page);
  await toolbarOf(page).getByRole('button', { name: '折りたたみ' }).click();
  await page.keyboard.type('見出しの文字');
  const details = body.locator('[data-type="details"]');
  await page.mouse.move(0, 0);
  await expect(details).toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
  await body.getByText('見出しの文字').hover();
  await expect(details).not.toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
  await expect(details).toHaveCSS('outline-width', '1px');
});

test('リンクをカードで入れ、タイトルが自動で付き、直す・消すができる', async ({ page }) => {
  await newNote(page, '会議');
  const body = bodyOf(page);
  const add = toolbarOf(page).getByRole('button', { name: 'リンクを入れる' });
  await add.click();
  const form = page.getByRole('dialog', { name: 'リンクを入れる' });
  const url = form.getByRole('textbox', { name: 'URL' });
  await expect(url).toBeFocused();
  await url.fill('会議');
  await url.press('Enter');
  await expect(form.getByRole('alert')).toHaveText('URL を確かめてください');

  // コピーした内容にページ名が入っていれば、それをタイトルにする
  await url.evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/html', '<a href="https://meet.google.com/abc-defg-hij">Meet - 定例会議</a>');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await url.fill('https://meet.google.com/abc-defg-hij');
  await expect(form.getByRole('textbox', { name: 'タイトル' })).toHaveCount(0);
  await url.press('Enter');
  await expect(form).toBeHidden();
  const link = body.getByRole('link', { name: /^Meet - 定例会議/ });
  await expect(link).toContainText('meet.google.com');
  expect((await link.boundingBox())?.width ?? 0).toBeLessThan(400);
  await expect(link).toHaveAttribute('href', 'https://meet.google.com/abc-defg-hij');
  await expectAccessible(page, 'リンクのカード');

  // 押すと、別のタブで 1 つだけ開く
  await page
    .context()
    .route('https://meet.google.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Meet</title>' }),
    );
  const popup = page.waitForEvent('popup');
  await link.click();
  await popup;
  expect(page.context().pages()).toHaveLength(2);

  await body.getByRole('button', { name: 'リンク「Meet - 定例会議」を編集' }).click();
  const edit = page.getByRole('dialog', { name: 'リンクを編集' });
  await edit.getByRole('textbox', { name: 'タイトル' }).fill('IFM の会議');
  await edit.getByRole('button', { name: '保存する' }).click();
  await expect(body.getByRole('link', { name: /^IFM の会議/ })).toBeVisible();

  // 開き直しても残る
  await openAllNotes(page);
  await page.getByRole('main').getByRole('link', { name: /^会議/ }).dblclick();
  await expect(body.getByRole('link', { name: /^IFM の会議/ })).toBeVisible();
  await body.getByRole('button', { name: 'リンク「IFM の会議」を編集' }).click();
  await edit.getByRole('button', { name: '削除' }).click();
  await expect(body.getByRole('link')).toHaveCount(0);
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** 文字 → 写真 → リンクのカードの順に入れる */
async function writeMixedNote(page: Page) {
  const body = bodyOf(page);
  await page.keyboard.type('資料はこちら');
  await page
    .getByLabel('写真・PDF を選ぶ')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG });
  await expect(body.getByRole('img', { name: 'photo.png' })).toBeVisible();
  await toolbarOf(page).getByRole('button', { name: 'リンクを入れる' }).click();
  const url = page.getByRole('dialog', { name: 'リンクを入れる' }).getByRole('textbox');
  await url.fill('https://example.com/a');
  await url.press('Enter');
  await expect(body.getByRole('link', { name: /example\.com/ })).toBeVisible();
}

test('写真とリンクを右クリックで操作できる', async ({ page }) => {
  await newNote(page, '右クリック');
  await writeMixedNote(page);
  const body = bodyOf(page);
  const link = body.getByRole('link', { name: /example\.com/ });

  await link.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'リンクを開く' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'リンクを編集' }).click();
  const edit = page.getByRole('dialog', { name: 'リンクを編集' });
  await edit.getByRole('textbox', { name: 'タイトル' }).fill('見本のページ');
  await edit.getByRole('button', { name: '保存する' }).click();
  await body.getByRole('link', { name: /^見本のページ/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  await expect(body.getByRole('link')).toHaveCount(0);

  await body.getByRole('img', { name: 'photo.png' }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'リンクを開く' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: '削除' }).click();
  await expect(body.getByRole('img')).toHaveCount(0);
  await expect(body).toContainText('資料はこちら');
});

test('文字・写真・リンクをまとめて選び、テンプレートと折りたたみに入れられる', async ({ page }) => {
  await newNote(page, 'まとめて選ぶ');
  await writeMixedNote(page);
  const body = bodyOf(page);
  const link = body.getByRole('link', { name: /example\.com/ });

  // 文字の先頭から、最後のリンクのカードまでドラッグする
  const text = await body.getByText('資料はこちら').boundingBox();
  const card = await link.boundingBox();
  if (!text || !card) throw new Error('位置がわかりません');
  await page.mouse.move(text.x + 1, text.y + text.height / 2);
  await page.mouse.down();
  await page.mouse.move(card.x + card.width / 2, card.y + card.height - 4, { steps: 12 });
  await page.mouse.up();
  // 写真とリンクの両方に、選んだ印（枠）が付く
  await expect(body.locator('.ring-2')).toHaveCount(2);

  await toolbarOf(page).getByRole('button', { name: 'テンプレート', exact: true }).click();
  await page.getByRole('button', { name: '選んだ部分を保存' }).click();
  const save = page.getByRole('dialog', { name: 'テンプレートとして保存' });
  await save.getByLabel('テンプレート名').fill('資料一式');
  await save.getByRole('button', { name: '保存する' }).click();
  await expect(save).toBeHidden();

  // Shift＋クリックでも、リンクのカードまで選べる
  await body.getByText('資料はこちら').click();
  await page.keyboard.press('Home');
  await link.click({ modifiers: ['Shift'], position: { x: 40, y: 20 } });
  await expect(body.locator('.ring-2')).toHaveCount(2);
  expect(page.context().pages()).toHaveLength(1);
  await link.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '折りたたみに入れる' }).click();
  const content = body.locator('[data-type="detailsContent"]');
  await expect(content).toContainText('資料はこちら');
  await expect(content.getByRole('img', { name: 'photo.png' })).toBeVisible();
  await expect(content.getByRole('link', { name: /example\.com/ })).toBeVisible();

  await openAllNotes(page);
  await newNote(page, '次のノート');
  await toolbarOf(page).getByRole('button', { name: 'テンプレート', exact: true }).click();
  await page.getByRole('button', { name: '資料一式', exact: true }).click();
  await expect(body.getByRole('img', { name: 'photo.png' })).toBeVisible();
  await expect(body.getByRole('link', { name: /example\.com/ })).toBeVisible();
});

/** 本文の並び（種類・文字・チェックの有無）。最後の空の段落は除く */
const outlineOf = (page: Page) =>
  bodyOf(page).evaluate((element) => {
    const rows = [...element.children].map((child) => ({
      tag: child.tagName,
      text: child.textContent,
      checks: [...child.querySelectorAll('input')].map((input) => input.checked),
      images: child.querySelectorAll('img').length,
    }));
    while (rows.at(-1)?.tag === 'P' && rows.at(-1)?.text === '') rows.pop();
    return rows;
  });

test('本文の外からのドラッグでまとめて選び、そのままの形でテンプレートにできる', async ({
  page,
}) => {
  await newNote(page, '外から選ぶ');
  const body = bodyOf(page);
  await toolbarOf(page).getByRole('button', { name: 'チェックボックス' }).click();
  await page.keyboard.type('済んだこと');
  // 同じ文字が読み上げ用の名前にもあるので、段落のほうを指す
  const item = body.locator('p', { hasText: '済んだこと' });
  await body.getByRole('checkbox').click();
  await item.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await writeMixedNote(page);
  await expect(body.getByRole('checkbox', { name: '済んだこと' })).toBeChecked();

  // 本文の枠の左の外から、枠の下の外まで
  const first = await item.boundingBox();
  const frame = await page.getByRole('main').boundingBox();
  if (!first || !frame) throw new Error('位置がわかりません');
  await page.mouse.move(frame.x + 6, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(frame.x + 300, frame.y + frame.height - 5, { steps: 10 });
  await page.mouse.up();
  await expect(body.locator('.ring-2')).toHaveCount(2);

  await toolbarOf(page).getByRole('button', { name: 'テンプレート', exact: true }).click();
  await page.getByRole('button', { name: '選んだ部分を保存' }).click();
  const save = page.getByRole('dialog', { name: 'テンプレートとして保存' });
  await save.getByLabel('テンプレート名').fill('ひとまとめ');
  await save.getByRole('button', { name: '保存する' }).click();
  await expect(save).toBeHidden();
  const original = await outlineOf(page);
  expect(original.length).toBeGreaterThanOrEqual(4);

  // 動かさずに外を押すと、選択が外れる
  await page.mouse.click(frame.x + 6, first.y + first.height / 2);
  await expect(body.locator('.ring-2')).toHaveCount(0);

  await openAllNotes(page);
  await newNote(page, '入れる先');
  await toolbarOf(page).getByRole('button', { name: 'テンプレート', exact: true }).click();
  await page.getByRole('button', { name: 'ひとまとめ', exact: true }).click();
  await expect(body.getByRole('img', { name: 'photo.png' })).toBeVisible();
  await expect.poll(() => outlineOf(page)).toEqual(original);
});

test('1つ戻す・1つ進むのボタンで、書いたことを戻したり進めたりできる', async ({ page }) => {
  await newNote(page, '戻す');
  const body = bodyOf(page);
  const undo = toolbarOf(page).getByRole('button', { name: '1つ戻す' });
  const redo = toolbarOf(page).getByRole('button', { name: '1つ進む' });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await page.keyboard.type('あいう');
  await undo.click();
  await expect(body).not.toContainText('あいう');
  await redo.click();
  await expect(body).toContainText('あいう');
  await expect(redo).toBeDisabled();
});

test('宿題の行をそのままタスクにでき、期日と完了が行の右に出る', async ({ page }) => {
  await newNote(page, '部長打ち合わせ');
  const body = bodyOf(page);
  await toolbarOf(page).getByRole('button', { name: 'チェックボックス' }).click();
  await page.keyboard.type('見積もりを取る 1/8');
  await page.keyboard.press('Enter');
  await page.keyboard.type('田中さんに確認する');
  await expectAccessible(page, 'タスクにする前の宿題');

  // まとめてタスクにする。小窓は出ない
  const all = body.getByRole('button', { name: '2 件ともタスクにする' });
  await all.click();
  const toasts = page.getByRole('region', { name: '通知' });
  await expect(toasts.getByText('2 件をタスクにしました')).toBeVisible();
  const estimate = body.getByRole('button', {
    name: /^タスク・1\/8\(.\)「見積もりを取る 1\/8」を開く$/,
  });
  const ask = body.getByRole('button', { name: 'タスク「田中さんに確認する」を開く' });
  await expect(estimate).toBeVisible();
  await expect(ask).toBeVisible();
  await expect(all).toHaveCount(0);
  await expectAccessible(page, 'タスクにした宿題');

  // 元に戻すと、また押せるようになる。1 行だけでもタスクにできる
  await toasts.getByRole('button', { name: '元に戻す' }).click();
  await expect(all).toBeVisible();
  await expect(ask).toHaveCount(0);
  const line = body.getByRole('listitem').filter({ hasText: '田中さんに確認する' });
  await line.hover();
  await line.getByRole('button', { name: '「田中さんに確認する」をタスクにする' }).click();
  await expect(ask).toBeVisible();

  // 行の頭で改行しても、札は文字のある行に残る。次の行には付いていかない
  // （四角の読み上げ用の名前も同じ文字なので、段落を選ぶ）
  await line.getByRole('paragraph').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(body.getByRole('checkbox')).toHaveCount(3);
  await expect(ask).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('議事録を送る');
  await expect(body.getByRole('button', { name: /を開く$/ })).toHaveCount(1);

  // 札を押すとタスクが開く
  await ask.click();
  await expectTaskShown(page, '田中さんに確認する');
  await expect(page.getByRole('dialog')).toContainText('部長打ち合わせ');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  // タスクを完了にすると、開き直したノートの札にも出る（チェックは付かない）
  const url = page.url();
  await page.goto('./#/');
  await page.getByRole('checkbox', { name: '「田中さんに確認する」を完了にする' }).click();
  await expect(card(page, '田中さんに確認する')).toHaveCount(0);
  await page.goto(url);
  await expect(
    body.getByRole('button', { name: 'タスク・完了「田中さんに確認する」を開く' }),
  ).toBeVisible();
  await expect(body.getByRole('checkbox', { name: '田中さんに確認する' })).not.toBeChecked();
});

test.describe('狭い画面', () => {
  test.use({ viewport: { width: 480, height: 800 } });

  test('書式のボタンは 1 行に収まり、残りは縦の三点リーダーから使える', async ({ page }) => {
    await newNote(page, '狭い画面');
    const body = bodyOf(page);
    const toolbar = toolbarOf(page);
    expect((await toolbar.boundingBox())?.height ?? 0).toBeLessThanOrEqual(48);
    await expect(toolbar.getByRole('button', { name: '太字' })).toBeVisible();
    // 戻す・進むは、狭くても三点リーダーに入れず、いちばん右に出しておく
    await expect(toolbar.getByRole('button', { name: '1つ戻す' })).toBeInViewport();
    await expect(toolbar.getByRole('button').last()).toHaveAccessibleName('1つ進む');
    await expect(toolbar.getByRole('button', { name: '折りたたみ' })).toHaveCount(0);
    await toolbar.getByRole('button', { name: 'ほかの書式' }).click();
    const more = page.getByRole('dialog', { name: 'ほかの書式' });
    await expectAccessible(page, '狭い画面の書式');
    await more.getByRole('button', { name: 'チェックボックス' }).click();
    await expect(more).toBeHidden();
    await expect(body.getByRole('checkbox')).toHaveCount(1);
  });
});
