import { expect, test, type Page } from '@playwright/test';
import { menu } from './menu';
import { card, cardMenu, cards, expectTaskShown, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

function list(page: Page) {
  return page.getByRole('region', { name: 'すべてのタスク', exact: true });
}

function panel(page: Page) {
  return page.getByRole('dialog');
}

async function addSubtask(page: Page, title: string) {
  const input = panel(page).getByRole('textbox', { name: 'サブタスクを追加' });
  // 「サブタスクを追加」を押すと名前の欄が出る（2026-12-21）
  if ((await input.count()) === 0) {
    await panel(page).getByRole('button', { name: 'サブタスクを追加' }).click();
  }
  await input.fill(title);
  await input.press('Enter');
  await expect(input).toHaveValue('');
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await addTask(page, '旅行の準備');
  await openTask(page, '旅行の準備');
  await addSubtask(page, '宿を取る');
  await addSubtask(page, '切符を買う');
});

test('詳細パネルでサブタスクを追加し、完了にすると進み具合が変わる', async ({ page }) => {
  const section = panel(page).getByRole('list', { name: 'サブタスク' });
  await expect(section.getByText('宿を取る', { exact: true })).toBeVisible();
  await expect(panel(page)).toContainText('0/2');

  // 保存してから表示が変わる（名前も「未完了に戻す」になる）ので、click() で押して結果を見る
  await section.getByRole('checkbox', { name: '「宿を取る」を完了にする' }).click();
  await expect(section.getByRole('checkbox', { name: '「宿を取る」を未完了に戻す' })).toBeChecked();
  await expect(panel(page)).toContainText('1/2');

  // 子を開くと親へのリンクが出る
  // 1 回押しただけでは移動せず、ダブルクリックで移動する
  const ticket = section.getByText('切符を買う', { exact: true });
  await ticket.click();
  await expect(panel(page).getByRole('textbox', { name: 'タイトル', exact: true })).toHaveValue(
    '旅行の準備',
  );
  // 移動した先は、見るだけの表示で開く
  await ticket.dblclick();
  await expectTaskShown(page, '切符を買う');
  await panel(page).getByRole('button', { name: '親タスク：旅行の準備' }).click();
  await expectTaskShown(page, '旅行の準備');
  // 見るだけの表示でも、サブタスクの完了だけは切り替えられる（追加の欄は出さない）
  await panel(page).getByRole('checkbox', { name: '「切符を買う」を完了にする' }).click();
  await expect(panel(page)).toContainText('2/2');
  await expect(panel(page).getByRole('textbox', { name: 'サブタスクを追加' })).toHaveCount(0);
});

