import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { card, closeTask, openTask } from './taskBoard';
import { closeMenu, menu, openSettings } from './menu';

test.use({ viewport: { width: 1280, height: 800 } });

async function addTask(page: Page, title: string) {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const dialog = page.getByRole('dialog', { name: 'タスクを追加' });
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
}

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

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('プロジェクトを作り、そのページで追加したタスクはプロジェクトに入る', async ({ page }) => {
  await addTask(page, '関係ないタスク');
  await createProject(page, '引っ越し', '📦');

  await expect(page.getByText('このプロジェクトのタスクはまだありません')).toBeVisible();
  await addTask(page, '段ボールを買う');
  await expect(card(page, '段ボールを買う')).toBeVisible();
  await expect(card(page, '関係ないタスク')).toHaveCount(0);
  await expect(
    (await menu(page)).getByRole('link', { name: /^引っ越し\s*（未完了\s*1\s*件）$/ }),
  ).toBeVisible();

  // 詳細パネルでほかのタスクも割り当てる
  await (await menu(page)).getByRole('link', { name: 'すべてのタスク' }).click();
  const panel = await openTask(page, '関係ないタスク');
  await panel.getByLabel('プロジェクト', { exact: true }).selectOption({ label: '📦 引っ越し' });
  await closeTask(page);
  await expect((await menu(page)).getByRole('link', { name: /未完了\s*2\s*件/ })).toBeVisible();
});

test('アーカイブするとサイドバーから消え、設定から戻せる。削除してもタスクは残る', async ({
  page,
}) => {
  await createProject(page, '旅行', '🧳');
  await addTask(page, '宿を取る');

  await page.getByRole('button', { name: 'アーカイブ', exact: true }).click();
  await expect((await menu(page)).getByRole('link', { name: /旅行/ })).toHaveCount(0);
  await closeMenu(page);
  await expect(page.getByText('アーカイブしたプロジェクトです。', { exact: false })).toBeVisible();

  await openSettings(page, 'プロジェクト');
  const settings = page.getByRole('list', { name: 'プロジェクト' });
  await expect(settings).toContainText('アーカイブ');
  await settings.getByRole('button', { name: 'プロジェクト「旅行」をアーカイブから戻す' }).click();
  await expect((await menu(page)).getByRole('link', { name: /旅行/ })).toBeVisible();

  await (await menu(page)).getByRole('link', { name: /旅行/ }).click();
  await page.getByRole('button', { name: '削除', exact: true }).click();
  const confirm = page.getByRole('alertdialog', { name: 'プロジェクト「旅行」を削除' });
  await expect(confirm).toContainText('1 件のタスクは残り');
  await confirm.getByRole('button', { name: '削除する' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
  await expect(card(page, '宿を取る')).toBeVisible();
});

test('サイドバーのプロジェクトを右クリックして削除できる。タスクは残る', async ({ page }) => {
  await createProject(page, '片付け', '🧹');
  await addTask(page, '棚を拭く');

  await (await menu(page)).getByRole('link', { name: /^片付け/ }).click({ button: 'right' });
  await page
    .getByRole('menu', { name: 'プロジェクト「片付け」の操作' })
    .getByRole('menuitem', { name: '削除' })
    .click();
  const confirm = page.getByRole('alertdialog', { name: 'プロジェクト「片付け」を削除' });
  await expect(confirm).toContainText('1 件のタスクは残り');
  await confirm.getByRole('button', { name: '削除する' }).click();

  await expect((await menu(page)).getByRole('link', { name: /^片付け/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
  await expect(card(page, '棚を拭く')).toBeVisible();
});

test('プロジェクトのアイコンは Lucide の一覧からも選べ、色の丸・名前の欄はタスクと同じ形', async ({
  page,
}) => {
  await (await menu(page)).getByRole('button', { name: 'プロジェクトを追加' }).click();
  const dialog = page.getByRole('dialog', { name: 'プロジェクトを追加' });
  await expect(dialog.getByRole('button', { name: /^色：/ })).toBeVisible();
  await dialog.getByLabel('プロジェクトの名前').fill('新規事業');
  await dialog.getByRole('button', { name: /^アイコン：/ }).click();
  const picker = page.getByRole('dialog', { name: 'アイコンを選ぶ' });
  await expect(picker.getByRole('group', { name: 'アイコン' }).getByRole('button')).toHaveCount(50);
  await expectAccessible(page, 'プロジェクトのアイコンの一覧');
  await picker.getByRole('button', { name: 'ロケット' }).click();
  await expect(picker).toBeHidden();
  await expect(dialog.getByRole('button', { name: 'アイコン：ロケット' })).toBeVisible();
  await dialog.getByRole('button', { name: '追加する' }).click();
  await expect(dialog).toBeHidden();
  // Lucide のアイコンは見出しの文字には入れない
  await expect(page.getByRole('heading', { level: 1, name: '新規事業' })).toBeVisible();
});
