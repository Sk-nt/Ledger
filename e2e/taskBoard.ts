import { expect, type Page } from '@playwright/test';

/** ボード（label は画面の見出し。「完了」の画面ではカードを並べた一覧） */
export function taskBoard(page: Page, label = 'すべてのタスク') {
  return page.getByRole('region', { name: label, exact: true });
}

/** ボードの列（ステータスの名前） */
export function column(page: Page, status: string, label = 'すべてのタスク') {
  return taskBoard(page, label).getByRole('list', { name: status, exact: true });
}

/** 画面のタスクのカードすべて（サブタスクの行は含まない） */
export function cards(page: Page) {
  return page.getByRole('main').locator('[data-task-card]');
}

/** タイトルでタスクのカードを探す */
export function card(page: Page, title: string) {
  return cards(page).filter({ has: page.getByText(title, { exact: true }) });
}

/** カードのタイトルを、画面の上（左の列）から順に読む */
export function cardTitles(page: Page) {
  return cards(page).evaluateAll((elements) =>
    elements.map((element) => element.querySelector('p')?.textContent ?? ''),
  );
}

/** タスクの詳細（小窓） */
export function detail(page: Page) {
  return page.getByRole('dialog');
}

/** 詳細が見るだけの表示で開いていることを確かめる（小窓の名前はタスクの名前） */
export async function expectTaskShown(page: Page, title: string) {
  await expect(detail(page)).toHaveAccessibleName(title);
  await expect(detail(page).getByRole('button', { name: 'タスクを編集' })).toBeVisible();
}

/** 見るだけの表示の右上の鉛筆を押して、編集に切り替える */
export async function editTask(page: Page) {
  await detail(page).getByRole('button', { name: 'タスクを編集' }).click();
  await expect(detail(page).getByRole('textbox', { name: 'タイトル', exact: true })).toBeVisible();
  return detail(page);
}

/** カードをダブルクリックして、詳細を編集で開く（1 回押すと見るだけの表示。2026-12-21） */
export async function openTask(page: Page, title: string) {
  await card(page, title).dblclick();
  await expect(detail(page).getByRole('textbox', { name: 'タイトル', exact: true })).toHaveValue(
    title,
  );
  return detail(page);
}

/**
 * 詳細の小窓で「保存」を押し（見るだけの表示に戻る）、右上の × で閉じる
 * （小窓の中の変更は保存するまで反映されない）
 */
export async function closeTask(page: Page) {
  await detail(page).getByRole('button', { name: '保存', exact: true }).click();
  await expect(detail(page).getByRole('button', { name: 'タスクを編集' })).toBeVisible();
  await detail(page).getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(detail(page)).toBeHidden();
}

/** 詳細を開いて、ステータスなどの選択欄を変えて閉じる */
export async function setTaskField(page: Page, title: string, field: string, option: string) {
  const panel = await openTask(page, title);
  await panel.getByLabel(field, { exact: true }).selectOption({ label: option });
  await closeTask(page);
}

/** 右クリックメニューの項目を選ぶ */
export async function cardMenu(page: Page, title: string, item: string) {
  await card(page, title).click({ button: 'right' });
  await page
    .getByRole('menu', { name: `「${title}」の操作` })
    .getByRole('menuitem', { name: item, exact: true })
    .click();
}
