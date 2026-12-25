import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { card, cardMenu, cards } from './taskBoard';
import { menu, openSettings as openSettingsMenu } from './menu';

test.use({ viewport: { width: 1280, height: 800 } });

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

async function openSettings(page: Page) {
  await openSettingsMenu(page, 'バックアップ');
  await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
}

async function openAllTasks(page: Page) {
  await (await menu(page)).getByRole('link', { name: 'すべてのタスク' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
}

/** 書き出して、保存されたファイルのパスを返す */
async function exportBackup(page: Page): Promise<string> {
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON に書き出す' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^kinari-backup-\d{8}-\d{4}\.json$/);
  const path = await download.path();
  return path;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('書き出したファイルに全データが入っている', async ({ page }) => {
  await addTask(page, '残すタスク');
  await addTask(page, '消したタスク');
  await cardMenu(page, '消したタスク', '削除');

  await openSettings(page);
  const path = await exportBackup(page);
  const backup = JSON.parse(await readFile(path, 'utf-8')) as {
    format: string;
    data: { tasks: { title: string; deletedAt: string | null }[]; statuses: unknown[] };
  };
  expect(backup.format).toBe('kinari-backup');
  expect(backup.data.statuses).toHaveLength(4);
  expect(backup.data.tasks.map((task) => [task.title, task.deletedAt !== null]).sort()).toEqual([
    ['残すタスク', false],
    ['消したタスク', true],
  ]);
});

test('読み込むと確認のうえで置き換わり、「元に戻す」で戻せる', async ({ page }) => {
  await addTask(page, 'バックアップ前');
  await openSettings(page);
  const path = await exportBackup(page);

  await openAllTasks(page);
  await addTask(page, 'あとで足した');
  await expect(cards(page)).toHaveCount(2);

  await openSettings(page);
  await page.getByLabel('バックアップファイルを選ぶ').setInputFiles(path);
  const dialog = page.getByRole('alertdialog', { name: 'バックアップを読み込む' });
  await expect(dialog).toContainText('タスク 1 件');
  await expect(dialog).toContainText('置き換わります');
  await dialog.getByRole('button', { name: '置き換えて読み込む' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('バックアップを読み込みました')).toBeVisible();

  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(card(page, 'バックアップ前')).toBeVisible();

  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(card(page, 'あとで足した')).toBeVisible();
});

test('自動の控えから、取った時点に戻せる', async ({ page }) => {
  await addTask(page, '残っているはず');
  // 1 日 1 回の控えは、開いたあとの空いた時間に取る
  await page.reload();
  await openSettings(page);
  await expect(page.getByText('まだ書き出していません')).toBeVisible();
  const snapshots = page.getByRole('list', { name: '自動の控え' });
  await expect(snapshots.getByRole('listitem')).toHaveCount(1);
  await expect(snapshots).toContainText('毎日の控え');
  await expect(snapshots).toContainText('タスク 1 件');

  await openAllTasks(page);
  await cardMenu(page, '残っているはず', '削除');
  await addTask(page, 'あとで足した');
  await expect(card(page, '残っているはず')).toHaveCount(0);

  await openSettings(page);
  await snapshots.getByRole('button', { name: /の時点に戻す$/ }).click();
  const dialog = page.getByRole('alertdialog', { name: 'この時点に戻す' });
  await expect(dialog).toContainText('置き換わります');
  await dialog.getByRole('button', { name: 'この時点に戻す' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/ の時点に戻しました$/)).toBeVisible();
  // 戻す直前のデータも控えに残る
  await expect(snapshots.getByRole('listitem')).toHaveCount(2);
  await expect(snapshots).toContainText('控えに戻す前');

  await openAllTasks(page);
  await expect(card(page, '残っているはず')).toBeVisible();
  await expect(card(page, 'あとで足した')).toHaveCount(0);
});

test('キャンセルすると何も変わらない', async ({ page }) => {
  await addTask(page, 'そのまま');
  await openSettings(page);
  const path = await exportBackup(page);
  await openAllTasks(page);
  await addTask(page, '追加分');

  await openSettings(page);
  await page.getByLabel('バックアップファイルを選ぶ').setInputFiles(path);
  const dialog = page.getByRole('alertdialog', { name: 'バックアップを読み込む' });
  await dialog.getByRole('button', { name: 'キャンセル' }).click();
  await expect(dialog).toBeHidden();

  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(2);
});

test('バックアップでないファイルは読み込まず、理由を表示する', async ({ page }) => {
  await openSettings(page);
  await page.getByLabel('バックアップファイルを選ぶ').setInputFiles({
    name: 'memo.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello":"world"}'),
  });
  await expect(
    page.getByText(
      '「memo.json」を読み込めませんでした。Ledger のバックアップファイルではありません',
    ),
  ).toBeVisible();
  await expect(page.getByRole('alertdialog')).toBeHidden();
});
