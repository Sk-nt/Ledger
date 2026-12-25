import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { menu, openSettings } from './menu';
import { openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** exclude は検査しない所（ブラウザ自身が描く PDF の表示枠など） */
async function expectAccessible(page: Page, screen: string, exclude?: string) {
  const builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  if (exclude !== undefined) builder.exclude(exclude);
  const results = await builder.analyze();
  const problems = results.violations.map(
    (violation) =>
      `${violation.id} ${violation.help} → ${violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(' '))
        .join(' | ')}`,
  );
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

async function nameFolder(page: Page, dialogName: string, name: string) {
  const dialog = page.getByRole('dialog', { name: dialogName });
  await dialog.getByLabel('フォルダ名').fill(name);
  await dialog.getByRole('button', { name: '追加する' }).click();
  await expect(dialog).toBeHidden();
}

async function center(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('要素が見つかりません');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, source: Locator, target: Locator) {
  const from = await center(source);
  const to = await center(target);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 10, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await page.mouse.move(to.x, to.y + 2, { steps: 2 });
  await page.mouse.up();
  // 置いた直後のクリックは 1 回無視するので、人の操作ではありえない速さで次へ進まない（ボードの試験と同じ）
  await page.waitForTimeout(500);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('フォルダの中にフォルダを作り、ノートを書いてタスクと紐づけられる', async ({ page }) => {
  await addTask(page, '見積もり');

  // フォルダ「仕事」と、その中の「会議」
  await (await menu(page, 'notes')).getByRole('button', { name: 'フォルダを追加' }).click();
  await nameFolder(page, 'フォルダを追加', '仕事');
  await (await menu(page, 'notes')).getByRole('link', { name: /^仕事/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'フォルダを追加' }).click();
  await nameFolder(page, '「仕事」の中にフォルダを追加', '会議');

  await (await menu(page, 'notes')).getByRole('link', { name: /^会議/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '会議' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'フォルダの場所' })).toContainText('仕事');
  await expectAccessible(page, 'フォルダの画面');

  // ノートを作る：タイトルにすぐ入力できる
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  const title = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(title).toBeFocused();
  await page.keyboard.type('定例の議事録');
  await page.keyboard.press('Enter');

  // 本文：大きさと太字をボタンで付ける
  const body = page.getByRole('textbox', { name: '本文', exact: true });
  const toolbar = page.getByRole('toolbar', { name: '書式' });
  await body.click();
  await page.keyboard.type('議題');
  await toolbar.getByRole('combobox', { name: '文字の大きさ' }).selectOption('大見出し');
  await expect(body.getByRole('heading', { name: '議題' })).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await toolbar.getByRole('button', { name: '太字' }).click();
  await expect(toolbar.getByRole('button', { name: '太字' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.type('予算');
  await expect(body.locator('strong')).toHaveText('予算');

  // 段落を中央にそろえる（はじめは左）
  await expect(toolbar.getByRole('button', { name: '左そろえ' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await toolbar.getByRole('button', { name: '中央そろえ' }).click();
  await expect(toolbar.getByRole('button', { name: '中央そろえ' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(body.locator('p', { hasText: '予算' })).toHaveCSS('text-align', 'center');

  // タスクを名前で探して紐づける（フォルダと関連タスクは、はじめは折りたたんである）
  await expect(page.getByRole('searchbox', { name: '紐づけるタスクを探す' })).toHaveCount(0);
  await page.getByRole('button', { name: '関連タスク 0 件' }).click();
  await page.getByRole('searchbox', { name: '紐づけるタスクを探す' }).fill('見積');
  await page.getByRole('button', { name: '「見積もり」を紐づける' }).click();
  const linked = page.getByRole('list', { name: '関連タスク' });
  await expect(linked.getByRole('button', { name: '見積もり', exact: true })).toBeVisible();
  await expectAccessible(page, 'ノートの画面');

  // リロードしても残る
  await page.reload();
  await expect(title).toHaveValue('定例の議事録');
  await page.getByRole('button', { name: '関連タスク 1 件' }).click();
  await expect(linked.getByRole('button', { name: '見積もり', exact: true })).toBeVisible();
  await expect(body.getByRole('heading', { name: '議題' })).toBeVisible();
  await expect(body.locator('strong')).toHaveText('予算');
  await expect(body.locator('p', { hasText: '予算' })).toHaveCSS('text-align', 'center');

  // タイトルは上のバー（検索窓の反対側）、フォルダや関連タスクは右のパネルにある
  await expect(
    page.getByRole('banner').getByRole('textbox', { name: 'ノートのタイトル' }),
  ).toBeVisible();
  const settings = page.getByRole('complementary', { name: 'ノートの設定' });
  await expect(settings.getByRole('list', { name: '関連タスク' })).toBeVisible();

  // フォルダは名前で探して選べる。閉じていても、今のフォルダは見出しの右で分かる
  await settings.getByRole('button', { name: 'フォルダ 仕事 / 会議' }).click();
  const picker = settings.getByRole('combobox', { name: 'フォルダ', exact: true });
  await expect(picker).toHaveValue('仕事 / 会議');
  await picker.click();
  // 候補を開いても、パネルの中に横のスクロールバーが出ない
  await expect(settings.getByRole('listbox', { name: 'フォルダの候補' })).toBeVisible();
  const overflowing = await settings.evaluate((panel) =>
    [panel, ...panel.querySelectorAll('*')].some(
      (element) =>
        ['auto', 'scroll'].includes(getComputedStyle(element).overflowX) &&
        element.scrollWidth > element.clientWidth,
    ),
  );
  expect(overflowing).toBe(false);
  await picker.fill('仕事');
  await page.getByRole('option', { name: '仕事', exact: true }).click();
  await expect(picker).toHaveValue('仕事');
  await expect(page.getByRole('navigation', { name: 'ノートの場所' })).not.toContainText('会議');

  // タスクの詳細パネルにも「関連ノート」として出て、押すとノートに戻る
  await linked.getByRole('button', { name: '見積もり', exact: true }).click();
  const panel = page.getByRole('dialog');
  await panel
    .getByRole('list', { name: '関連ノート' })
    .getByRole('link', { name: '定例の議事録' })
    .click();
  await expect(panel).toBeHidden();
  await expect(title).toHaveValue('定例の議事録');
});

test('フォルダを消すと、中のノートは残ってフォルダなしになる', async ({ page }) => {
  await (await menu(page, 'notes')).getByRole('button', { name: 'フォルダを追加' }).click();
  await nameFolder(page, 'フォルダを追加', '一時');
  await (await menu(page, 'notes')).getByRole('link', { name: /^一時/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'ノートを追加' }).click();
  // ノートが開いてタイトル欄にフォーカスが来てから打つ
  await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
  await page.keyboard.type('残したいメモ');
  await page.keyboard.press('Enter');
  await expect(
    (await menu(page, 'notes')).getByRole('link', { name: /^一時\s*（ノート\s*1\s*件）$/ }),
  ).toBeVisible();

  await (await menu(page, 'notes')).getByRole('link', { name: /^一時/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('中のノート 1 件は消さずに');
  await confirm.getByRole('button', { name: '削除する' }).click();

  await expect((await menu(page, 'notes')).getByRole('link', { name: /^一時/ })).toHaveCount(0);
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  await expect(page.getByRole('list', { name: 'すべてのノートのノート' })).toContainText(
    '残したいメモ',
  );
});

test('タスクの詳細パネルから、紐づいたノートを作れる', async ({ page }) => {
  await addTask(page, '旅行の計画');
  await openTask(page, '旅行の計画');
  // 関連ノートの「ノートを追加」で、作るボタンと紐づけられるノートを出す（2026-12-21）
  await page.getByRole('dialog').getByRole('button', { name: 'ノートを追加' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'ノートを作る' }).click();
  await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
  await page.keyboard.type('持ち物リスト');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '関連タスク 1 件' }).click();
  await expect(
    page
      .getByRole('list', { name: '関連タスク' })
      .getByRole('button', { name: '旅行の計画', exact: true }),
  ).toBeVisible();

  // コマンドパレットからも探せる
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'コマンドパレット' });
  await palette.getByRole('combobox').fill('持ち物');
  await expect(palette.getByRole('option', { name: /持ち物リスト/ })).toBeVisible();
});

test('ノートのカードをフォルダのカードへドラッグすると、そのフォルダに入る', async ({ page }) => {
  await (await menu(page, 'notes')).getByRole('button', { name: 'フォルダを追加' }).click();
  await nameFolder(page, 'フォルダを追加', '資料');
  await (await menu(page, 'notes')).getByRole('button', { name: 'ノートを追加' }).click();
  await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
  await page.keyboard.type('あとで読む');
  await page.keyboard.press('Enter');

  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  const main = page.getByRole('main');
  const folderCard = main.getByRole('link', { name: /^資料/ });
  const card = main
    .getByRole('list', { name: 'すべてのノートのノート' })
    .getByRole('link', { name: 'あとで読む' });
  await expect(folderCard).toContainText('ノート 0 件');
  await expectAccessible(page, 'ノートの一覧');

  await drag(page, card, folderCard);
  await expect(page.getByText('「あとで読む」をフォルダ「資料」に移しました')).toBeVisible();
  await expect(folderCard).toContainText('ノート 1 件');
  // 「すべてのノート」には、フォルダの外のノートだけが出る
  await expect(card).toHaveCount(0);

  // フォルダはクリックで選び（開かない）、F2 で名前を変える
  await folderCard.click();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
  await expect(folderCard).toHaveClass(/bg-ai-soft/);
  await page.keyboard.press('F2');
  const renameFolder = page.getByRole('dialog', { name: 'フォルダの名前を変更' });
  await renameFolder.getByLabel('フォルダ名').fill('参考資料');
  await renameFolder.getByRole('button', { name: '変更する' }).click();
  await expect(renameFolder.getByRole('alert')).toHaveCount(0);
  await expect(main.getByRole('link', { name: /^参考資料/ })).toBeVisible();
  await expect(renameFolder).toBeHidden();

  // ダブルクリックで開く。中のノートも F2 で名前を変えられる
  await main.getByRole('link', { name: /^参考資料/ }).dblclick();
  await expect(page.getByRole('heading', { level: 1, name: '参考資料' })).toBeVisible();
  const inFolder = main.getByRole('list', { name: '参考資料のノート' });
  await inFolder.getByRole('link', { name: /^あとで読む/ }).click();
  await page.keyboard.press('F2');
  const renameNote = page.getByRole('dialog', { name: 'ノートの名前を変更' });
  await renameNote.getByLabel('ノート名').fill('読んだ');
  await renameNote.getByRole('button', { name: '変更する' }).click();
  await expect(inFolder.getByRole('link', { name: /^読んだ/ })).toBeVisible();
});

test('ノートの一覧で右クリックすると、作る・移す・消すができる', async ({ page }) => {
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  const main = page.getByRole('main');

  // カードのない所の右クリックで、フォルダとノートを作る
  await main.getByText('ノートはまだありません').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'フォルダを追加' }).click();
  await nameFolder(page, 'フォルダを追加', '旅行');
  await main.getByRole('heading', { name: 'フォルダ', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '新しいノート' }).click();
  await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
  await page.keyboard.type('持ち物');
  await page.keyboard.press('Enter');

  // ノートのカードの右クリックで、フォルダへ移す
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  const card = main
    .getByRole('list', { name: 'すべてのノートのノート' })
    .getByRole('link', { name: /^持ち物/ });
  await card.click({ button: 'right' });
  await expect(page.getByRole('menu', { name: 'ノート「持ち物」の操作' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'フォルダへ移動' }).click();
  await page.getByRole('menuitem', { name: '旅行' }).click();
  await expect(page.getByText('「持ち物」をフォルダ「旅行」に移しました')).toBeVisible();
  await expect(main.getByRole('link', { name: /^旅行/ })).toContainText('ノート 1 件');
  await expect(card).toHaveCount(0);

  // 削除は確認してから（フォルダを開いて、その中で）
  await main.getByRole('link', { name: /^旅行/ }).dblclick();
  const inFolder = main
    .getByRole('list', { name: '旅行のノート' })
    .getByRole('link', { name: /^持ち物/ });
  await inFolder.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '削除する' }).click();
  await expect(inFolder).toHaveCount(0);
  await expect(main.getByText('このフォルダにノートはありません')).toBeVisible();
});

test('ノートを複数選んで、まとめてフォルダへ移したり消したりできる', async ({ page }) => {
  const openAllNotes = async () => {
    await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  };
  const main = page.getByRole('main');
  await openAllNotes();
  await main.getByText('ノートはまだありません').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'フォルダを追加' }).click();
  await nameFolder(page, 'フォルダを追加', '資料');
  for (const title of ['一つ目', '二つ目', '三つ目']) {
    await openAllNotes();
    await main.getByRole('button', { name: '新しいノート' }).click();
    await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
  }
  await openAllNotes();
  const list = main.getByRole('list', { name: 'すべてのノートのノート' });
  const card = (title: string) => list.getByRole('link', { name: new RegExp(`^${title}`) });
  const bar = main.getByRole('region', { name: '選んだノートの操作' });

  // ふつうのクリックは 1 枚だけ選ぶ（開かない）。ダブルクリックで開く（選ぶのは 2 回目を待ってから）
  await card('二つ目').click();
  await expect(bar).toContainText('1 件選択中');
  await expect(card('二つ目')).toHaveClass(/bg-ai-soft/);
  await card('三つ目').click();
  await expect(bar).toContainText('1 件選択中');
  await card('二つ目').dblclick();
  await expect(
    page.getByRole('banner').getByRole('textbox', { name: 'ノートのタイトル' }),
  ).toHaveValue('二つ目');
  await page.goBack();

  // Ctrl＋クリックで 1 枚、Shift＋クリックで範囲。どちらもノートは開かない
  await card('一つ目').click({ modifiers: ['ControlOrMeta'] });
  await expect(bar).toContainText('1 件選択中');
  await card('三つ目').click({ modifiers: ['Shift'] });
  await expect(bar).toContainText('3 件選択中');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
  // もう一度 Ctrl＋クリックで 1 枚外す（チェックボックスは出さない）
  await expect(list.getByRole('checkbox')).toHaveCount(0);
  await card('二つ目').click({ modifiers: ['ControlOrMeta'] });
  await expect(bar).toContainText('2 件選択中');

  await bar.getByRole('button', { name: 'フォルダへ移動' }).click();
  await page.getByRole('combobox', { name: '移動先のフォルダ' }).fill('資料');
  await page.getByRole('option', { name: '資料', exact: true }).click();
  await expect(page.getByText('2 件のノートをフォルダ「資料」に移しました')).toBeVisible();
  await expect(main.getByRole('link', { name: /^資料/ })).toContainText('ノート 2 件');
  await expect(bar).toBeHidden();
  await expect(list.getByRole('link')).toHaveCount(1);

  // フォルダの中で切り取り、「すべてのノート」で貼り付けると、フォルダの外へ戻る
  await main.getByRole('link', { name: /^資料/ }).dblclick();
  await expect(page.getByRole('heading', { level: 1, name: '資料' })).toBeVisible();
  const folderBar = main.getByRole('region', { name: '選んだノートの操作' });
  await page.keyboard.press('ControlOrMeta+a');
  await expect(folderBar).toContainText('2 件選択中');
  await page.keyboard.press('ControlOrMeta+x');
  await expect(page.getByText('2 件のノートを切り取りました', { exact: false })).toBeVisible();
  await openAllNotes();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByText('2 件のノートを「フォルダなし」に移しました')).toBeVisible();
  await expect(list.getByRole('link')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();

  // カードのない所から四角で囲んで選び、まとめて消す
  const heading = await center(main.getByRole('heading', { name: 'ノート', exact: true }));
  const last = await list.getByRole('listitem').last().boundingBox();
  if (last === null) throw new Error('ノートのカードが見つかりません');
  await page.mouse.move(heading.x, heading.y);
  await page.mouse.down();
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(bar).toContainText('3 件選択中');

  // Esc で外せる
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  await card('一つ目').click({ modifiers: ['ControlOrMeta'] });
  await card('二つ目').click({ modifiers: ['ControlOrMeta'] });
  await bar.getByRole('button', { name: '削除' }).click();
  const confirm = page.getByRole('alertdialog', { name: '選んだ 2 件のノートを削除' });
  await confirm.getByRole('button', { name: '削除する' }).click();
  await expect(page.getByText('2 件のノートをゴミ箱に移しました')).toBeVisible();
  await expect(list.getByRole('link')).toHaveCount(1);
  await expect(card('三つ目')).toBeVisible();

  // カードの並びの外（左の余白）から四角を描いても選べる
  const area = await main.boundingBox();
  const only = await card('三つ目').boundingBox();
  if (area === null || only === null) throw new Error('位置を取得できませんでした');
  await page.mouse.move(area.x + 4, only.y + only.height / 2);
  await page.mouse.down();
  await page.mouse.move(only.x + only.width / 2, only.y + only.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(bar).toContainText('1 件選択中');
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();

  // ショートカット：すべて選ぶ・コピー・貼り付け（複製）・Delete で削除
  await page.keyboard.press('ControlOrMeta+a');
  await expect(bar).toContainText('1 件選択中');
  await page.keyboard.press('ControlOrMeta+c');
  await expect(page.getByText('1 件のノートをコピーしました', { exact: false })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByText('1 件のノートを「フォルダなし」に複製しました')).toBeVisible();
  await expect(list.getByRole('link')).toHaveCount(2);
  const copy = list.getByRole('link', { name: /^三つ目（コピー）/ });
  await expect(copy).toHaveClass(/bg-ai-soft/);
  // Delete キーでは確かめずに消し、「元に戻す」で戻せる
  await page.keyboard.press('Delete');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(copy).toHaveCount(0);
  await expect(list.getByRole('link')).toHaveCount(1);
  // 移す・消すたびに「元に戻す」のトーストが出るので、いま消した分のトーストで押す
  await page
    .getByRole('listitem')
    .filter({ hasText: 'ノート「三つ目（コピー）」をゴミ箱に移しました' })
    .getByRole('button', { name: '元に戻す' })
    .click();
  await expect(copy).toBeVisible();
  await expect(list.getByRole('link')).toHaveCount(2);
});

test('選んだノートを確かめてから消しても、「元に戻す」で戻せる', async ({ page }) => {
  const openAllNotes = async () => {
    await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  };
  const main = page.getByRole('main');
  for (const title of ['一つ目', '二つ目']) {
    await openAllNotes();
    // 「新しいノート」は見出しの横と空の一覧の中の 2 つあるので、先のものを押す
    await main.getByRole('button', { name: '新しいノート' }).first().click();
    await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
  }
  await openAllNotes();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
  const list = main.getByRole('list', { name: 'すべてのノートのノート' });
  const bar = main.getByRole('region', { name: '選んだノートの操作' });
  await expect(list.getByRole('link')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+a');
  await expect(bar).toContainText('2 件選択中');

  await bar.getByRole('button', { name: '削除' }).click();
  const confirm = page.getByRole('alertdialog', { name: '選んだ 2 件のノートを削除' });
  await confirm.getByRole('button', { name: '削除する' }).click();
  const toast = page.getByRole('listitem').filter({ hasText: '2 件のノートをゴミ箱に移しました' });
  await expect(toast).toBeVisible();
  await expect(list.getByRole('link')).toHaveCount(0);

  // キーで消したときと同じく、すぐに戻せる（選んだままに戻る）
  await toast.getByRole('button', { name: '元に戻す' }).click();
  await expect(list.getByRole('link')).toHaveCount(2);
  await expect(bar).toContainText('2 件選択中');
});

// 1×1 の PNG と、1 ページだけの小さな PDF
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from(
  '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

test('ノートにページを作り、写真と PDF を入れられる', async ({ page }) => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'ノート', exact: true })
    .click();
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
  await page.keyboard.type('旅行の計画');
  await page.keyboard.press('Enter');

  // 右のパネルの「ページ」（関連タスクと更新日時の間）
  const settings = page.getByRole('complementary', { name: 'ノートの設定' });
  const pages = settings.getByRole('region', { name: 'ページ' });
  await expect(pages.getByText('ページはまだありません。')).toBeVisible();
  await pages.getByRole('button', { name: 'ページを追加' }).click();
  await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
  await page.keyboard.type('持ち物');
  await page.keyboard.press('Enter');

  // ページの一覧に親とページが並び、開いているページが選ばれている
  await expect(pages.getByRole('link', { name: /^旅行の計画/ })).toBeVisible();
  await expect(pages.getByRole('link', { name: /^持ち物/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // 親のノートは、折りたたんだ「フォルダ」の中に出る
  await settings.getByRole('button', { name: 'フォルダ なし' }).click();
  await expect(settings.getByText('旅行の計画のページ')).toBeVisible();

  // パンくずリスト：すべてのノート › 旅行の計画 › 持ち物
  const crumbs = page.getByRole('navigation', { name: 'パンくずリスト' });
  await expect(crumbs.getByRole('link')).toHaveText(['すべてのノート', '旅行の計画']);
  await expect(crumbs.getByText('持ち物', { exact: true })).toHaveAttribute('aria-current', 'page');

  // 写真と PDF を入れる（ボタンから選ぶのと同じ）
  const fileInput = page.getByLabel('写真・PDF を選ぶ');
  await fileInput.setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG });
  const body = page.getByRole('textbox', { name: '本文', exact: true });
  await expect(body.getByRole('img', { name: 'photo.png' })).toBeVisible();
  await fileInput.setInputFiles({ name: 'memo.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(body.locator('iframe[title="PDF「memo.pdf」"]')).toBeAttached();
  // 2 つ目を入れても、先に入れた写真は残る（入れた直後に選ばれている写真を置き換えない）
  await expect(body.getByRole('img', { name: 'photo.png' })).toBeVisible();
  await expect(body.getByRole('link', { name: '「memo.pdf」を開く' })).toBeVisible();

  // 写真を選ぶと大きさのボタンが出る（はじめは全幅）。選んだ大きさに変わる
  await body.getByRole('img', { name: 'photo.png' }).click();
  const sizes = body.getByRole('group', { name: '「photo.png」の大きさ' });
  await expect(sizes.getByRole('button', { name: '全幅' })).toHaveAttribute('aria-pressed', 'true');
  await sizes.getByRole('button', { name: '小', exact: true }).click();
  await expect(sizes.getByRole('button', { name: '小', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sizes.getByRole('button', { name: '全幅' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  // PDF の表示枠の中は Chrome 自身の PDF 表示なので、検査しない（枠の名前は上で確かめた）
  await expectAccessible(page, 'ページと写真・PDF のあるノート', 'iframe');

  // 左上の矢印で閉じると、ページは親のノートへ戻る
  await page.getByRole('link', { name: '「旅行の計画」へ戻る' }).click();
  await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toHaveValue('旅行の計画');
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'すべてのノート' })
    .click();
  // ノートの画面の見出し（読み上げ用）が消え、一覧に切り替わってから確かめる
  const list = page.getByRole('main');
  await expect(list.getByRole('heading', { name: '旅行の計画' })).toHaveCount(0);
  await expect(list.getByRole('link', { name: /^旅行の計画/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /^持ち物/ })).toHaveCount(0);
});

test('ノートをピン留めすると一覧の先頭に出て、タイトルの右のボタンから外せる', async ({ page }) => {
  const openAllNotes = async () => {
    await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  };
  const main = page.getByRole('main');
  for (const title of ['古いメモ', '新しいメモ']) {
    await openAllNotes();
    // ノートがないときは中央にも同じボタンが出るので、右上の丸いボタンを押す
    await main.getByRole('button', { name: '新しいノート' }).first().click();
    await expect(page.getByRole('textbox', { name: 'ノートのタイトル' })).toBeFocused();
    await page.keyboard.type(title);
    await page.keyboard.press('Enter');
  }
  await openAllNotes();
  const list = main.getByRole('list', { name: 'すべてのノートのノート' });
  const cards = list.getByRole('link');
  await expect(cards).toHaveText([/^新しいメモ/, /^古いメモ/]);

  // 右クリックでピン留めすると先頭に出て、読み上げでもピン留めと分かる
  await list.getByRole('link', { name: /^古いメモ/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'ピン留め', exact: true }).click();
  await expect(page.getByText('「古いメモ」をピン留めしました')).toBeVisible();
  await expect(cards).toHaveText([/^古いメモ/, /^新しいメモ/]);
  await expect(list.getByRole('link', { name: /^古いメモ\s*、ピン留め/ })).toBeVisible();
  await expectAccessible(page, 'ピン留めしたノートの一覧');
  // ピンの印は、カードの右上に出す
  const pinnedCard = list.getByRole('link', { name: /^古いメモ/ });
  const cardBox = await pinnedCard.boundingBox();
  const markBox = await pinnedCard.locator('svg').boundingBox();
  if (!cardBox || !markBox) throw new Error('ピンの印が見えません');
  expect(cardBox.x + cardBox.width - (markBox.x + markBox.width)).toBeLessThan(24);
  expect(markBox.y - cardBox.y).toBeLessThan(24);

  // ノートの画面のタイトルのすぐ右のボタンからも外せる。ボタンはタイトルの長さに合わせて動く
  await list.getByRole('link', { name: /^古いメモ/ }).dblclick();
  const pin = page.getByRole('button', { name: '一覧の先頭にピン留め' });
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  const titleInput = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleInput).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  const titleBox = await titleInput.boundingBox();
  // 短いタイトルなら、欄も短い
  expect(titleBox?.width).toBeLessThan(140);
  const pinBox = await pin.boundingBox();
  expect(Math.abs((pinBox?.x ?? 0) - ((titleBox?.x ?? 0) + (titleBox?.width ?? 0)))).toBeLessThan(
    12,
  );
  await titleInput.fill('古いメモ（とても長い名前にしたもの）');
  await expect
    .poll(async () => (await pin.boundingBox())?.x ?? 0)
    .toBeGreaterThan((pinBox?.x ?? 0) + 40);
  await titleInput.fill('古いメモ');
  await titleInput.press('Enter');
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await openAllNotes();
  await expect(list.getByRole('link', { name: /ピン留め/ })).toHaveCount(0);
});

test('開いたノートはタブに並び、切り替えたり閉じたりできる', async ({ page }) => {
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  await page.getByRole('main').getByRole('button', { name: '新しいノート' }).first().click();
  const titleInput = page.getByRole('textbox', { name: 'ノートのタイトル' });
  const tabs = page.getByRole('navigation', { name: '開いているノート' });
  const add = tabs.getByRole('button', { name: '新しいノートをタブで開く' });
  await expect(titleInput).toBeFocused();
  await page.keyboard.type('一つ目');
  await page.keyboard.press('Enter');
  for (const [index, name] of ['二つ目', '三つ目'].entries()) {
    await add.click();
    await expect(tabs.getByRole('link')).toHaveCount(index + 2);
    await expect(titleInput).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await expect(tabs.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  }
  await expect(tabs.getByRole('link')).toHaveText(['一つ目', '二つ目', '三つ目']);
  await expectAccessible(page, 'ノートのタブ');

  // ページは親のタブにまとまり、タブを戻すと見ていたページが開く
  const settings = page.getByRole('complementary', { name: 'ノートの設定' });
  await settings.getByRole('button', { name: 'ページを追加' }).click();
  await expect(
    page.getByRole('navigation', { name: 'パンくずリスト' }).getByRole('link', { name: '三つ目' }),
  ).toBeVisible();
  await expect(titleInput).toBeFocused();
  await page.keyboard.type('中のページ');
  await page.keyboard.press('Enter');
  await expect(tabs.getByRole('link')).toHaveCount(3);

  // 右のパネルは、閉じると別のタブでも閉じたまま
  const toggle = page.getByRole('button', { name: 'ノートの設定', exact: true });
  await toggle.click();
  await expect(settings).toHaveCount(0);
  await tabs.getByRole('link', { name: '一つ目' }).click();
  await expect(titleInput).toHaveValue('一つ目');
  await expect(settings).toHaveCount(0);
  await toggle.click();
  await expect(settings).toBeVisible();
  await tabs.getByRole('link', { name: '三つ目' }).click();
  await expect(titleInput).toHaveValue('中のページ');

  // リロードしても残る。開いているタブを閉じると隣へ、最後の 1 枚なら一覧へ
  await page.reload();
  await expect(tabs.getByRole('link')).toHaveCount(3);
  await tabs.getByRole('button', { name: '「一つ目」のタブを閉じる' }).click();
  await expect(titleInput).toHaveValue('中のページ');
  await tabs.getByRole('button', { name: '「三つ目」のタブを閉じる' }).click();
  await expect(titleInput).toHaveValue('二つ目');
  await tabs.getByRole('button', { name: '「二つ目」のタブを閉じる' }).click();
  // タブを閉じても、ノートは消えない
  await expect(
    page.getByRole('list', { name: 'すべてのノートのノート' }).getByRole('link'),
  ).toHaveCount(3);
});

test('何も書かずに離れたノートは残らず、空のページは残る', async ({ page }) => {
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  const main = page.getByRole('main');
  const titleInput = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await main.getByRole('button', { name: '新しいノート' }).first().click();
  await expect(titleInput).toBeFocused();
  await page.getByRole('link', { name: '一覧へ戻る' }).click();
  await expect(main.getByText('ノートはまだありません')).toBeVisible();

  // タイトルの欄から出ずにブラウザの「戻る」で離れても、書いたものは残る
  await main.getByRole('button', { name: '新しいノート' }).first().click();
  await expect(titleInput).toBeFocused();
  await page.keyboard.type('書きかけ');
  await page.goBack();
  const list = main.getByRole('list', { name: 'すべてのノートのノート' });
  await list.getByRole('link', { name: /^書きかけ/ }).dblclick();

  const pages = page
    .getByRole('complementary', { name: 'ノートの設定' })
    .getByRole('region', { name: 'ページ' });
  await pages.getByRole('button', { name: 'ページを追加' }).click();
  await expect(titleInput).toHaveValue('');
  await page.getByRole('link', { name: '「書きかけ」へ戻る' }).click();
  await expect(titleInput).toHaveValue('書きかけ');
  await expect(pages.getByRole('link', { name: /^無題のページ/ })).toBeVisible();

  await openSettings(page, 'ゴミ箱');
  await expect(page.getByText('ゴミ箱は空です')).toBeVisible();
});

test('開いたフォルダの名前を、見出しの欄でその場で変えられる', async ({ page }) => {
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  const main = page.getByRole('main');
  await main.getByText('ノートはまだありません').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'フォルダを追加' }).click();
  await nameFolder(page, 'フォルダを追加', '旅行');
  await main.getByRole('link', { name: /^旅行/ }).dblclick();

  const name = main.getByRole('textbox', { name: 'フォルダの名前' });
  await expect(name).toHaveValue('旅行');
  await expect(main.getByRole('heading', { level: 1, name: '旅行' })).toBeAttached();
  await expectAccessible(page, '開いたフォルダ');

  // Esc で書きかけを取り消す
  await name.fill('取り消す名前');
  await name.press('Escape');
  await expect(name).toHaveValue('旅行');

  // Enter で保存すると、見出しと左のメニューの名前も変わる
  await name.fill('夏の旅行');
  await name.press('Enter');
  await expect(page.getByText('フォルダの名前を「夏の旅行」に変えました')).toBeVisible();
  await expect(main.getByRole('heading', { level: 1, name: '夏の旅行' })).toBeAttached();
  await expect((await menu(page, 'notes')).getByRole('link', { name: /^夏の旅行/ })).toBeVisible();

  // 空にはできない（元の名前に戻る）
  await name.fill('');
  await name.press('Enter');
  await expect(page.getByText('フォルダの名前は空にできません')).toBeVisible();
  await expect(name).toHaveValue('夏の旅行');
});

test('ページは本文の上の ‹ › で移れ、右のパネルの右クリックで名前の変更・削除ができる', async ({
  page,
}) => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'ノート', exact: true })
    .click();
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('議事録');
  await page.keyboard.press('Enter');
  const settings = page.getByRole('complementary', { name: 'ノートの設定' });
  const pages = settings.getByRole('region', { name: 'ページ' });
  for (const name of ['1 回目', '2 回目']) {
    await pages.getByRole('button', { name: 'ページを追加' }).click();
    await expect(titleBox).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await expect(pages.getByRole('link', { name: new RegExp(`^${name}`) })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }

  // 本文の上の ‹ ›（いまは 3 ページのうちの 3 つ目）
  const pager = page.getByRole('navigation', { name: 'ページの移動' });
  await expect(pager.getByText('3 / 3')).toBeVisible();
  const pagerBox = await pager.boundingBox();
  const toolbarBox = await page.getByRole('toolbar', { name: '書式' }).boundingBox();
  if (!pagerBox || !toolbarBox) throw new Error('位置がわかりません');
  expect(pagerBox.y + pagerBox.height).toBeLessThanOrEqual(toolbarBox.y);
  await expect(pager.getByRole('button', { name: '次のページ' })).toBeDisabled();
  await pager.getByRole('button', { name: '前のページ「1 回目」' }).click();
  await expect(titleBox).toHaveValue('1 回目');
  await expect(pager.getByText('2 / 3')).toBeVisible();
  await pager.getByRole('button', { name: '前のページ「議事録」' }).click();
  await expect(titleBox).toHaveValue('議事録');
  await expect(pager.getByRole('button', { name: '前のページ' })).toBeDisabled();

  // 削除のボタンはパネルの下に固定（ページの一覧だけがスクロールする）
  await expect(settings.getByRole('button', { name: 'このノートを削除' })).toBeInViewport();

  // 右クリックで名前を変える
  await pages.getByRole('link', { name: /^2 回目/ }).click({ button: 'right' });
  const pageMenu = page.getByRole('menu', { name: 'ページ「2 回目」の操作' });
  await expect(pageMenu).toBeVisible();
  await pageMenu.getByRole('menuitem', { name: '名前を変更' }).click();
  const rename = page.getByRole('dialog', { name: 'ページの名前を変更' });
  await rename.getByLabel('ページ名').fill('2 回目（済）');
  await rename.getByRole('button', { name: '変更する' }).click();
  await expect(pages.getByRole('link', { name: /^2 回目（済）/ })).toBeVisible();

  // 右クリックで削除する（開いていないページなので、いまのノートのまま）
  await pages.getByRole('link', { name: /^2 回目（済）/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'ページを削除' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'ページ「2 回目（済）」を削除' });
  await confirm.getByRole('button', { name: '削除する' }).click();
  await expect(pages.getByRole('link', { name: /^2 回目/ })).toHaveCount(0);
  await expect(titleBox).toHaveValue('議事録');
  await expect(pager.getByText('1 / 2')).toBeVisible();
  await expectAccessible(page, 'ページの移動のあるノート');
});

test('ページはドラッグで並び替えられ、先頭に置くと確かめてからメインページになる', async ({
  page,
}) => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'ノート', exact: true })
    .click();
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('手順書');
  await page.keyboard.press('Enter');
  const pages = page
    .getByRole('complementary', { name: 'ノートの設定' })
    .getByRole('region', { name: 'ページ' });
  const links = pages.getByRole('list', { name: 'ページの一覧' }).getByRole('link');
  const link = (name: string) => links.filter({ hasText: name });
  for (const name of ['甲', '乙', '丙']) {
    await pages.getByRole('button', { name: 'ページを追加' }).click();
    await expect(titleBox).toHaveValue('');
    await expect(titleBox).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await expect(link(name)).toBeVisible();
  }
  await expect(links).toHaveText(['手順書', '甲', '乙', '丙']);

  // ページどうしの並び替えは、確かめずにそのまま変わる。開いているページは変わらない
  await drag(page, link('丙'), link('甲'));
  await expect(links).toHaveText(['手順書', '丙', '甲', '乙']);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(titleBox).toHaveValue('丙');
  await page.reload();
  await expect(links).toHaveText(['手順書', '丙', '甲', '乙']);

  // 右クリックからも動かせる（ドラッグできないとき）
  await link('乙').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '1 つ上へ' }).click();
  await expect(links).toHaveText(['手順書', '丙', '乙', '甲']);

  // 先頭に置くと確かめる。キャンセルすると変わらない
  await drag(page, link('乙'), link('手順書'));
  const confirm = page.getByRole('alertdialog', { name: '「乙」をメインページにする' });
  await expect(confirm).toContainText('いまのメインページ「手順書」は、その中のページになります');
  await expectAccessible(page, 'メインページにする前の確認');
  await confirm.getByRole('button', { name: 'キャンセル' }).click();
  await expect(confirm).toBeHidden();
  await expect(links).toHaveText(['手順書', '丙', '乙', '甲']);

  // メインページにすると、一覧にもタブにもその名前で出る
  await drag(page, link('乙'), link('手順書'));
  await confirm.getByRole('button', { name: 'メインページにする' }).click();
  await expect(links).toHaveText(['乙', '手順書', '丙', '甲']);
  const tabs = page.getByRole('navigation', { name: '開いているノート' });
  await expect(tabs.getByRole('link')).toHaveText(['乙']);
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(links).toHaveText(['手順書', '丙', '乙', '甲']);
  await expect(tabs.getByRole('link')).toHaveText(['手順書']);

  // いまのメインページを下へ動かしても、次のページがメインページになるので確かめる
  await drag(page, link('手順書'), link('丙'));
  await page
    .getByRole('alertdialog', { name: '「丙」をメインページにする' })
    .getByRole('button', { name: 'メインページにする' })
    .click();
  await expect(links).toHaveText(['丙', '手順書', '乙', '甲']);
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  await expect(
    page.getByRole('list', { name: 'すべてのノートのノート' }).getByRole('link'),
  ).toHaveCount(1);
  await expect(page.getByRole('list', { name: 'すべてのノートのノート' })).toContainText('丙');
});

test('本文は枠で囲まず上下の線だけで区切り、左右の端まで使う', async ({ page }) => {
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  const main = page.getByRole('main');
  await main.getByRole('button', { name: '新しいノート' }).first().click();
  const body = page.getByRole('textbox', { name: '本文', exact: true });
  await expect(body).toBeVisible();
  const [bodyBox, mainBox, panelBox] = await Promise.all([
    body.boundingBox(),
    main.boundingBox(),
    page.getByRole('complementary', { name: 'ノートの設定' }).boundingBox(),
  ]);
  if (!bodyBox || !mainBox || !panelBox) throw new Error('位置がわかりません');
  expect(Math.abs(bodyBox.x - mainBox.x)).toBeLessThan(1);
  expect(Math.abs(bodyBox.x + bodyBox.width - panelBox.x)).toBeLessThan(1);
});

test('消したノートはゴミ箱に入り、ページごと元に戻せる', async ({ page }) => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'ノート', exact: true })
    .click();
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('買い物');
  await page.keyboard.press('Enter');
  const settings = page.getByRole('complementary', { name: 'ノートの設定' });
  await settings
    .getByRole('region', { name: 'ページ' })
    .getByRole('button', { name: 'ページを追加' })
    .click();
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('食材');
  await page.keyboard.press('Enter');
  await settings
    .getByRole('region', { name: 'ページ' })
    .getByRole('link', { name: /^買い物/ })
    .click();
  await expect(titleBox).toHaveValue('買い物');

  await settings.getByRole('button', { name: 'このノートを削除' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'ノート「買い物」を削除' });
  await expect(confirm).toContainText('ゴミ箱に移します');
  await confirm.getByRole('button', { name: '削除する' }).click();
  await expect(page.getByText('ノート「買い物」をゴミ箱に移しました')).toBeVisible();

  await openSettings(page, 'ゴミ箱');
  const trash = page.getByRole('list', { name: 'ゴミ箱のノート' });
  await expect(trash).toContainText('買い物');
  await expect(trash).toContainText('ページ 1 件を含む');
  await expect(trash).toContainText('あと 30 日で完全に削除');
  await expectAccessible(page, 'ノートの入ったゴミ箱');
  await page.getByRole('button', { name: '「買い物」を元に戻す' }).click();
  await expect(page.getByText('ゴミ箱は空です')).toBeVisible();

  // 一覧に戻り、ページも戻っている
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  await page
    .getByRole('main')
    .getByRole('link', { name: /^買い物/ })
    .dblclick();
  await expect(titleBox).toHaveValue('買い物');
  await expect(
    settings.getByRole('region', { name: 'ページ' }).getByRole('link', { name: /^食材/ }),
  ).toBeVisible();
});

