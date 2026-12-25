import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './menu';
import { card, closeTask, column, expectTaskShown, openTask } from './taskBoard';

// 小窓がフェードで出る途中の位置や色の濃さを測らないよう、動きを止める
test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page, screen: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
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

function panel(page: Page) {
  return page.getByRole('dialog');
}

async function openPanel(page: Page, title: string) {
  await openTask(page, title);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByText('タスクはまだありません')).toBeVisible();
});

test('カードをダブルクリックすると詳細が小窓で開き、URL に残ってリロードしても開いたまま', async ({
  page,
}) => {
  await addTask(page, '企画書を書く');
  // 1 回押すと見るだけの表示、ダブルクリックで編集
  await card(page, '企画書を書く').click();
  await expectTaskShown(page, '企画書を書く');
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await openPanel(page, '企画書を書く');
  await expect(page).toHaveURL(/[?&]task=/);
  // 鉛筆で編集に切り替えると、項目・メモ・サブタスクなどを 1 列にすべて並べる（開け閉めするパネルはない）
  await expect(
    panel(page)
      .getByRole('region', { name: 'タスクの設定' })
      .getByLabel('ステータス', { exact: true }),
  ).toBeVisible();
  await expect(panel(page).getByRole('textbox', { name: 'メモ', exact: true })).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'サブタスクを追加' })).toBeVisible();

  // リロードすると、見るだけの表示で開き直す
  await page.reload();
  await expectTaskShown(page, '企画書を書く');

  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(page).not.toHaveURL(/task=/);
});

test('詳細でタイトル・ステータス・期日を変えるとボードにも反映される', async ({ page }) => {
  await addTask(page, '旅行の準備');
  await openPanel(page, '旅行の準備');
  const p = panel(page);

  await p.getByRole('textbox', { name: 'タイトル', exact: true }).fill('旅行の荷造り');
  await p.getByLabel('ステータス', { exact: true }).selectOption({ label: '進行中' });
  await p.getByLabel('期日', { exact: true }).fill('2030-03-01');
  await p.getByLabel('期日の時刻').fill('09:00');

  // 保存するまでボードは変わらない
  await expect(column(page, '進行中').locator('[data-task-card]')).toHaveCount(0);
  await closeTask(page);

  const moved = column(page, '進行中').locator('[data-task-card]');
  await expect(moved).toContainText('旅行の荷造り');
  await expect(moved).toContainText('09:00');

  await openPanel(page, '旅行の荷造り');
  await expect(p.getByLabel('期日', { exact: true })).toHaveValue('2030-03-01');
  await expect(p.getByLabel('期日の時刻')).toHaveValue('09:00');
});

test('タグを作って付け外しでき、別のタスクでは候補として選べる', async ({ page }) => {
  await addTask(page, 'タスクA');
  await addTask(page, 'タスクB');

  await openPanel(page, 'タスクA');
  const tagInput = panel(page).getByRole('textbox', { name: 'タグを追加' });
  await tagInput.fill('仕事');
  await tagInput.press('Enter');
  await expect(panel(page).getByRole('button', { name: 'タグ「仕事」を外す' })).toBeVisible();
  await closeTask(page);

  await openPanel(page, 'タスクB');
  await panel(page).getByRole('textbox', { name: 'タグを追加' }).fill('仕');
  await panel(page).getByRole('button', { name: '仕事', exact: true }).click();
  const remove = panel(page).getByRole('button', { name: 'タグ「仕事」を外す' });
  await expect(remove).toBeVisible();
  await remove.click();
  await expect(remove).toBeHidden();

  // 入力しなくても、行の先頭の選択（はじめは「なし」）から選べる（2026-12-21）
  const select = panel(page).getByRole('combobox', { name: 'タグを選ぶ' });
  await expect(select.locator('option:checked')).toHaveText('なし');
  await select.selectOption({ label: '仕事' });
  await expect(remove).toBeVisible();
  await expect(select.locator('option:checked')).toHaveText('なし');
});

