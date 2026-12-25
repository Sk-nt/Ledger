import { expect, test } from '@playwright/test';

test.describe('パソコンの画面幅', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('サイドバーが常に表示され、設定へ移動できる', async ({ page }) => {
    await page.goto('./#/');
    // パソコンの画面幅では、アイコンの列が左に常に出ていて、メニューのボタンはない。
    // 一覧（サイドパネル）ははじめ閉じていて、いまの種類のアイコンで開け閉めする
    const nav = page.getByRole('navigation', { name: 'メインメニュー' });
    const tasksIcon = nav.getByRole('link', { name: 'タスク', exact: true });
    await expect(page.getByRole('button', { name: 'メニューを開く' })).toBeHidden();
    await expect(nav.getByRole('link', { name: 'すべてのタスク' })).toHaveCount(0);
    await expect(tasksIcon).toHaveAttribute('aria-expanded', 'false');
    await tasksIcon.click();
    await expect(nav.getByRole('link', { name: 'すべてのタスク' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(tasksIcon).toHaveAttribute('aria-expanded', 'true');
    await tasksIcon.click();
    await expect(nav.getByRole('link', { name: 'すべてのタスク' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();

    // 左端のアイコンで、タスク・ノート・カレンダーを切り替える（一覧も切り替わる）
    await nav.getByRole('link', { name: 'ノート', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'ノート', exact: true })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(nav.getByRole('link', { name: /^すべてのノート/ })).toBeVisible();
    await nav.getByRole('link', { name: 'カレンダー', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'カレンダー' })).toBeAttached();
    await expect(nav.getByRole('heading', { level: 2, name: 'Calendar' })).toBeVisible();
    await nav.getByRole('link', { name: 'タスク', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();

    // 設定は左下の ≡ のメニューから
    await nav.getByRole('button', { name: 'その他のメニュー' }).click();
    await page
      .getByRole('dialog', { name: 'その他のメニュー' })
      .getByRole('link', { name: '設定' })
      .click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
    // 設定の画面では、サイドパネルに設定の区分を出し、はじめは「アカウント」を開く
    await expect(nav.getByRole('heading', { level: 2, name: 'Settings' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'アカウント', exact: true })).toHaveAttribute(
      'class',
      /ring-1/,
    );
    await nav.getByRole('link', { name: 'ステータス', exact: true }).click();
    await expect(page).toHaveURL(/#\/settings\/statuses$/);
    for (const name of ['未着手', '進行中', '完了', '保留']) {
      await expect(page.getByRole('textbox', { name: `「${name}」の名前` })).toHaveValue(name);
    }
  });

  test('広い画面でも、設定の画面には右のクイックカレンダーを出さない', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto('./#/');
    await expect(page.getByRole('button', { name: '前の週' })).toBeVisible();
    await page.goto('./#/settings');
    await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
    await expect(page.getByRole('button', { name: '前の週' })).toHaveCount(0);
  });

  test('リロードしても同じ画面が表示される', async ({ page }) => {
    await page.goto('./#/settings');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
  });

  test('存在しない URL では「ページが見つかりません」と表示される', async ({ page }) => {
    await page.goto('./#/no-such-page');
    await expect(page.getByText('ページが見つかりません')).toBeVisible();
    await page.getByRole('link', { name: 'すべてのタスクへ戻る' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
  });

  test('キーボードの最初の Tab で「メインコンテンツへ移動」が使える', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', { name: 'メインコンテンツへ移動' });
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });
});

test.describe('スマホの画面幅', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('メニューボタンでドロワーが開き、リンクを選ぶと閉じる', async ({ page }) => {
    await page.goto('./#/');
    await expect(page.getByRole('navigation', { name: 'メインメニュー' })).toBeHidden();

    await page.getByRole('button', { name: 'メニューを開く' }).click();
    const drawer = page.getByRole('dialog', { name: 'メニュー' });
    await expect(drawer).toBeVisible();

    // 左端のアイコンではドロワーは閉じず、一覧が切り替わる
    await drawer.getByRole('link', { name: 'ノート', exact: true }).click();
    await expect(drawer.getByRole('link', { name: /^すべてのノート/ })).toBeVisible();
    await drawer.getByRole('link', { name: /^すべてのノート/ }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();

    await page.getByRole('button', { name: 'メニューを開く' }).click();
    await drawer.getByRole('button', { name: 'その他のメニュー' }).click();
    await page
      .getByRole('dialog', { name: 'その他のメニュー' })
      .getByRole('link', { name: '設定' })
      .click();
    // 設定に入ったときは、区分を選ぶメニューが開いたままになる
    await expect(drawer.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
  });

  test('ドロワーは Esc キーで閉じられる', async ({ page }) => {
    await page.goto('./#/');
    await page.getByRole('button', { name: 'メニューを開く' }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeHidden();
  });

  test('横にはみ出さない', async ({ page }) => {
    await page.goto('./#/settings');
    await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
