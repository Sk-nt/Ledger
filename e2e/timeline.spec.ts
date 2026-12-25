import { expect, test, type Page } from '@playwright/test';
import { menu } from './menu';
import { card, closeTask, editTask, expectTaskShown } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

function iso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 帯を動かす日数（今日がいつも左端なので、右へ動かす） */
const delta = 2;

/** 画面の日付の読み上げ名（例：12月12日(土)）。括弧は正規表現用にエスケープ */
function dayLabel(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${String(date.getMonth() + 1)}月${String(date.getDate())}日\\(${'日月火水木金土'.charAt(date.getDay())}\\)`;
}

const timeline = (page: Page) => page.getByRole('region', { name: 'すべてのタスクのタイムライン' });
const row = (page: Page, name: string) => timeline(page).getByRole('group', { name });

async function addTask(page: Page, title: string, due?: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await dialog.getByRole('textbox', { name: 'タイトル', exact: true }).fill(title);
  if (due !== undefined) await dialog.getByLabel('期日', { exact: true }).fill(due);
  await dialog.getByRole('button', { name: '追加する' }).click();
  await expect(dialog).toBeHidden();
}

async function createProject(page: Page, name: string, icon: string) {
  await (await menu(page)).getByRole('button', { name: 'プロジェクトを追加' }).click();
  const dialog = page.getByRole('dialog', { name: 'プロジェクトを追加' });
  await dialog.getByLabel('プロジェクトの名前').fill(name);
  // アイコンは名前の左のボタンから。絵文字は自由に入れられる（2026-12-21）
  await dialog.getByRole('button', { name: /^アイコン：/ }).click();
  const picker = page.getByRole('dialog', { name: 'アイコンを選ぶ' });
  await picker.getByLabel('絵文字（自由に入力）').fill(icon);
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: `${icon} ${name}` })).toBeVisible();
}

async function datesOf(page: Page, title: string) {
  await timeline(page)
    .getByRole('button', { name: new RegExp(`^${title}`) })
    .click();
  const panel = page.getByRole('dialog');
  await expectTaskShown(page, title);
  await editTask(page);
  const dates = {
    start: await panel.getByLabel('開始日', { exact: true }).inputValue(),
    due: await panel.getByLabel('期日', { exact: true }).inputValue(),
  };
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  return dates;
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await createProject(page, '引っ越し', '📦');
  await addTask(page, '見積もり', iso(0));
  await (await menu(page)).getByRole('link', { name: 'すべてのタスク' }).click();
  await addTask(page, '日付なしの用事');
  await page.getByRole('button', { name: 'タイムライン', exact: true }).click();
  await expect(timeline(page)).toBeVisible();
});

test('隣り合う日のタイトルが重ならず、同日の件数に合わせて行が広がる', async ({ page }) => {
  const crowdedDate = iso(delta);
  const nextDate = iso(delta + 1);
  const crowdedTitles = ['同日の用事1', '同日の用事2', '同日の用事3', '同日の用事4'];

  await page.getByRole('button', { name: '1か月', exact: true }).click();
  for (const title of crowdedTitles) await addTask(page, title, crowdedDate);
  await addTask(page, '隣の日の用事', nextDate);

  const projectless = row(page, 'プロジェクトなし');
  for (const title of ['同日の用事1', '隣の日の用事']) {
    const bar = projectless.getByRole('button', { name: new RegExp(`^${title}`) });
    await expect(bar.locator('span').first()).toBeVisible();
    await expect(bar).toHaveAttribute('title', title);
  }

  const bounds = await projectless.boundingBox();
  expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(crowdedTitles.length * 28);
});

test('タブはボード・カレンダー・タイムラインの順で、プロジェクトごとの行に帯が出る', async ({
  page,
}) => {
  await expect(page.getByRole('group', { name: '表示形式' }).getByRole('button')).toHaveText([
    'ボード',
    'カレンダー',
    'タイムライン',
  ]);
  await expect(row(page, '引っ越し').getByRole('button', { name: /^見積もり/ })).toBeVisible();
  await expect(
    row(page, 'プロジェクトなし').getByRole('button', { name: /^見積もり/ }),
  ).toHaveCount(0);

  // 期間の切り替え（1 日・2 週・1 か月）
  await expect(
    page.getByRole('group', { name: 'タイムラインの期間' }).getByRole('button'),
  ).toHaveText(['日', '2週', '1か月']);
  for (const name of ['2週', '1か月']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(row(page, '引っ越し').getByRole('button', { name: /^見積もり/ })).toBeVisible();
  }
});

test('2 週・1 か月は横にスクロールして、前後の日付へ続けて移れる', async ({ page }) => {
  const region = timeline(page);
  const heading = page.getByRole('group', { name: 'タイムラインの操作' }).getByRole('heading');
  // 開いたとき、いちばん左は今日
  const now = new Date();
  const todayTitle = `${String(now.getFullYear())}年${String(now.getMonth() + 1)}月${String(now.getDate())}日`;
  await expect(heading).toHaveText(new RegExp(`^${todayTitle}〜`));
  const first = await heading.textContent();
  // 右へスクロールすると、見出しの月が変わる（端に来たら先の日付を足していく）
  for (let i = 0; i < 4; i += 1) {
    await region.evaluate((element) => {
      element.scrollLeft += element.clientWidth;
    });
  }
  await expect(heading).not.toHaveText(first ?? '');
  // 「今日」で戻る
  await page.getByRole('button', { name: '今日', exact: true }).click();
  await expect(heading).toHaveText(first ?? '');
  await expect(row(page, '引っ越し').getByRole('button', { name: /^見積もり/ })).toBeInViewport();
  // 「前の月」「次の月」でも動く
  await page.getByRole('button', { name: '次の月' }).click();
  await expect(heading).not.toHaveText(first ?? '');
  const next = await heading.textContent();
  await page.getByRole('button', { name: '前の月' }).click();
  await expect(heading).not.toHaveText(next ?? '');
  // 2 週に切り替えても、今日が先頭
  await page.getByRole('button', { name: '2週', exact: true }).click();
  await expect(heading).toHaveText(new RegExp(`^${todayTitle}〜`));
});

test('1 日は時間ごとに縦に並び、時刻のないタスクは「終日」に出る', async ({ page }) => {
  await page.getByRole('button', { name: '日', exact: true }).click();
  const region = timeline(page);
  await expect(region.getByText('終日')).toBeVisible();
  await expect(region.getByText('12:00')).toBeAttached();
  await region.getByRole('button', { name: '見積もり' }).click();
  await expectTaskShown(page, '見積もり');
});

test('日表示では短い時刻付きタスクにもタスク名が表示される', async ({ page }) => {
  await page.getByRole('button', { name: '日', exact: true }).click();
  const region = timeline(page);
  await region.getByRole('button', { name: '見積もり' }).click();

  const panel = await editTask(page);
  await panel.getByLabel('開始日', { exact: true }).fill(iso(0));
  await panel.getByLabel('開始日の時刻').fill('09:00');
  await panel.getByLabel('期日の時刻').fill('09:30');
  await closeTask(page);

  const task = region.getByRole('list', { name: '時刻のあるタスク' }).getByRole('button', {
    name: /見積もり/,
  });
  await task.scrollIntoViewIfNeeded();
  const title = task.locator('span').first();
  await expect(title).toBeVisible();
  const bounds = await title.boundingBox();
  expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(16);
  // 時刻は見せなくても、名前（読み上げ）には入る
  await expect(task).toHaveAccessibleName(/^見積もり\s*、\s*09:00〜09:30$/);
  // 短い帯では、時刻は読み上げ用の見えない文字（sr-only。Playwright は見えていると判定する）
  await expect(task.getByText('09:00〜09:30')).toHaveClass(/\bsr-only\b/);
});

test('プロジェクトのページの 1 か月も、すべてのタスクと同じ横に流れるタイムラインになる', async ({
  page,
}) => {
  await (await menu(page)).getByRole('link', { name: /引っ越し/ }).click();
  await page.getByRole('button', { name: 'タイムライン', exact: true }).click();
  await page.getByRole('button', { name: '1か月', exact: true }).click();
  // 前は月間カレンダーの形だった（2026-12-21 の依頼で変更）
  const timeline = page.getByRole('region', { name: '引っ越しのタイムライン' });
  await expect(timeline).toBeVisible();
  await expect(timeline.getByRole('button', { name: /^見積もり/ })).toBeVisible();
  await expect(page.getByRole('region', { name: '引っ越しのカレンダー' })).toHaveCount(0);
});

test('日付のないタスクは行に件数が出て、押すと一覧から開ける', async ({ page }) => {
  await row(page, 'プロジェクトなし')
    .getByRole('button', { name: /日付なし\s*1\s*件/ })
    .click();
  await page.getByRole('button', { name: '日付なしの用事' }).click();
  await expectTaskShown(page, '日付なしの用事');
});

test('Alt＋矢印キーで帯を動かすと、日付とプロジェクトが変わる', async ({ page }) => {
  const bar = row(page, '引っ越し').getByRole('button', { name: /^見積もり/ });
  await bar.focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(bar).toHaveAccessibleName(new RegExp(dayLabel(1)));
  // 「プロジェクトなし」は先頭の行（2026-12-21）なので、上へ動かす
  await page.keyboard.press('Alt+ArrowUp');

  const moved = row(page, 'プロジェクトなし').getByRole('button', { name: /^見積もり/ });
  await expect(moved).toBeVisible();
  await expect(moved).toBeFocused();
  const dates = await datesOf(page, '見積もり');
  expect(dates.due).toBe(iso(1));
});

test('端のつまみを矢印キーで動かすと、期間が伸びる', async ({ page }) => {
  const bar = row(page, '引っ越し').getByRole('button', { name: /^見積もり/ });
  const handle = page.getByRole('button', {
    name: '「見積もり」の期日を変える',
  });
  await handle.focus();
  const key = 'ArrowRight';
  await page.keyboard.press(key);
  await expect(bar).toHaveAccessibleName(new RegExp(`${dayLabel(1)}まで`));
  await page.keyboard.press(key);
  await expect(bar).toHaveAccessibleName(new RegExp(`${dayLabel(2)}まで`));

  const dates = await datesOf(page, '見積もり');
  expect(dates).toEqual({ start: iso(0), due: iso(delta) });
});

test('マウスで帯を動かす間、離したあとの位置と日付をゴーストで見せる', async ({ page }) => {
  await page.getByRole('button', { name: '2週', exact: true }).click();
  const bar = row(page, '引っ越し').getByRole('button', { name: /^見積もり/ });
  const ghost = page.locator('[data-timeline-ghost]');
  const dates = page.locator('[data-timeline-dates]');
  const centerOf = async (target: typeof bar) => {
    const box = await target.boundingBox();
    if (box === null) throw new Error('帯の位置がわかりません');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
  };
  await expect(bar).toBeInViewport();
  // 1 日だけの帯の幅（左右に 2px ずつの余白）から、1 日の列の幅を出す
  const one = await centerOf(bar);
  // 今日が左端なので、いつも右へ動かせる
  const dayWidth = one.width + 4;

  // 期日のつまみを 2 日先へ：帯が 3 日分に伸びて見える
  const handle = await centerOf(page.getByRole('button', { name: '「見積もり」の期日を変える' }));
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(handle.x + 10, handle.y, { steps: 3 });
  await page.mouse.move(one.x + dayWidth * 2, handle.y, { steps: 10 });
  await expect(ghost).toBeVisible();
  await expect(dates).toHaveText(new RegExp(`${dayLabel(0)}から${dayLabel(2)}まで`));
  expect((await ghost.boundingBox())?.width ?? 0).toBeGreaterThan(dayWidth * 2.5);
  await page.mouse.up();
  await expect(ghost).toHaveCount(0);
  await expect(bar).toHaveAccessibleName(new RegExp(`${dayLabel(0)}から${dayLabel(2)}まで`));

  // 帯そのものを 1 日先へ。Esc でやめると何も変わらない
  await page.mouse.move(one.x, one.y);
  await page.mouse.down();
  await page.mouse.move(one.x + 10, one.y, { steps: 3 });
  await page.mouse.move(one.x + dayWidth, one.y, { steps: 10 });
  await expect(dates).toHaveText(new RegExp(`${dayLabel(1)}から${dayLabel(3)}まで`));
  await page.keyboard.press('Escape');
  await expect(ghost).toHaveCount(0);
  // 帯の上で離すとクリックになって詳細が開くので、外へ出してから離す
  await page.mouse.move(one.x, 5);
  await page.mouse.up();
  await expect(bar).toHaveAccessibleName(new RegExp(`${dayLabel(0)}から${dayLabel(2)}まで`));
});

test('短い帯の名前は右に出て、次の帯に重ならない。長い帯の名前は横にずらしても見える', async ({
  page,
}) => {
  const title = '備品の発注と受け取りの確認をまとめてする';
  await addTask(page, title, iso(1));
  await addTask(page, '次の日の用事', iso(2));
  await page.getByRole('button', { name: '1か月', exact: true }).click();
  const none = row(page, 'プロジェクトなし');
  const bar = none.getByRole('button', { name: new RegExp(`^${title}`) });
  const name = bar.getByText(title);
  const boxOf = async (target: typeof name) => {
    const box = await target.boundingBox();
    if (box === null) throw new Error('位置がわかりません');
    return box;
  };
  // 省略されずに、帯の右に出る
  expect((await boxOf(name)).x).toBeGreaterThan((await boxOf(bar)).x + (await boxOf(bar)).width);
  expect(await name.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  const next = none.getByRole('button', { name: /^次の日の用事/ });
  expect((await boxOf(next)).y).toBeGreaterThan((await boxOf(name)).y + 20);

  // 期間を伸ばした帯は、左端が隠れるまでずらしても、名前が見えている所に付いてくる
  await bar.click();
  const panel = page.getByRole('dialog');
  await expectTaskShown(page, title);
  await editTask(page);
  await panel.getByLabel('開始日', { exact: true }).fill(iso(0));
  await panel.getByLabel('期日', { exact: true }).fill(iso(20));
  await panel.getByRole('button', { name: '保存', exact: true }).click();
  await expect(panel).toBeHidden();
  await expect(bar).toHaveAccessibleName(new RegExp(`${dayLabel(20)}まで`));
  const start = await boxOf(name);
  await bar.hover();
  // 帯の終わりが近づくと、名前も帯の中で止まる。そこまでは行かない分だけずらす
  await page.mouse.wheel(150, 0);
  await expect.poll(async () => (await boxOf(bar)).x).toBeLessThan(start.x - 100);
  expect((await boxOf(name)).x).toBeGreaterThan(start.x - 20);
});

test('期日を過ぎた短いタスクの名前は、帯が左に隠れても頭から読める', async ({ page }) => {
  const title = '経費精算の差し戻しを連絡する';
  await addTask(page, title, iso(-2));
  await addTask(page, '今日の用事', iso(0));
  await page.getByRole('button', { name: '1か月', exact: true }).click();
  const none = row(page, 'プロジェクトなし');
  const bar = none.getByRole('button', { name: new RegExp(`^${title}`) });
  const name = bar.getByText(title, { exact: true });
  const leftOf = async (target: typeof name) => (await target.boundingBox())?.x ?? Number.NaN;
  // 左のプロジェクトの列（160px）に隠れず、省略もされない
  const edge = (await leftOf(timeline(page))) + 160;
  await expect.poll(() => leftOf(bar)).toBeLessThan(edge);
  await expect.poll(() => leftOf(name)).toBeGreaterThanOrEqual(edge);
  expect(await name.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  // 今日の帯は、名前に重ならない段に置く
  const today = none.getByRole('button', { name: /^今日の用事/ });
  const nameBox = await name.boundingBox();
  const todayBox = await today.boundingBox();
  expect(todayBox?.y).toBeGreaterThan((nameBox?.y ?? Number.NaN) + 20);

  // 左へ戻すと、名前は帯のすぐ右にある
  await name.hover();
  await page.mouse.wheel(-150, 0);
  await expect.poll(() => leftOf(bar)).toBeGreaterThan(edge);
  const gap = async () => {
    const box = await bar.boundingBox();
    return (await leftOf(name)) - (box === null ? Number.NaN : box.x + box.width);
  };
  await expect.poll(gap).toBeGreaterThan(0);
  await expect.poll(gap).toBeLessThan(12);
});

test('ボードのカードに、プロジェクトの名前が出る（そのプロジェクトのページでは出さない）', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'ボード', exact: true }).click();
  await expect(card(page, '見積もり')).toContainText('📦 引っ越し');
  await (await menu(page)).getByRole('link', { name: /引っ越し/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '📦 引っ越し' })).toBeVisible();
  await page.getByRole('button', { name: 'ボード', exact: true }).click();
  await expect(card(page, '見積もり')).toBeVisible();
  await expect(card(page, '見積もり')).not.toContainText('引っ越し');
});