test('右のパネルのページは、クリックで開き、Ctrl＋クリックで選んでショートカットキーで複製・削除・名前の変更ができる', async ({
  page,
}) => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'ノート', exact: true })
    .click();
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('手順書');
  await page.keyboard.press('Enter');
  const settings = page.getByRole('complementary', { name: 'ノートの設定' });
  const pages = settings.getByRole('region', { name: 'ページ' });
  for (const name of ['準備', '作業']) {
    await pages.getByRole('button', { name: 'ページを追加' }).click();
    await expect(titleBox).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await expect(pages.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  const link = (name: string) => pages.getByRole('link', { name: new RegExp(`^${name}`) });

  // 1 回のクリックで開く（2026-12-21 の依頼）。選ぶのは Ctrl＋クリック
  await link('準備').click();
  await expect(titleBox).toHaveValue('準備');
  await expect(link('準備')).not.toContainText('選択中');
  await link('準備').click({ modifiers: ['ControlOrMeta'] });
  await expect(link('準備')).toContainText('選択中');
  await expect(titleBox).toHaveValue('準備');
  await link('作業').click({ modifiers: ['ControlOrMeta'] });
  await expect(link('作業')).toContainText('選択中');

  // Ctrl＋C・Ctrl＋V で複製
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByText('2 件のページを「手順書」に複製しました')).toBeVisible();
  await expect(link('準備（コピー）')).toBeVisible();
  await expect(link('作業（コピー）')).toBeVisible();

  // 複製した 2 件が選ばれているので、Delete でゴミ箱へ
  await link('準備（コピー）').focus();
  await page.keyboard.press('Delete');
  await expect(page.getByText('2 件のページをゴミ箱に移しました')).toBeVisible();
  await expect(link('準備（コピー）')).toHaveCount(0);
  await expect(link('作業（コピー）')).toHaveCount(0);

  // F2 で名前を変える（クリックで開いたページが対象）
  await link('準備').click();
  await page.keyboard.press('F2');
  const rename = page.getByRole('dialog', { name: 'ページの名前を変更' });
  await rename.getByLabel('ページ名').fill('下準備');
  await rename.getByRole('button', { name: '変更する' }).click();
  await expect(link('下準備')).toBeVisible();

  // Esc で選択を外し、クリックで開く
  await link('作業').click();
  await expect(titleBox).toHaveValue('作業');
  await link('下準備').click({ modifiers: ['ControlOrMeta'] });
  await expect(link('下準備')).toContainText('選択中');
  await page.keyboard.press('Escape');
  await expect(link('下準備')).not.toContainText('選択中');
  await link('下準備').click();
  await expect(titleBox).toHaveValue('下準備');
  await expectAccessible(page, 'ページを選べる右のパネル');
});

