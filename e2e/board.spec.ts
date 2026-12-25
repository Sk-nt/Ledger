import { expect, test, type Locator, type Page } from '@playwright/test';
import { menu } from './menu';
import { expectTaskShown } from './taskBoard';

test.use({ viewport: { width: 1400, height: 900 } });

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

/** ボードのカード（カード全体がボタン。押すと詳細が開き、つかむと動かせる） */
function card(page: Page, title: string) {
  return page
    .getByRole('region', { name: 'すべてのタスク' })
    .getByRole('button', { name: title, exact: true });
}

function column(page: Page, name: string) {
  return page
    .getByRole('region', { name: 'すべてのタスク' })
    .getByRole('list', { name, exact: true });
}

async function center(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('要素の位置を取得できませんでした');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** マウスでドラッグする（少し動かしてから目的地へ。dnd-kit がドラッグとして認識するように） */
async function drag(page: Page, source: Locator, target: Locator, offsetY = 0) {
  const from = await center(source);
  const to = await center(target);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 10, { steps: 5 });
  await page.mouse.move(to.x, to.y + offsetY, { steps: 20 });
  await page.mouse.move(to.x, to.y + offsetY + 2, { steps: 2 });
  await page.mouse.up();
  // ドロップ直後は、dnd-kit が次のクリックを 1 回無視し、保存もまだ終わっていない。
  // 人の操作ではありえない速さで次の操作をしないよう、少し待つ
  await page.waitForTimeout(500);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('はじめからボードで、ステータスごとの列にカードが並ぶ', async ({ page }) => {
  await addTask(page, 'カード1');
  for (const name of ['未着手', '進行中', '保留']) {
    await expect(column(page, name)).toBeVisible();
  }
  // 完了の列も「完了にする」の受け皿も出さない（完了はカードのチェックボックスで）
  await expect(column(page, '完了')).toHaveCount(0);
  await expect(page.getByRole('region', { name: '完了にする' })).toHaveCount(0);
  await expect(
    column(page, '未着手').getByRole('button', { name: 'カード1', exact: true }),
  ).toBeVisible();
  await expect(column(page, '進行中').getByText('ここにカードを移動できます')).toBeVisible();

  await page.reload();
  await expect(column(page, '未着手')).toBeVisible();
});

test('マウスで別の列へ動かすとステータスが変わり、リロードしても残る', async ({ page }) => {
  await addTask(page, '動かすカード');

  await drag(page, card(page, '動かすカード'), column(page, '進行中'));
  await expect(
    column(page, '進行中').getByRole('button', { name: '動かすカード', exact: true }),
  ).toBeVisible();
  await expect(column(page, '未着手').getByText('ここにカードを移動できます')).toBeVisible();

  await page.reload();
  await expect(
    column(page, '進行中').getByRole('button', { name: '動かすカード', exact: true }),
  ).toBeVisible();
});

test('マウスで同じ列の中の順番を入れ替えられる', async ({ page }) => {
  await addTask(page, 'カードA');
  await addTask(page, 'カードB');
  await addTask(page, 'カードC');
  const todo = column(page, '未着手');
  await expect(todo.getByRole('listitem')).toContainText(['カードA', 'カードB', 'カードC']);

  await drag(
    page,
    card(page, 'カードC'),
    todo.getByRole('listitem').filter({ hasText: 'カードA' }),
    -10,
  );
  await expect(todo.getByRole('listitem')).toContainText(['カードC', 'カードA', 'カードB']);

  // 保存されたデータで確かめる（リロードしても同じ順）
  await page.reload();
  await expect(todo.getByRole('listitem')).toContainText(['カードC', 'カードA', 'カードB']);
});

test('カードのチェックボックスで完了になり、「完了」へ移る', async ({ page }) => {
  await addTask(page, '終わらせる');
  await page
    .getByRole('region', { name: 'すべてのタスク' })
    .getByRole('checkbox', { name: '「終わらせる」を完了にする' })
    .click();
  // チェックボックスを押しても詳細は開かない
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByText('「終わらせる」を完了にしました。「完了」で見られます'),
  ).toBeVisible();
  await expect(card(page, '終わらせる')).toHaveCount(0);

  await (await menu(page)).getByRole('link', { name: '完了', exact: true }).click();
  // 「完了」のボードは、未着手などの列に分けず、完了したタスクのカードを並べる
  const doneCards = page.getByRole('list', { name: '完了', exact: true });
  await expect(doneCards.getByRole('button', { name: '終わらせる', exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: '未着手', exact: true })).toHaveCount(0);
});

test('カードを押すと見るだけの表示、ダブルクリックで編集が開き、閉じるとカードにフォーカスが戻る', async ({
  page,
}) => {
  await addTask(page, '詳しく見る');
  const panel = page.getByRole('dialog');
  // 1 回押すと見るだけの表示
  await card(page, '詳しく見る').click();
  await expectTaskShown(page, '詳しく見る');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  // ダブルクリックすると、はじめから編集
  const steps = await page.evaluate(() => window.history.length);
  await card(page, '詳しく見る').dblclick();
  const input = panel.getByRole('textbox', { name: 'タイトル', exact: true });
  await expect(input).toHaveValue('詳しく見る');
  await expect(input).toBeFocused();
  expect(await page.evaluate(() => window.history.length)).toBe(steps + 1);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(card(page, '詳しく見る')).toBeFocused();

  // キーボードでは Enter で開く
  await page.keyboard.press('Enter');
  await expectTaskShown(page, '詳しく見る');
});

