import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * 2 台で同じノートを直したときの控え。試験ではログインできないので、
 * 同期が控えを作ったあとの形を、端末のデータベースに直接入れて確かめる
 */

test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const problems = violations.map(
    (violation) =>
      `${violation.id} → ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`,
  );
  expect(problems, `${screen}でアクセシビリティの問題が見つかりました`).toEqual([]);
}

interface SeedNote {
  id: string;
  title: string;
  body: string;
  createdAt?: string;
  conflictOf?: string;
  deletedAt?: string;
}

const T = '2026-12-01T09:00:00.000Z';
const ORIGINAL: SeedNote = { id: 'original', title: '議事録', body: '<p>この端末の内容</p>' };
const COPY: SeedNote = {
  id: 'copy',
  title: '議事録（別の端末の控え）',
  body: '<p>別の端末の内容</p>',
  conflictOf: 'original',
};

/** ノートを端末のデータベースに直接入れて、そのうちの 1 件を開く */
async function openWith(page: Page, notes: SeedNote[], openId: string) {
  await page.goto('./#/notes');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのノート' })).toBeVisible();
  const records = notes.map((note) => ({
    folderId: null,
    taskIds: [],
    createdAt: T,
    updatedAt: T,
    parentId: null,
    ...note,
  }));
  await page.evaluate(
    (items) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('kinari');
        request.onerror = () => {
          reject(new Error('IndexedDB を開けませんでした'));
        };
        request.onsuccess = () => {
          const transaction = request.result.transaction('notes', 'readwrite');
          for (const item of items) transaction.objectStore('notes').put(item);
          transaction.onerror = () => {
            reject(new Error('ノートを入れられませんでした'));
          };
          transaction.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    records,
  );
  await page.goto(`./#/notes/${openId}`);
  // 直接入れた分は画面に伝わらないので、読み込み直す
  await page.reload();
  await expect(bodyOf(page)).toBeVisible();
}

const bodyOf = (page: Page) => page.getByRole('textbox', { name: '本文', exact: true });
const titleOf = (page: Page) => page.getByRole('textbox', { name: 'ノートのタイトル' });
const barOf = (page: Page) => page.getByRole('region', { name: '2 台で直したノートの控え' });

/** 本文の終わりに書き足す */
async function append(page: Page, text: string) {
  await bodyOf(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(text);
}

test('元のノートと控えを行き来でき、帯に問題がない', async ({ page }) => {
  await openWith(page, [ORIGINAL, COPY], 'original');
  await expect(barOf(page)).toContainText('別の端末で直した内容が、控えに残っています。');
  await expectAccessible(page, '控えのあるノート');

  await barOf(page).getByRole('button', { name: '控えを開く' }).click();
  await expect(titleOf(page)).toHaveValue('議事録（別の端末の控え）');
  await expect(bodyOf(page)).toHaveText('別の端末の内容');
  await expect(barOf(page)).toContainText(
    '「議事録」を 2 台で直したときの、もう一方の内容です。',
  );
  await expectAccessible(page, '控えのノート');

  await barOf(page).getByRole('button', { name: '元のノートを開く' }).click();
  await expect(bodyOf(page)).toHaveText('この端末の内容');
});

test('関係のないノートには帯を出さない', async ({ page }) => {
  await openWith(page, [ORIGINAL, { ...COPY, conflictOf: 'other' }], 'original');
  await expect(bodyOf(page)).toHaveText('この端末の内容');
  await expect(barOf(page)).toHaveCount(0);
});

test('控えの内容を使うと本文が入れ替わり、読み込み直しても残る', async ({ page }) => {
  await openWith(page, [ORIGINAL, COPY], 'copy');
  // 書き足した直後（まだ保存していない）に押しても、書いた分ごと入れ替わる
  await append(page, 'と追記');
  await barOf(page).getByRole('button', { name: 'この内容を使う' }).click();

  await expect(titleOf(page)).toHaveValue('議事録');
  await expect(bodyOf(page)).toHaveText('別の端末の内容と追記');
  await page.reload();
  await expect(bodyOf(page)).toHaveText('別の端末の内容と追記');

  // 前の内容は控えに残っている
  await barOf(page).getByRole('button', { name: '控えを開く' }).click();
  await expect(titleOf(page)).toHaveValue('議事録（別の端末の控え）');
  await expect(bodyOf(page)).toHaveText('この端末の内容');
});

test('入れ替えを元に戻すと、開いている本文も戻り、続けて書いても古い内容で上書きしない', async ({
  page,
}) => {
  await openWith(page, [ORIGINAL, COPY], 'copy');
  await barOf(page).getByRole('button', { name: 'この内容を使う' }).click();
  await expect(titleOf(page)).toHaveValue('議事録');
  await expect(bodyOf(page)).toHaveText('別の端末の内容');

  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(bodyOf(page)).toHaveText('この端末の内容');
  await append(page, 'の続き');
  await page.reload();
  await expect(bodyOf(page)).toHaveText('この端末の内容の続き');
  await barOf(page).getByRole('button', { name: '控えを開く' }).click();
  await expect(bodyOf(page)).toHaveText('別の端末の内容');
});

test('控えをゴミ箱へ移すと帯が消え、元に戻せる', async ({ page }) => {
  await openWith(page, [ORIGINAL, COPY], 'original');
  await barOf(page).getByRole('button', { name: '控えをゴミ箱へ' }).click();
  await expect(barOf(page)).toHaveCount(0);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(barOf(page)).toBeVisible();
});

test('控えが 2 件あれば、件数を出して新しい方を開く', async ({ page }) => {
  const newer: SeedNote = {
    ...COPY,
    id: 'newer',
    body: '<p>新しい控え</p>',
    createdAt: '2026-12-02T09:00:00.000Z',
  };
  await openWith(page, [ORIGINAL, COPY, newer], 'original');
  await expect(barOf(page)).toContainText('控えに 2 件残っています');
  await barOf(page).getByRole('button', { name: '新しい控えを開く' }).click();
  await expect(bodyOf(page)).toHaveText('新しい控え');
});

test('元のノートがゴミ箱にあれば、ふつうのノートとして残せる', async ({ page }) => {
  await openWith(page, [{ ...ORIGINAL, deletedAt: T }, COPY], 'copy');
  await expect(barOf(page).getByRole('button')).toHaveCount(1);
  await barOf(page).getByRole('button', { name: 'ふつうのノートとして残す' }).click();
  await expect(barOf(page)).toHaveCount(0);
  await expect(titleOf(page)).toHaveValue('議事録');
  await page.reload();
  await expect(titleOf(page)).toHaveValue('議事録');
  await expect(bodyOf(page)).toHaveText('別の端末の内容');
  await expect(barOf(page)).toHaveCount(0);
});

test('狭い画面でも横にはみ出さず、ボタンを押せる大きさで出す', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openWith(page, [ORIGINAL, COPY], 'copy');
  const buttons = await barOf(page).getByRole('button').all();
  expect(buttons).toHaveLength(2);
  for (const button of buttons) {
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(24);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(375);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await expectAccessible(page, '狭い画面の控えのノート');
});

test('開いている本文は、外で変わると新しくなる。書いている途中なら、届いた方を控えに残す', async ({
  page,
  context,
}) => {
  await openWith(page, [ORIGINAL], 'original');
  // 別の端末の代わりに、もう 1 つのタブで同じノートを直す
  const other = await context.newPage();
  await other.goto('./#/notes/original');
  await expect(bodyOf(other)).toHaveText('この端末の内容');

  await append(other, '・タブ 2');
  await expect(bodyOf(page)).toHaveText('この端末の内容・タブ 2');
  await expect(barOf(page)).toHaveCount(0);

  // 書き続けている（保存を待っている）間に、もう一方の変更が届く
  await bodyOf(page).click();
  await page.keyboard.press('Control+End');
  await append(other, 'の追記');
  await page.keyboard.type('、書き続けている間に届いた分も消えない', { delay: 100 });

  await expect(barOf(page)).toContainText('控えに残っています');
  await expect(bodyOf(page)).toHaveText(/書き続けている間に届いた分も消えない$/);
  await barOf(page).getByRole('button', { name: '控えを開く' }).click();
  await expect(bodyOf(page)).toHaveText('この端末の内容・タブ 2の追記');
});