test('ページをクリックで開いてすぐ Ctrl＋C・Ctrl＋V で複製でき、ほかのノートにも貼り付けられる', async ({
  page,
}) => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'ノート', exact: true })
    .click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  const pages = page
    .getByRole('complementary', { name: 'ノートの設定' })
    .getByRole('region', { name: 'ページ' });
  const link = (name: string) => pages.getByRole('link', { name: new RegExp(`^${name}`) });
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('手順書');
  await page.keyboard.press('Enter');
  for (const name of ['準備', '作業']) {
    await pages.getByRole('button', { name: 'ページを追加' }).click();
    await expect(titleBox).toHaveValue('');
    await expect(titleBox).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await expect(link(name)).toBeVisible();
  }

  // 別のページをクリックで開くと一覧が作り直される。そのあとすぐのキー操作でも効く
  await link('準備').click();
  await expect(titleBox).toHaveValue('準備');
  await page.keyboard.press('ControlOrMeta+c');
  await expect(page.getByText('1 件のページをコピーしました', { exact: false })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByText('1 件のページを「手順書」に複製しました')).toBeVisible();
  await expect(link('準備（コピー）')).toHaveCount(1);

  // 名前の変更の小窓で文字を消しても、選んだページは消えない
  await link('準備（コピー）').focus();
  await page.keyboard.press('F2');
  const rename = page.getByRole('dialog', { name: 'ページの名前を変更' });
  await rename.getByLabel('ページ名').press('Backspace');
  await expect(rename).toBeVisible();
  await rename.getByRole('button', { name: 'キャンセル' }).click();
  await expect(link('準備（コピー）')).toHaveCount(1);

  // ほかのノートを開いて、そのまま貼り付ける
  await (await menu(page, 'notes')).getByRole('link', { name: /^すべてのノート/ }).click();
  await page.getByRole('main').getByRole('button', { name: '新しいノート' }).first().click();
  await expect(titleBox).toHaveValue('');
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('控え');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: '控え' })).toBeAttached();
  // Enter で本文へ移るので（2026-12-25）、本文の外を押してから貼り付ける
  await expect(page.getByRole('textbox', { name: '本文', exact: true })).toBeFocused();
  await pages.getByText('ページはまだありません。').click();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByText('1 件のページを「控え」に複製しました')).toBeVisible();
  await expect(link('準備（コピー）')).toHaveCount(1);
});