test('ダブルクリックでは見るだけの表示を挟まず、間隔は OS の設定に合わせていく', async ({
  page,
}) => {
  await addTask(page, '押し方の確認');
  const panel = page.getByRole('dialog');
  const title = panel.getByRole('textbox', { name: 'タイトル', exact: true });
  const box = await card(page, '押し方の確認').boundingBox();
  if (!box) throw new Error('カードが見えません');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // 見るだけの表示（右上に鉛筆がある）が一度でも出たら、印を付ける
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('[role="dialog"] button[aria-label="タスクを編集"]')) {
        document.documentElement.dataset.viewed = 'true';
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  const viewed = () => page.evaluate(() => document.documentElement.dataset.viewed === 'true');
  /** 2 回押す。続けて何回目かは、本物では OS の設定に従ってブラウザが数える */
  const pressTwice = async (gap: number, count: 1 | 2, hold = 0) => {
    await page.mouse.down({ clickCount: 1 });
    await page.mouse.up({ clickCount: 1 });
    await page.waitForTimeout(gap);
    await page.mouse.down({ clickCount: count });
    await page.waitForTimeout(hold);
    await page.mouse.up({ clickCount: count });
  };

  // 2 回目を長く押していても、待ち時間が過ぎて見るだけの表示が出たりしない
  await pressTwice(80, 2, 400);
  await expect(title).toHaveValue('押し方の確認');
  expect(await viewed()).toBe(false);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // 続けて押してもダブルクリックでなければ、見るだけの表示
  await pressTwice(80, 1);
  await expectTaskShown(page, '押し方の確認');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // 覚えている間隔より長く空いてもダブルクリックと数えられたら、次からはその長さまで待つ
  await pressTwice(600, 2);
  await expect(panel).toBeHidden();
  await page.evaluate(() => {
    delete document.documentElement.dataset.viewed;
  });
  // すぐ押すと、OS なら「続けて 3 回目」と数える。ここで送るのは「1 回目」なので、間を空けてから押す
  await page.waitForTimeout(1000);
  await pressTwice(350, 2);
  await expect(title).toHaveValue('押し方の確認');
  expect(await viewed()).toBe(false);
});

