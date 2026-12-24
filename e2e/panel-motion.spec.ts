import { expect, test, type Page } from '@playwright/test';

/** 途中の様子を確かめられるよう、動きをゆっくりにする */
async function slowDown(page: Page) {
  await page.addStyleTag({
    content:
      '*, ::before, ::after { animation-duration: 20s !important; transition-duration: 20s !important; }',
  });
}

/** 動いている途中の、パネルの右端・ページの左端・パネルの左端と、動かしている項目 */
function measure(page: Page) {
  return page.evaluate(() => {
    const panel = document.querySelector('[data-side-panel]');
    const content = document.querySelector('[data-page]');
    if (!panel || !content) throw new Error('パネルかページがありません');
    const properties = [panel, content].map((element) =>
      element
        .getAnimations()
        .flatMap((animation) =>
          animation.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : [],
        )
        .flatMap((frame) => Object.keys(frame))
        .filter((key) => ['transform', 'opacity', 'width', 'left'].includes(key)),
    );
    const box = panel.getBoundingClientRect();
    return {
      panelLeft: box.left,
      panelRight: box.right,
      pageLeft: content.getBoundingClientRect().left,
      properties: properties.map((keys) => [...new Set(keys)]),
    };
  });
}

test.describe('パソコンの幅', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('左のパネルは先に描いてあり、ページとくっついたまま一緒に動く', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
    const panel = page.locator('[data-side-panel]');
    const icon = page
      .getByRole('navigation', { name: 'メインメニュー' })
      .getByRole('link', { name: 'タスク', exact: true });
    // 閉じている間も、中身は描いてある
    await expect(panel).toHaveCount(1);
    await expect(panel).toBeHidden();
    await expect(panel).toContainText('Tasks');

    await slowDown(page);
    for (const visible of [true, false]) {
      await icon.click();
      await expect(icon).toHaveAttribute('aria-expanded', String(visible));
      const moving = await measure(page);
      // フェードも幅の変化もなく、transform だけで動く
      expect(moving.properties).toEqual([['transform'], ['transform']]);
      expect(Math.abs(moving.panelRight - moving.pageLeft)).toBeLessThan(1.5);
      await expect(panel).toBeVisible();
    }
  });

  test('検索の窓は、左の外から transform だけで滑り込む', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
    const search = page
      .getByRole('navigation', { name: 'メインメニュー' })
      .getByRole('button', { name: '検索', exact: true });
    const palette = page.getByRole('dialog', { name: 'コマンドパレット' });

    // ふだんはすぐに中央へ着き、そのまま打てる
    await search.click();
    await expect(palette.getByRole('combobox')).toBeFocused();
    await expect
      .poll(async () => {
        const box = await palette.boundingBox();
        return box === null ? null : Math.round(box.x + box.width / 2);
      })
      .toBe(640);
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    await slowDown(page);
    await search.click();
    await expect(palette).toBeAttached();
    const start = await palette.evaluate((element) => {
      const [animation] = element.getAnimations();
      if (!(animation?.effect instanceof KeyframeEffect)) throw new Error('動いていません');
      animation.pause();
      animation.currentTime = 0;
      return {
        right: Math.round(element.getBoundingClientRect().right),
        opacity: getComputedStyle(element).opacity,
        properties: animation.effect
          .getKeyframes()
          .flatMap((frame) => Object.keys(frame))
          .filter((key) => ['transform', 'opacity', 'translate', 'left'].includes(key)),
      };
    });
    expect(start.right).toBe(0);
    expect(start.opacity).toBe('1');
    expect([...new Set(start.properties)]).toEqual(['transform']);
  });
});

test.describe('スマホの幅', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('メニューは先に描いてあり、ページを押し出しながら開く', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
    const panel = page.locator('[data-side-panel]');
    await expect(panel).toHaveCount(1);
    await expect(panel).toBeHidden();

    const toggle = page.getByRole('button', { name: 'メニューを開く' });
    await toggle.click();
    await expect(page.getByRole('button', { name: 'メニューを閉じる' })).toBeFocused();
    await expect
      .poll(async () => Math.abs((await measure(page)).panelLeft) < 0.5, { message: '開ききる' })
      .toBe(true);
    const opened = await measure(page);
    expect(Math.abs(opened.panelRight - opened.pageLeft)).toBeLessThan(1.5);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();

    await slowDown(page);
    await toggle.click();
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
    const moving = await measure(page);
    expect(moving.properties).toEqual([['transform'], ['transform']]);
    expect(Math.abs(moving.panelRight - moving.pageLeft)).toBeLessThan(1.5);
  });
});