test('ページを複数選んで、Delete キーでも右クリックでもまとめて削除できる', async ({ page }) => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'ノート', exact: true })
    .click();
  await page.getByRole('button', { name: '新しいノート' }).first().click();
  const titleBox = page.getByRole('textbox', { name: 'ノートのタイトル' });
  await expect(titleBox).toBeFocused();
  await page.keyboard.type('手順書');
  await page.keyboard.press('Enter');
  const pages = page
    .getByRole('complementary', { name: 'ノートの設定' })
    .getByRole('region', { name: 'ページ' });
  const link = (name: string) => pages.getByRole('link', { name: new RegExp(`^${name}`) });
  for (const name of ['甲', '乙', '丙']) {
    await pages.getByRole('button', { name: 'ページを追加' }).click();
    await expect(titleBox).toHaveValue('');
    await expect(titleBox).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await expect(link(name)).toBeVisible();
  }

  // 開いているページ（甲）から Shift＋クリックで範囲を選び、右クリックでまとめて消す
  await link('甲').click();
  await expect(titleBox).toHaveValue('甲');
  await link('丙').click({ modifiers: ['Shift'] });
  for (const name of ['甲', '乙', '丙']) await expect(link(name)).toContainText('選択中');
  await link('乙').click({ button: 'right' });
  await page.getByRole('menuitem', { name: '選んだ 3 件を削除' }).click();
  await page
    .getByRole('alertdialog', { name: '選んだ 3 件のページを削除' })
    .getByRole('button', { name: '削除する' })
    .click();
  await expect(page.getByText('3 件のページをゴミ箱に移しました')).toBeVisible();
  for (const name of ['甲', '乙', '丙']) await expect(link(name)).toHaveCount(0);
  await expect(titleBox).toHaveValue('手順書');
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(link('丙')).toBeVisible();

  // Ctrl＋クリックは押したページだけを選ぶ（開いている甲は選ばない）。Delete キーで選んだ 2 件だけを消す
  await link('甲').click();
  await expect(titleBox).toHaveValue('甲');
  await link('乙').click({ modifiers: ['ControlOrMeta'] });
  await expect(link('乙')).toContainText('選択中');
  await expect(link('甲')).not.toContainText('選択中');
  await link('丙').click({ modifiers: ['ControlOrMeta'] });
  await page.keyboard.press('Delete');
  await expect(page.getByText('2 件のページをゴミ箱に移しました')).toBeVisible();
  await expect(link('乙')).toHaveCount(0);
  await expect(link('丙')).toHaveCount(0);
  await expect(link('甲')).toBeVisible();
});