test('メモを Markdown で書くと、保存したあとの見るだけの表示で整えて出し、残る', async ({
  page,
}) => {
  await addTask(page, '会議の準備');
  await openPanel(page, '会議の準備');
  const p = panel(page);

  await p
    .getByRole('textbox', { name: 'メモ', exact: true })
    .fill('## 議題\n\n- [ ] 予算の確認\n- **日程**を決める\n\n<script>alert(1)</script>');
  // 編集の画面は追加の画面と同じ形（プレビューの切り替えはない。2026-12-21）
  await expect(p.getByRole('button', { name: 'プレビュー' })).toHaveCount(0);
  // 保存すると小窓ごと閉じる。1 回押して見るだけの表示で開くと、整えて出す
  await p.getByRole('button', { name: '保存', exact: true }).click();
  await expect(p).toBeHidden();
  await card(page, '会議の準備').click();
  await expect(p.getByRole('heading', { name: '議題' })).toBeVisible();
  await expect(p.getByRole('checkbox')).toBeVisible();
  await expect(p.locator('.markdown strong')).toHaveText('日程');
  // 生の HTML は要素として出力しない
  await expect(p.locator('.markdown script')).toHaveCount(0);
});

test('詳細から削除すると閉じて、「元に戻す」で戻せる', async ({ page }) => {
  await addTask(page, '不要なタスク');
  await openPanel(page, '不要なタスク');
  await panel(page).getByRole('button', { name: '削除', exact: true }).click();
  await expect(panel(page)).toBeHidden();

  await expect(page.getByText('タスクはまだありません')).toBeVisible();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(card(page, '不要なタスク')).toBeVisible();
});

test('存在しないタスクの URL ではその旨を表示する', async ({ page }) => {
  await page.goto('./#/?task=missing');
  await expect(panel(page).getByRole('heading', { name: 'タスクが見つかりません' })).toBeVisible();
});

test('帯の色は最初はプロジェクトの色で、タイトルの左の丸から選び直せ、スライダーで細かく決められる', async ({
  page,
}) => {
  await addTask(page, '色のタスク');
  await openPanel(page, '色のタスク');
  const trigger = panel(page).getByRole('button', { name: /^色：/ });
  await expect(trigger).toHaveAccessibleName('色：グレー');
  await trigger.click();
  const colors = page.getByRole('radiogroup', { name: '色' });
  // 色の丸だけの一覧：11 色とレインボー。「自動」の丸はなく、プロジェクトの色（なしは灰色）が選ばれた形で出る
  await expect(colors.getByRole('radio')).toHaveCount(11);
  await expect(colors.getByRole('radio', { checked: true })).toHaveCount(1);
  await expect(colors.getByRole('radio', { name: /自動/ })).toHaveCount(0);
  await expectAccessible(page, '色の一覧');
  await colors.getByTitle('ブルー').click();
  await expect(trigger).toHaveAccessibleName('色：ブルー');
  await closeTask(page);

  await page.reload();
  await openPanel(page, '色のタスク');
  await expect(panel(page).getByRole('button', { name: '色：ブルー' })).toBeVisible();

  // レインボーを押すと、色相・彩度・輝度のスライダーで細かく決められる
  await panel(page).getByRole('button', { name: '色：ブルー' }).click();
  await page.getByRole('button', { name: '色を細かく決める' }).click();
  await page.getByLabel('色相').fill('0');
  await page.getByLabel('彩度').fill('100');
  await page.getByLabel('輝度').fill('50');
  await expect(trigger).toHaveAccessibleName('色：カスタム（#ff0000）');
  await expectAccessible(page, '色のスライダー');
  await page.keyboard.press('Escape');
  await closeTask(page);
  await openPanel(page, '色のタスク');
  await expect(panel(page).getByRole('button', { name: '色：カスタム（#ff0000）' })).toBeVisible();
});

test('詳細は見るだけの表示で開き、入っている項目だけを出して、メモの URL は押せるリンクになる', async ({
  page,
}) => {
  await addTask(page, '申し込み');
  const p = await openTask(page, '申し込み');
  await p.getByLabel('ステータス', { exact: true }).selectOption({ label: '進行中' });
  await p
    .getByRole('textbox', { name: 'メモ', exact: true })
    .fill('受付は https://example.com/form から');
  await closeTask(page);

  await card(page, '申し込み').click();
  await expectTaskShown(page, '申し込み');
  const details = panel(page).getByRole('region', { name: 'タスクの内容' });
  await expect(details).toContainText('ステータス');
  await expect(details).toContainText('進行中');
  // 優先度はなくした（2026-12-21）
  await expect(details).not.toContainText('優先度');
  // 入れていない期日・タグは出さない。入力欄もない
  await expect(details).not.toContainText('期日');
  await expect(details).not.toContainText('タグ');
  await expect(panel(page).getByRole('textbox')).toHaveCount(0);
  const link = panel(page).getByRole('link', { name: 'https://example.com/form' });
  await expect(link).toHaveAttribute('href', 'https://example.com/form');
  await expect(link).toHaveAttribute('target', '_blank');
  await expectAccessible(page, 'タスクの詳細（見るだけ）');

  // 鉛筆で編集に切り替えられる
  await panel(page).getByRole('button', { name: 'タスクを編集' }).click();
  await expect(panel(page).getByRole('textbox', { name: 'タイトル', exact: true })).toBeFocused();
  // キャンセルは見るだけの表示に戻らず、小窓ごと閉じる（2026-12-21）
  await panel(page).getByRole('button', { name: 'キャンセル' }).click();
  await expect(panel(page)).toBeHidden();
});

