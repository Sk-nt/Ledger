import { expect, test, type Page } from '@playwright/test';
import { card, expectTaskShown, openTask } from './taskBoard';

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

/** 小窓が画面の下の外から、フェードなしで滑り込むことを確かめ、着いた所まで進める */
async function expectSlideIn(page: Page) {
  const face = page.locator('.animate-dialog-in');
  await expect(face).toHaveCount(1);
  const motion = await face.evaluate((element) => {
    const animation = element
      .getAnimations()
      .find((item) => item instanceof CSSAnimation && item.animationName === 'dialog-in');
    if (!(animation?.effect instanceof KeyframeEffect)) throw new Error('動いていません');
    animation.pause();
    animation.currentTime = 0;
    const startTop = element.getBoundingClientRect().top;
    const properties = animation.effect
      .getKeyframes()
      .flatMap((frame) => Object.keys(frame))
      .filter((key) => ['transform', 'opacity', 'translate', 'top'].includes(key));
    const opacity = getComputedStyle(element).opacity;
    animation.finish();
    const end = element.getBoundingClientRect();
    return {
      startTop,
      opacity,
      properties: [...new Set(properties)],
      endTop: end.top,
      endBottom: end.bottom,
      height: window.innerHeight,
      scrolled: window.scrollY,
    };
  });
  expect(motion.startTop).toBeGreaterThanOrEqual(motion.height);
  expect(motion.properties).toEqual(['transform']);
  expect(motion.opacity).toBe('1');
  expect(motion.endTop).toBeGreaterThanOrEqual(0);
  expect(motion.endBottom).toBeLessThanOrEqual(motion.height);
  expect(motion.scrolled).toBe(0);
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

  test('検索・タスク・予定の小窓は、下の外から transform だけで滑り込む', async ({ page }) => {
    await page.goto('./');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('すべてのタスク');
    await slowDown(page);

    // 検索
    await page
      .getByRole('navigation', { name: 'メインメニュー' })
      .getByRole('button', { name: '検索', exact: true })
      .click();
    await expectSlideIn(page);
    const palette = page.getByRole('dialog', { name: 'コマンドパレット' });
    await expect(palette.getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    // タスクの追加・見る・編集
    await heading.click();
    await page.keyboard.press('q');
    await expectSlideIn(page);
    await page.keyboard.type('動きの確認');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeHidden();
    const toast = page.getByRole('region', { name: '通知' }).getByRole('listitem').first();
    await expect(toast).toBeVisible();
    await card(page, '動きの確認').click();
    // 窓が動いている途中でも、中に置いた通知は画面の右下のまま動かない
    await expect(page.locator('.animate-dialog-in')).toHaveCount(1);
    const toastBox = await toast.boundingBox();
    expect((toastBox?.x ?? 0) + (toastBox?.width ?? 0)).toBeGreaterThan(1200);
    expect((toastBox?.y ?? 0) + (toastBox?.height ?? 0)).toBeGreaterThan(740);
    await expectSlideIn(page);
    await expectTaskShown(page, '動きの確認');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await openTask(page, '動きの確認');
    await expectSlideIn(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // 予定の作成・見る・編集
    await page.goto('./#/calendar');
    await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
    await expectSlideIn(page);
    await dialog.getByRole('textbox', { name: 'タイトル' }).fill('動きの予定');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();
    const event = page
      .getByRole('main')
      .getByRole('button', { name: /^動きの予定/ })
      .first();
    await event.click();
    await expectSlideIn(page);
    await expect(dialog.getByRole('button', { name: '予定を編集' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await event.dblclick();
    await expectSlideIn(page);
    await expect(dialog).toHaveAccessibleName('予定を編集');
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
