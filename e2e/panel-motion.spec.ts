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

/** 小窓が少し上がりながらフェードで出て、後ろの暗さも一緒に変わることを確かめ、着いた所まで進める */
async function expectFadeIn(page: Page) {
  const face = page.locator('.animate-dialog-in');
  await expect(face).toHaveCount(1);
  await expect(page.locator('.animate-scrim-in')).toHaveCount(1);
  const motion = await face.evaluate((element) => {
    const scrim = document.querySelector('.animate-scrim-in');
    if (scrim === null) throw new Error('後ろの暗さがありません');
    const animationOf = (target: Element, name: string) => {
      const animation = target
        .getAnimations()
        .find((item) => item instanceof CSSAnimation && item.animationName === name);
      if (!animation) throw new Error(`${name} が動いていません`);
      return animation;
    };
    const look = () => ({
      top: element.getBoundingClientRect().top,
      face: getComputedStyle(element).opacity,
      scrim: getComputedStyle(scrim).opacity,
    });
    const animations = [animationOf(element, 'dialog-in'), animationOf(scrim, 'scrim-in')];
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = 0;
    }
    const start = look();
    for (const animation of animations) animation.finish();
    return { start, end: look(), scrolled: window.scrollY };
  });
  expect(motion.start.face).toBe('0');
  expect(motion.start.scrim).toBe('0');
  expect(motion.end.face).toBe('1');
  expect(motion.end.scrim).toBe('1');
  expect(motion.start.top - motion.end.top).toBeCloseTo(16, 0);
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

  test('検索・タスク・Inbox・予定の小窓は、少し上がりながらフェードで出る', async ({ page }) => {
    await page.goto('./');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('すべてのタスク');
    await slowDown(page);

    // 検索
    await page
      .getByRole('navigation', { name: 'メインメニュー' })
      .getByRole('button', { name: '検索', exact: true })
      .click();
    await expectFadeIn(page);
    const palette = page.getByRole('dialog', { name: 'コマンドパレット' });
    await expect(palette.getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    // タスクの追加・見る・編集
    await heading.click();
    await page.keyboard.press('q');
    await expectFadeIn(page);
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
    await expectFadeIn(page);
    await expectTaskShown(page, '動きの確認');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await openTask(page, '動きの確認');
    await expectFadeIn(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Inbox の編集
    await page.goto('./#/inbox');
    await page.getByRole('textbox', { name: 'タイトル', exact: true }).fill('動きのメモ');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: '動きのメモ', exact: true }).dblclick();
    await expectFadeIn(page);
    await expect(dialog).toHaveAccessibleName('Inbox を編集');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // 予定の作成・見る・編集
    await page.goto('./#/calendar');
    await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
    await expectFadeIn(page);
    await dialog.getByRole('textbox', { name: 'タイトル' }).fill('動きの予定');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();
    const event = page
      .getByRole('main')
      .getByRole('button', { name: /^動きの予定/ })
      .first();
    await event.click();
    await expectFadeIn(page);
    await expect(dialog.getByRole('button', { name: '予定を編集' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await event.dblclick();
    await expectFadeIn(page);
    await expect(dialog).toHaveAccessibleName('予定を編集');
  });

  test('月の表示は、ホイールで月を移ったときだけ、移る向きにすべって出る', async ({ page }) => {
    // 短い動きなので、途中を捕まえる代わりに、動かしはじめの位置を控えておく
    await page.addInitScript(() => {
      const original = Reflect.get(Element.prototype, 'animate') as Element['animate'];
      Element.prototype.animate = function (this: Element, frames, options) {
        if (typeof options === 'object' && options.id === 'month-slide' && Array.isArray(frames)) {
          const { dataset } = document.documentElement;
          dataset.slides = `${dataset.slides ?? ''}[${String(frames[0]?.transform)}]`;
        }
        return original.call(this, frames, options);
      };
    });
    const slides = () => page.evaluate(() => document.documentElement.dataset.slides ?? '');
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
    await page.goto('./#/calendar');
    await page.getByRole('button', { name: /^表示：/ }).click();
    await page
      .getByRole('dialog', { name: 'カレンダーの表示' })
      .getByRole('button', { name: '月', exact: true })
      .click();
    const grid = page.getByRole('grid', { name: '月のカレンダー' });
    await expect(grid).toBeVisible();
    // ボタンで移ったときは動かさない
    await page.getByRole('main').getByRole('button', { name: '次の月' }).click();
    expect(await slides()).toBe('');

    await grid.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(slides).toBe('[translateY(24px)]');
    await page.waitForTimeout(600);
    await page.mouse.wheel(0, -200);
    await expect.poll(slides).toBe('[translateY(24px)][translateY(-24px)]');
    // 動き終わったら、元の位置に何も残さない
    await expect.poll(() => grid.evaluate((element) => element.getAnimations().length)).toBe(0);
    await expect(grid).toHaveCSS('transform', 'none');

    // 動きを減らす設定では、すぐ切り替える
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const label = page.getByRole('main').getByText(/^\d+年\d+月$/);
    const before = await label.textContent();
    await page.mouse.wheel(0, 200);
    await expect(label).not.toHaveText(before ?? '');
    expect(await slides()).toBe('[translateY(24px)][translateY(-24px)]');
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