test('編集は追加と同じ並び（タグ → サブタスク → 関連ノート → メモ）で、見る画面では作成・更新の日時を下の欄に出す', async ({
  page,
}) => {
  await addTask(page, '並びのタスク');
  const p = await openTask(page, '並びのタスク');
  const settings = p.getByRole('region', { name: 'タスクの設定' });
  await expect(p.getByRole('button', { name: 'サブタスクを追加' })).toBeVisible();
  // 項目は カレンダーリスト → ステータス の順（2026-12-21 の依頼）
  const listBox = await settings.getByLabel('カレンダーリスト', { exact: true }).boundingBox();
  const statusBox = await settings.getByLabel('ステータス', { exact: true }).boundingBox();
  expect(listBox?.y ?? 0).toBeLessThan(statusBox?.y ?? 0);
  const tagBox = await settings.getByRole('textbox', { name: 'タグを追加' }).boundingBox();
  const subtaskBox = await p.getByRole('button', { name: 'サブタスクを追加' }).boundingBox();
  const notesBox = await p.getByRole('heading', { name: '関連ノート' }).boundingBox();
  const memoBox = await p.getByRole('textbox', { name: 'メモ', exact: true }).boundingBox();
  expect(subtaskBox?.y ?? 0).toBeGreaterThan(tagBox?.y ?? 0);
  expect(notesBox?.y ?? 0).toBeGreaterThan(subtaskBox?.y ?? 0);
  expect(memoBox?.y ?? 0).toBeGreaterThan(notesBox?.y ?? 0);
  // 作成・更新の日時と +1 は、編集の画面には出さない
  await expect(p.getByText('作成', { exact: true })).toHaveCount(0);

  await p.getByRole('button', { name: 'キャンセル' }).click();
  await expect(p).toBeHidden();
  await card(page, '並びのタスク').click();
  await expectTaskShown(page, '並びのタスク');
  // 「削除」と同じ下の欄に、作成・更新の日時
  const remove = await p.getByRole('button', { name: '削除', exact: true }).boundingBox();
  const created = await p.getByText('作成', { exact: true }).boundingBox();
  expect(Math.abs((created?.y ?? 0) - (remove?.y ?? 0))).toBeLessThan(40);
  expect(created?.x ?? 0).toBeGreaterThan((remove?.x ?? 0) + (remove?.width ?? 0));
});

test('今ある色を、プロジェクトの色にまとめてそろえ、元にも戻せる', async ({ page }) => {
  await addTask(page, '色のタスク');
  await openPanel(page, '色のタスク');
  await panel(page).getByRole('button', { name: /^色：/ }).click();
  await page.getByRole('radiogroup', { name: '色' }).getByTitle('ピンク').click();
  await closeTask(page);

  await openSettings(page, '表示テーマ');
  const colors = page.getByRole('region', { name: '予定とタスクの色' });
  const follow = colors.getByRole('button', { name: '今ある色をそろえる' });
  await follow.click();
  await expect(colors.getByText('色をそろえました。')).toBeVisible();
  await expectAccessible(page, '色をそろえたあとの設定');
  // 戻すと、選んだ色があるので、またボタンが出る
  await colors.getByRole('button', { name: '元に戻す' }).click();
  await follow.click();
  await expect(colors.getByRole('button', { name: '元に戻す' })).toBeVisible();

  await page.goto('./#/');
  await openPanel(page, '色のタスク');
  await expect(panel(page).getByRole('button', { name: '色：グレー' })).toBeVisible();
});
