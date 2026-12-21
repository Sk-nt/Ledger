import { expect, test } from '@playwright/test';
import { card, editTask, expectTaskShown } from './taskBoard';

/** マウスを使わずに、キーボードだけで主な操作ができるかを確かめる */

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('キーボードだけで追加・詳細の編集・完了ができる', async ({ page }) => {
  // 追加：Q で開き、Enter で保存
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  await page.keyboard.type('キーボードのタスク');
  await page.keyboard.press('Enter');
  const target = card(page, 'キーボードのタスク');
  await expect(target).toBeVisible();

  // 詳細：カードにフォーカスして Enter で開く。Esc で閉じるとフォーカスがカードに戻る
  await target.focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog');
  await expectTaskShown(page, 'キーボードのタスク');
  await editTask(page);
  const title = panel.getByRole('textbox', { name: 'タイトル', exact: true });
  await expect(title).toHaveValue('キーボードのタスク');
  await panel.getByLabel('ステータス', { exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(
    panel.getByLabel('ステータス', { exact: true }).locator('option:checked'),
  ).not.toHaveText('未着手');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(target).toBeFocused();

  // 完了：もう一度 Enter で開き、鉛筆で編集に切り替えて、ステータスを完了にする
  await page.keyboard.press('Enter');
  await editTask(page);
  await panel.getByLabel('ステータス', { exact: true }).focus();
  await panel.getByLabel('ステータス', { exact: true }).selectOption({ label: '完了' });
  await expect(
    panel.getByLabel('ステータス', { exact: true }).locator('option:checked'),
  ).toHaveText('完了');
  // Ctrl＋Enter で保存すると見るだけの表示に戻り、Esc で閉じると、
  // 完了にしたタスクは「すべてのタスク」から消えている（編集中の Esc は変更を捨てて閉じる）
  await page.keyboard.press('Control+Enter');
  await expect(panel.getByRole('button', { name: 'タスクを編集' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(target).toHaveCount(0);
});

test('詳細なフィルターのポップオーバーは Esc で閉じ、ボタンにフォーカスが戻る', async ({
  page,
}) => {
  const trigger = page.getByRole('button', { name: /^詳細なフィルター\s*(（\s*\d+\s*）)?$/ });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const addCondition = page.getByRole('button', { name: '条件を追加' });
  await expect(addCondition).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(addCondition).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('ダイアログの中ではフォーカスが外に出ない', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 15; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await dialog.evaluate((element) => element.contains(document.activeElement));
    expect(inside).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
