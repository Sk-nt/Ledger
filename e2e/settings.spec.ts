import { expect, test, type Page } from '@playwright/test';
import { menu, openSettings as openSettingsMenu } from './menu';
import { cardMenu, column, setTaskField } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

async function openSettings(page: Page, section: string) {
  await openSettingsMenu(page, section);
  await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
}

async function openAllTasks(page: Page) {
  await (await menu(page)).getByRole('link', { name: 'すべてのタスク' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
}

function statusNames(page: Page) {
  return page
    .getByRole('list', { name: 'ステータス' })
    .getByRole('textbox')
    .evaluateAll((elements) =>
      elements.map((element) => (element instanceof HTMLInputElement ? element.value : '')),
    );
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('ステータスを追加・名前変更・並べ替えでき、削除するとタスクは移し先に移る', async ({
  page,
}) => {
  await openSettings(page, 'ステータス');
  await page.getByLabel('新しいステータスの名前').fill('レビュー待ち');
  await page.getByRole('button', { name: 'ステータスを追加' }).click();
  await expect
    .poll(() => statusNames(page))
    .toEqual(['未着手', '進行中', '完了', '保留', 'レビュー待ち']);

  const name = page.getByRole('textbox', { name: '「レビュー待ち」の名前' });
  await name.fill('確認待ち');
  await name.press('Enter');
  await page.getByRole('button', { name: '「確認待ち」を上へ' }).click();
  await expect
    .poll(() => statusNames(page))
    .toEqual(['未着手', '進行中', '完了', '確認待ち', '保留']);

  await page.reload();
  await expect
    .poll(() => statusNames(page))
    .toEqual(['未着手', '進行中', '完了', '確認待ち', '保留']);

  await openAllTasks(page);
  await addTask(page, 'レビュー依頼');
  await setTaskField(page, 'レビュー依頼', 'ステータス', '確認待ち');

  await openSettings(page, 'ステータス');
  await expect(
    page
      .getByRole('listitem')
      .filter({ has: page.getByRole('textbox', { name: '「確認待ち」の名前' }) }),
  ).toContainText('1 件');
  await page.getByRole('button', { name: '「確認待ち」を削除' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'ステータス「確認待ち」を削除' });
  await expect(dialog).toContainText('タスク 1 件');
  await dialog.getByLabel('移し先').selectOption({ label: '進行中' });
  await dialog.getByRole('button', { name: '削除する' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => statusNames(page)).toEqual(['未着手', '進行中', '完了', '保留']);

  await openAllTasks(page);
  await expect(column(page, '進行中')).toContainText('レビュー依頼');
});

test('種類が「完了」の最後のステータスは、種類を変えられない', async ({ page }) => {
  await openSettings(page, 'ステータス');
  const kind = page.getByLabel('「完了」の種類');
  await kind.selectOption({ label: '種類：未着手' });
  await expect(
    page.getByText('種類が「完了」のステータスは最低 1 つ必要です', { exact: true }),
  ).toBeVisible();
  await expect(kind).toHaveValue('done');
});

test('タグを追加・名前と色の変更・削除できる', async ({ page }) => {
  await openSettings(page, 'タグ');
  await expect(page.getByText('タグはまだありません')).toBeVisible();
  await page.getByLabel('新しいタグの名前').fill('仕事');
  await page.getByRole('button', { name: 'タグを追加' }).click();

  const name = page.getByRole('textbox', { name: 'タグ「仕事」の名前' });
  await name.fill('しごと');
  await name.press('Enter');
  const color = page.getByLabel('タグ「しごと」の色');
  await color.selectOption({ label: 'レッド' });
  await page.reload();
  await expect(page.getByLabel('タグ「しごと」の色')).toHaveValue('red');

  await page.getByRole('button', { name: 'タグ「しごと」を削除' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'タグ「しごと」を削除' });
  await dialog.getByRole('button', { name: '削除する' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('タグはまだありません')).toBeVisible();
});

test('ゴミ箱から元に戻せ、完全に削除もできる', async ({ page }) => {
  await addTask(page, '消すタスク');
  await cardMenu(page, '消すタスク', '削除');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();

  await openSettings(page, 'ゴミ箱');
  const trash = page.getByRole('list', { name: 'ゴミ箱のタスク' });
  await expect(trash).toContainText('消すタスク');
  await expect(trash).toContainText('あと 30 日で完全に削除');
  await page.getByRole('button', { name: '「消すタスク」を元に戻す' }).click();
  await expect(page.getByText('ゴミ箱は空です')).toBeVisible();

  await openAllTasks(page);
  await cardMenu(page, '消すタスク', '削除');
  await openSettings(page, 'ゴミ箱');
  await page.getByRole('button', { name: '「消すタスク」を完全に削除' }).click();
  const dialog = page.getByRole('alertdialog', { name: '完全に削除' });
  await expect(dialog).toContainText('元に戻せません');
  await dialog.getByRole('button', { name: '完全に削除する' }).click();
  await expect(page.getByText('ゴミ箱は空です')).toBeVisible();

  await page.reload();
  await expect(page.getByText('ゴミ箱は空です')).toBeVisible();
});

test('設定の「アカウント」で、使えるかどうかとログインの入り口がわかる', async ({ page }) => {
  await page.goto('./#/settings');
  const sync = page.getByRole('region', { name: 'アカウント' });
  // 接続先（GitHub の Variables）があるビルドではログインのボタン、ないビルドでは使えないことを出す
  await expect(
    sync
      .getByRole('button', { name: 'Google でログイン' })
      .or(sync.getByText('このビルドでは同期を使えません')),
  ).toBeVisible();
});

/** 通知のテストで、ページの中で動かす偽物（ただの JavaScript） */
const NOTIFICATION_STUB = `(() => {
  window.shownNotifications = [];
  window.initErrors = [];
  let permission = 'default';
  try {
    Object.defineProperty(Notification, 'permission', {
      configurable: true,
      get: () => permission,
    });
    Object.defineProperty(Notification, 'requestPermission', {
      configurable: true,
      writable: true,
      value: () => {
        permission = 'granted';
        return Promise.resolve(permission);
      },
    });
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
      configurable: true,
      value: () =>
        Promise.resolve({
          showNotification: (title, options) => {
            window.shownNotifications.push({ title, body: (options && options.body) || '' });
            return Promise.resolve();
          },
        }),
    });
  } catch (error) {
    window.initErrors.push(String(error));
  }
})();`;

test('設定の「通知」でオンにでき、試しの通知が出る', async ({ page }) => {
  await page.goto('./#/settings/notifications');
  const onOff = page.getByRole('checkbox', { name: '通知を使う' });
  await expect(onOff).not.toBeChecked();
  await expect(page.getByRole('combobox', { name: '時刻のある予定・期限は' })).toBeDisabled();

  // 通知の許可と、通知を出す所を、記録する偽物に差し替える（本物の Notification の「許可の状態」と
  // 「許可を求める」だけを差し替え、通知は Service Worker の側で記録する）。
  // ページより先に仕込む addInitScript は CI で動かなかったので、開いたあと・押す前にページの中で差し替える
  // （アプリは「通知を使う」を押したときに、許可の状態を読み直す）
  await page.evaluate(NOTIFICATION_STUB);

  // オンになるのは許可を確かめたあとなので、押してから待って確かめる
  await onOff.click();
  // 落ちたときに原因が分かるよう、許可と保存した設定を先に確かめる
  await expect
    .poll(() =>
      page.evaluate(() => ({
        initErrors: (window as unknown as { initErrors: string[] }).initErrors,
        permission: Notification.permission,
        stored: localStorage.getItem('ledger:reminders'),
        status: document.querySelector('[role="status"]')?.textContent ?? null,
      })),
    )
    .toMatchObject({
      initErrors: [],
      permission: 'granted',
      stored: expect.stringContaining('"enabled":true'),
    });
  await expect(onOff).toBeChecked();
  const lead = page.getByRole('combobox', { name: '時刻のある予定・期限は' });
  await expect(lead).toBeEnabled();
  await lead.selectOption({ label: '30 分前' });

  await page.getByRole('button', { name: '試しに通知する' }).click();
  await expect(page.getByText('試しの通知を出しました')).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { shownNotifications: { title: string }[] }).shownNotifications,
    ),
  ).toEqual([{ title: 'Ledger の通知', body: 'このように予定とタスクをお知らせします' }]);

  // この端末に覚えている
  await page.reload();
  await expect(page.getByRole('combobox', { name: '時刻のある予定・期限は' })).toHaveValue('30');
});
