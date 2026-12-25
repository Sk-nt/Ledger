import { expect, test, type Page } from '@playwright/test';
import { cardMenu, closeTask, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

function dateFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

// 期日はタスクの詳細（小窓）の「タスクの設定」にある。+1 は右クリックのメニューだけ（2026-12-21）
const due = (page: Page) => page.getByRole('dialog').getByLabel('期日', { exact: true });

/** 右クリックで +1 して、詳細の期日を確かめ、保存せずに閉じる */
async function plusOneAndCheck(page: Page, title: string, expected: string) {
  await cardMenu(page, title, '1 日延ばす（+1）');
  await openTask(page, title);
  await expect(due(page)).toHaveValue(expected);
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('+1 で期日が 1 日延び、期日なし・期限切れなら明日になる', async ({ page }) => {
  await addTask(page, '延ばすタスク');

  // 期日なし → 明日
  await plusOneAndCheck(page, '延ばすタスク', dateFromToday(1));

  // 期日あり → その翌日
  await plusOneAndCheck(page, '延ばすタスク', dateFromToday(2));

  // 期限切れ → 明日
  await openTask(page, '延ばすタスク');
  await due(page).fill(dateFromToday(-5));
  await closeTask(page);
  await plusOneAndCheck(page, '延ばすタスク', dateFromToday(1));

  // 編集の画面には +1 を出さない
  await openTask(page, '延ばすタスク');
  await expect(
    page.getByRole('dialog').getByRole('button', { name: /期日を 1 日延ばす/ }),
  ).toHaveCount(0);
});

test('右クリックの +1 は、通知の「元に戻す」で延ばす前の期日に戻せる', async ({ page }) => {
  await addTask(page, '戻すタスク');
  await openTask(page, '戻すタスク');
  await due(page).fill(dateFromToday(3));
  await closeTask(page);
  await cardMenu(page, '戻すタスク', '1 日延ばす（+1）');
  const undo = page.getByRole('button', { name: '元に戻す' });
  await undo.click();
  // 押した通知は消える（押せたことの確認）
  await expect(undo).toHaveCount(0);
  await expect(page.getByText('操作に失敗しました')).toHaveCount(0);
  // 保存されたデータ（IndexedDB）でも確かめる
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<(string | null)[]>((resolve, reject) => {
            const request = indexedDB.open('kinari');
            request.onerror = () => {
              reject(new Error('IndexedDB を開けませんでした'));
            };
            request.onsuccess = () => {
              const all = request.result.transaction('tasks').objectStore('tasks').getAll();
              all.onsuccess = () => {
                resolve((all.result as { dueDate: string | null }[]).map((t) => t.dueDate));
                request.result.close();
              };
            };
          }),
      ),
    )
    .toEqual([dateFromToday(3)]);
});

test('カードの右クリックメニューからも +1 できる', async ({ page }) => {
  await addTask(page, 'メニューで延ばす');
  await cardMenu(page, 'メニューで延ばす', '1 日延ばす（+1）');
  await openTask(page, 'メニューで延ばす');
  await expect(due(page)).toHaveValue(dateFromToday(1));
});