test('ボードでは親のカードの中に並び、折りたたみはリロード後も残る', async ({ page }) => {
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();

  const toggle = list(page).getByRole('button', { name: '「旅行の準備」のサブタスク' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(list(page)).toContainText('0/2');

  // サブタスクは別のカードにせず、親のカードの中に並ぶ
  await expect(cards(page)).toHaveCount(1);
  const subtasks = list(page).getByRole('list', { name: '「旅行の準備」のサブタスク' });
  await expect(subtasks.getByRole('listitem')).toHaveText(['宿を取る', '切符を買う']);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(subtasks).toHaveCount(0);

  await page.reload();
  await expect(
    list(page).getByRole('button', { name: '「旅行の準備」のサブタスク' }),
  ).toHaveAttribute('aria-expanded', 'false');
  await expect(subtasks).toHaveCount(0);
});

test('親を削除するとサブタスクも一緒に消える', async ({ page }) => {
  await page.keyboard.press('Escape');
  await expect(
    list(page).getByRole('button', { name: '「旅行の準備」のサブタスク' }),
  ).toBeVisible();

  await cardMenu(page, '旅行の準備', '削除');
  await expect(page.getByText('（サブタスク 2 件も含む）', { exact: false })).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
});

test('Enter を押さずに欄の外へ出ても、入力したサブタスクは追加される', async ({ page }) => {
  const input = panel(page).getByRole('textbox', { name: 'サブタスクを追加' });
  // 「サブタスクを追加」を押すと名前の欄が出る（2026-12-21）
  if ((await input.count()) === 0) {
    await panel(page).getByRole('button', { name: 'サブタスクを追加' }).click();
  }
  await input.fill('荷物をまとめる');
  await panel(page).getByRole('heading', { name: 'サブタスク' }).click();
  await expect(input).toHaveValue('');
  await expect(
    panel(page)
      .getByRole('list', { name: 'サブタスク' })
      .getByText('荷物をまとめる', { exact: true }),
  ).toBeVisible();

  // 「追加」ボタンでも追加できる
  await input.fill('鍵を預ける');
  await panel(page).getByRole('button', { name: '追加', exact: true }).click();
  await expect(
    panel(page).getByRole('list', { name: 'サブタスク' }).getByText('鍵を預ける', { exact: true }),
  ).toBeVisible();
  await expect(panel(page)).toContainText('0/4');
});

test('詳細パネルのサブタスクは、矢印で移動でき、右クリックで削除できる', async ({ page }) => {
  const section = panel(page).getByRole('list', { name: 'サブタスク' });
  await section.getByRole('button', { name: '「切符を買う」へ移動' }).click();
  await expectTaskShown(page, '切符を買う');
  await panel(page).getByRole('button', { name: '親タスク：旅行の準備' }).click();
  await expectTaskShown(page, '旅行の準備');

  await section.getByText('宿を取る', { exact: true }).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '「宿を取る」の操作' });
  await expect(menu).toBeVisible();
  // メニューがパネルの下に隠れていないこと（重なり順がパネルより上）
  const layers = await menu.evaluate((element) => {
    const wrapper = element.closest('[data-radix-popper-content-wrapper]') ?? element;
    const dialog = document.querySelector('[role="dialog"]');
    return {
      menu: Number(getComputedStyle(wrapper).zIndex),
      panel: dialog ? Number(getComputedStyle(dialog).zIndex) : 0,
    };
  });
  expect(layers.menu).toBeGreaterThan(layers.panel);
  // サブタスクのメニューには期日の操作を出さない
  await expect(menu.getByRole('menuitem', { name: '今日にする' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: '完了にする' })).toBeVisible();
  await menu.getByRole('menuitem', { name: '削除' }).click();
  await expect(section.getByText('宿を取る', { exact: true })).toHaveCount(0);
  await expect(panel(page)).toContainText('0/1');
  // 親は残っている
  await expect(panel(page)).toHaveAccessibleName('旅行の準備');

  // パネルを開いている間、通知は読み上げの対象外になるので、閉じてから「元に戻す」を押す
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await page
    .getByRole('listitem')
    .filter({ hasText: '「宿を取る」を削除しました' })
    .getByRole('button', { name: '元に戻す' })
    .click();
  await expect(list(page)).toContainText('0/2');
});

test('親を完了にすると、サブタスクも完了になる', async ({ page }) => {
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await cardMenu(page, '旅行の準備', '完了にする');
  // 親ごと「すべてのタスク」から消え、「完了」で親とサブタスクがそろって見える
  await expect(card(page, '旅行の準備')).toHaveCount(0);
  await (await menu(page)).getByRole('link', { name: '完了', exact: true }).click();
  await expect(card(page, '旅行の準備')).toBeVisible();
  await expect(card(page, '宿を取る')).toBeVisible();
  await expect(card(page, '切符を買う')).toBeVisible();
});

test('親を完了にしても、「元に戻す」でサブタスクごと戻せる', async ({ page }) => {
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await cardMenu(page, '旅行の準備', '完了にする');
  await expect(card(page, '旅行の準備')).toHaveCount(0);
  await page
    .getByRole('listitem')
    .filter({ hasText: '「旅行の準備」を完了にしました（サブタスク 2 件も含む）' })
    .getByRole('button', { name: '元に戻す' })
    .click();
  await expect(card(page, '旅行の準備')).toBeVisible();
  await expect(list(page)).toContainText('0/2');
});