test('つかんで動かしたときは詳細パネルを開かない', async ({ page }) => {
  await addTask(page, '開かずに動かす');
  await drag(page, card(page, '開かずに動かす'), column(page, '保留'));
  await expect(column(page, '保留').getByRole('button', { name: '開かずに動かす' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('列は横にスクロールしなくても、すべて画面に収まる', async ({ page }) => {
  await addTask(page, '幅の確認');
  const board = page.getByRole('region', { name: 'すべてのタスク' });
  const overflow = await board.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const viewport = page.viewportSize();
  for (const name of ['未着手', '進行中', '保留']) {
    const box = await column(page, name).boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport?.width ?? 0);
  }
});

test('列の高さは画面に合わせて決まり、多いときは列の中でスクロールして、矢印で先頭に戻れる', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 640 });
  for (let i = 1; i <= 10; i += 1) await addTask(page, `カード${String(i)}`);
  const todo = column(page, '未着手');
  await expect(todo.getByRole('button', { name: /^カード/ })).toHaveCount(10);

  // 画面の下で止まり、列の中だけがスクロールできる
  const box = await todo.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(640);
  expect(await todo.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const back = page.getByRole('button', { name: '「未着手」の先頭へ戻る' });
  await expect(back).toBeHidden();

  await todo.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(back).toBeVisible();
  const first = todo.getByRole('button', { name: /^カード/ }).first();
  await expect(first).not.toBeInViewport();
  await back.click();
  await expect(first).toBeInViewport();
  await expect(back).toBeHidden();
  await expect(first).toBeFocused();

  // 画面の大枠（メインの領域）はスクロールしない
  const main = page.getByRole('main');
  expect(await main.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
});

test('サブタスクは別のカードにならず、親のカードの中で折りたため、完了にできる', async ({
  page,
}) => {
  await addTask(page, '引っ越し');
  await card(page, '引っ越し').dblclick();
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'サブタスクを追加' });
  // 「サブタスクを追加」を押すと名前の欄が出る（2026-12-21）
  if ((await input.count()) === 0) {
    await page.getByRole('dialog').getByRole('button', { name: 'サブタスクを追加' }).click();
  }
  await input.fill('見積もりを取る');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  const todo = column(page, '未着手');
  await expect(todo.getByRole('button', { name: '引っ越し', exact: true })).toBeVisible();
  // サブタスクのカードは並ばない
  await expect(todo.getByRole('button', { name: '見積もりを取る', exact: true })).toHaveCount(1);
  await expect(todo.locator(':scope > li')).toHaveCount(1);

  const toggle = todo.getByRole('button', { name: '「引っ越し」のサブタスク' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toContainText('0/1');

  await todo.getByRole('checkbox', { name: '「見積もりを取る」を完了にする' }).click();
  await expect(toggle).toContainText('1/1');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(todo.getByRole('checkbox', { name: /見積もりを取る/ })).toHaveCount(0);
});

test('ボードのサブタスクを右クリックすると、そのサブタスクのメニューが開き、親は残る', async ({
  page,
}) => {
  await addTask(page, '大掃除');
  await card(page, '大掃除').dblclick();
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'サブタスクを追加' });
  // 「サブタスクを追加」を押すと名前の欄が出る（2026-12-21）
  if ((await input.count()) === 0) {
    await page.getByRole('dialog').getByRole('button', { name: 'サブタスクを追加' }).click();
  }
  await input.fill('窓を拭く');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  const todo = column(page, '未着手');
  await todo.getByRole('button', { name: '窓を拭く', exact: true }).click({ button: 'right' });
  await page
    .getByRole('menu', { name: '「窓を拭く」の操作' })
    .getByRole('menuitem', { name: '削除' })
    .click();

  await expect(todo.getByRole('button', { name: '大掃除', exact: true })).toBeVisible();
  await expect(todo.getByRole('button', { name: '窓を拭く', exact: true })).toHaveCount(0);
  await expect(todo.getByRole('button', { name: '「大掃除」のサブタスク' })).toHaveCount(0);
});

test('カードを選んで F2 を押すと、タスクの名前を変えられる', async ({ page }) => {
  await addTask(page, '古い名前');
  await card(page, '古い名前').focus();
  await page.keyboard.press('F2');
  const rename = page.getByRole('dialog', { name: 'タスクの名前を変更' });
  await expect(rename.getByRole('textbox', { name: 'タスク名' })).toHaveValue('古い名前');
  await rename.getByRole('textbox', { name: 'タスク名' }).fill('新しい名前');
  await rename.getByRole('button', { name: '変更する' }).click();
  await expect(rename).toBeHidden();
  await expect(card(page, '新しい名前')).toBeVisible();
});

test('完了したタスクは下の一覧に出る', async ({ page }) => {
  await addTask(page, '選ぶカード');
  await addTask(page, '終えるカード');

  // 完了にすると、ボードから消えて下の「完了したタスク」に出る
  const done = page.getByRole('region', { name: /^完了したタスク/ });
  // はじめは折りたたんであり、見出しを押すと開く
  const toggle = done.getByRole('button', { name: /^完了したタスク/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(done.getByText('完了したものはまだありません。')).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(done.getByText('完了したものはまだありません。')).toBeVisible();
  await page.getByRole('checkbox', { name: '「終えるカード」を完了にする' }).click();
  await expect(card(page, '終えるカード')).toHaveCount(0);
  await expect(done.getByRole('button', { name: /^終えるカード/ })).toBeVisible();

  // 一覧のチェックを外すと、ボードに戻る
  await done.getByRole('checkbox', { name: '「終えるカード」を未完了に戻す' }).click();
  await expect(card(page, '終えるカード')).toBeVisible();
  await expect(done.getByText('完了したものはまだありません。')).toBeVisible();
});

test('完了したタスクは、確かめてからまとめて削除でき、「元に戻す」で戻せる', async ({ page }) => {
  await addTask(page, '残すカード');
  await addTask(page, '済んだ 1');
  await addTask(page, '済んだ 2');
  await page.getByRole('checkbox', { name: '「済んだ 1」を完了にする' }).click();
  await page.getByRole('checkbox', { name: '「済んだ 2」を完了にする' }).click();

  const done = page.getByRole('region', { name: /^完了したタスク/ });
  await expect(done.getByRole('button', { name: /^完了したタスク/ })).toContainText('2 件');
  await done.getByRole('button', { name: '完了したものをすべて削除' }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('完了したタスク 2 件');
  await confirm.getByRole('button', { name: '削除する' }).click();
  await expect(confirm).toBeHidden();
  await expect(done.getByRole('button', { name: /^完了したタスク/ })).toContainText('0 件');
  // 完了していないタスクは残る。完了したものがなければ押せない
  await expect(card(page, '残すカード')).toBeVisible();
  await expect(done.getByRole('button', { name: '完了したものをすべて削除' })).toBeDisabled();

  // 完了にしたときの「元に戻す」も出ているので、いま消した分のトーストで押す
  await page
    .getByRole('listitem')
    .filter({ hasText: '完了したタスク 2 件を削除しました' })
    .getByRole('button', { name: '元に戻す' })
    .click();
  await expect(done.getByRole('button', { name: /^完了したタスク/ })).toContainText('2 件');
});

test('カードをダブルクリックしても、カードの文字は選択されない', async ({ page }) => {
  await addTask(page, '選ばれない文字');
  await card(page, '選ばれない文字').dblclick();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
});
