import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './menu';

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  // 画面ができてから（キー操作を受け付けるようになってから）始める
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
});

const dialog = (page: Page) => page.getByRole('dialog', { name: 'キーボードショートカット' });

test('ショートカット一覧は小窓で、左下の ≡ のメニューから開ける', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'メインメニュー' });
  await nav.getByRole('button', { name: 'その他のメニュー' }).click();
  await page
    .getByRole('dialog', { name: 'その他のメニュー' })
    .getByRole('button', { name: /キーボードショートカット/ })
    .click();
  await expect(dialog(page).getByText('コマンドパレットを開く（検索・移動・追加）')).toBeVisible();
  await expect(dialog(page).getByRole('heading', { name: 'タスクのタイムライン' })).toBeVisible();
  // 2026-12-21 に外した操作は出さない
  for (const removed of [
    '右クリックのメニューを開く（タスク・予定の上で）',
    '最初／最後の候補へ移る',
    '完了のチェックを切り替える',
    'カードを持ち上げる／置く',
    '持ち上げたカードを動かす',
    '動かすのを取り消す',
    '候補を選ぶ',
    '選んだ候補を実行する',
    'タスクの詳細を開く／入力を確定する',
    'カードを別の列・日へ動かす',
  ]) {
    await expect(dialog(page).getByText(removed, { exact: true })).toHaveCount(0);
  }
  // 画面は移らない。× で閉じる
  await expect(page).not.toHaveURL(/settings/);
  await dialog(page).getByRole('button', { name: '閉じる' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();

  // 設定の画面には一覧を置かない
  await openSettings(page);
  await expect(
    page.getByRole('heading', { level: 2, name: 'キーボードショートカット' }),
  ).toHaveCount(0);
});

test('? キーと Ctrl＋/ で一覧を開き、Esc で閉じる', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('?');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await page.keyboard.press('ControlOrMeta+/');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
});

test('Ctrl＋, で設定を開く', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('ControlOrMeta+,');
  await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
});

test('入力欄の中で ? を打っても開かない', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  await page.keyboard.type('なぜ?');
  await expect(
    page.getByRole('dialog', { name: 'タスクを追加' }).getByRole('textbox').first(),
  ).toHaveValue('なぜ?');
  await expect(dialog(page)).toHaveCount(0);
});

test('コマンドパレットからも開ける', async ({ page }) => {
  await page.keyboard.press('Control+k');
  // 一覧の「グループ」の選択欄も combobox なので、パレットの中に絞る
  await page
    .getByRole('dialog', { name: 'コマンドパレット' })
    .getByRole('combobox')
    .fill('しょーとかっと');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
});

test('一覧には、カレンダーのマウスの操作もアイコン付きで出る', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('?');
  // 種類ごとの欄（2026-12-17 に全体を見直した）
  for (const title of [
    'どこでも',
    'タスク',
    'タスクのタイムライン',
    'カレンダー（予定）',
    'ノートの一覧',
    'ノートの本文',
  ]) {
    await expect(dialog(page).getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await expect(dialog(page).getByText('帯を 1 日ずつ動かす')).toBeVisible();
  await expect(dialog(page).getByText('大見出し／中見出し／小見出し')).toBeVisible();
  const section = dialog(page).getByRole('region', { name: 'カレンダー（予定）' });
  await expect(section).toBeVisible();
  await expect(section.getByText('予定を別の日・時刻へ移動する')).toBeVisible();
  await expect(section.getByText('予定を複写する（押したまま落とす）')).toBeVisible();
  // マウスの操作の名前は読み上げにも入る（右クリックはアイコンだけを見せる）
  await expect(section.getByText('右クリック').first()).toBeAttached();
  await expect(section.getByText('ドラッグ').first()).toBeVisible();
  await expect(section.locator('svg').first()).toBeVisible();
});
