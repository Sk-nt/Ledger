import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openSettings } from './menu';
import { countShakes, expectShakes } from './shakes';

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

function iso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const dialog = (page: Page) => page.getByRole('dialog', { name: /予定を(作成|編集)/ });
/** 既にある予定は、見るだけの表示で開く（小窓の名前は予定の名前） */
const viewDialog = (page: Page, title: string) => page.getByRole('dialog', { name: title });
/** 見るだけの表示の右上の鉛筆で、編集に切り替える */
async function editEvent(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: '予定を編集' }).click();
  await expect(dialog(page)).toHaveAccessibleName('予定を編集');
}

async function openCalendar(page: Page) {
  await page.goto('./#/');
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'カレンダー', exact: true })
    .click();
  await expect(page.getByRole('button', { name: '予定を作成' }).first()).toBeVisible();
}

/** カレンダーの表示を切り替える（日・週・月・スケジュールは 1 つのボタンにまとめてある） */
async function setView(page: Page, label: '日' | '週' | '月' | 'スケジュール') {
  await page.getByRole('button', { name: /^表示：/ }).click();
  await page
    .getByRole('dialog', { name: 'カレンダーの表示' })
    .getByRole('button', { name: label, exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: new RegExp(`^表示：\\s*${label}$`) }),
  ).toBeVisible();
}

test('予定を作って週・月で見て、変えて、消して元に戻せる', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('定例');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  // 新しい予定ははじめ終日（2026-12-21）。時刻を入れるときは外す
  await expect(dialog(page).getByRole('checkbox', { name: '終日' })).toBeChecked();
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  // 終了時刻は、はじめは開始時刻の 30 分後（2026-12-24）
  await dialog(page).getByLabel('開始時刻').fill('14:00');
  await expect(dialog(page).getByLabel('終了時刻')).toHaveValue('14:30');
  await dialog(page).getByLabel('開始時刻').fill('10:00');
  await expect(dialog(page).getByLabel('終了時刻')).toHaveValue('10:30');
  await dialog(page).getByLabel('終了時刻').fill('11:30');
  // 長さを決めたあとは、開始時刻を変えても同じ長さのまま動く（2026-12-25）
  await dialog(page).getByLabel('開始時刻').fill('09:45');
  await expect(dialog(page).getByLabel('終了時刻')).toHaveValue('11:15');
  await dialog(page).getByLabel('開始時刻').fill('10:00');
  await expect(dialog(page).getByLabel('終了時刻')).toHaveValue('11:30');
  await dialog(page).getByLabel('繰り返し').selectOption({ index: 3 });
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();
  // 保存の通知は出さない（カレンダーに出ることで分かる）
  await expect(page.getByText('予定「定例」を追加しました')).toHaveCount(0);

  // 週の表示：時刻の欄に置かれる
  const block = page.getByRole('button', { name: '定例、10:00〜11:30' });
  await expect(block).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'カレンダー' })).toBeAttached();
  await expectAccessible(page, 'カレンダーの週');

  // 毎週の繰り返しなので、次の月の表示では何回も出る
  await setView(page, '月');
  await page.getByRole('button', { name: '次の月' }).click();
  await expect(page.getByRole('button', { name: /定例\s*、/ }).nth(3)).toBeVisible();

  // 押すと見るだけの小窓。右上の鉛筆で編集に切り替え、時刻を変えて保存すると小窓を閉じる
  await page.getByRole('button', { name: '今日' }).click();
  await setView(page, '週');
  await block.click();
  await expect(viewDialog(page, '定例')).toContainText('10:00〜11:30');
  await expect(viewDialog(page, '定例').getByRole('textbox')).toHaveCount(0);
  await editEvent(page);
  await dialog(page).getByLabel('終了時刻').fill('12:00');
  // 保存すると小窓ごと閉じる（2026-12-21 の依頼で、見るだけの表示に戻るのをやめた）
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: '定例、10:00〜12:00' })).toBeVisible();

  // ダブルクリックすると、はじめから編集の形で開く（2026-12-21）
  await page.getByRole('button', { name: '定例、10:00〜12:00' }).dblclick();
  await expect(dialog(page).getByRole('textbox', { name: 'タイトル' })).toHaveValue('定例');
  // 編集の形に切り替わる途中で Esc を押すと受け取られないことがあるので、閉じるまで押し直す
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden({ timeout: 1000 });
  }).toPass();

  // 終わりが始まりより前なら保存できない
  await page.getByRole('button', { name: '定例、10:00〜12:00' }).click();
  await editEvent(page);
  await dialog(page).getByLabel('終了時刻').fill('09:00');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('終了時刻');

  // 消して、元に戻す
  await dialog(page).getByRole('button', { name: '削除' }).click();
  await expect(page.getByRole('button', { name: /定例\s*、/ })).toHaveCount(0);
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(page.getByRole('button', { name: '定例、10:00〜12:00' })).toBeVisible();

  // リロードしても残る
  await page.reload();
  await expect(page.getByRole('button', { name: '定例、10:00〜12:00' })).toBeVisible();
});

test('空いた時間をドラッグすると、その時間の予定を作れる', async ({ page }) => {
  await openCalendar(page);
  await setView(page, '日');
  const column = page.getByRole('group', { name: `${iso(0)} の時刻の予定` });
  const box = await column.boundingBox();
  if (box === null) throw new Error('時刻の欄が見つかりません');
  // 1 時間 48px。9:00〜10:30 をドラッグする
  const top = box.y;
  await page.mouse.move(box.x + box.width / 2, top + 9 * 48 + 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, top + 10.5 * 48, { steps: 6 });
  await page.mouse.up();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByLabel('開始時刻')).toHaveValue('09:00');
  await expect(dialog(page).getByLabel('終了時刻')).toHaveValue('10:30');
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('集中');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('button', { name: '集中、09:00〜10:30' })).toBeVisible();
});

test('日付のある未完了のタスクもカレンダーに出る', async ({ page }) => {
  await page.goto('./#/');
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('q');
  const add = page.getByRole('dialog', { name: 'タスクを追加' });
  await add.getByRole('textbox', { name: 'タイトル', exact: true }).fill('請求書を送る');
  await add.getByLabel('期日', { exact: true }).fill(iso(0));
  await add.getByRole('button', { name: '追加する' }).click();
  await expect(add).toBeHidden();

  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'カレンダー', exact: true })
    .click();
  const chip = page.getByRole('button', { name: 'タスク「請求書を送る」' });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page).toHaveURL(/task=/);
});

test('日付のルール：5 のつく日を選べ、式の誤りはその場で分かる', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('集金');
  // 前と同じ時刻のある予定にする（新しい予定ははじめ終日。2026-12-21）
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('繰り返し', { exact: true }).selectOption('rule:monthDays');
  await dialog(page).getByRole('button', { name: '5 のつく日' }).click();
  await expect(dialog(page).getByRole('button', { name: '15', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog(page).getByText(/^次の回：/)).toBeVisible();
  await expectAccessible(page, '日付のルール');

  // 式：誤りはその場で伝え、直すと次の回が出る
  await dialog(page).getByLabel('繰り返し', { exact: true }).selectOption('rule:formula');
  const formula = dialog(page).getByRole('combobox', { name: '式', exact: true });
  await formula.fill('=DAY(D)=');
  await expect(dialog(page).getByText('無効な式です', { exact: true })).toBeVisible();
  // 読めても計算できない式も同じ
  await formula.fill('=MOD(DAY(D),0)=5');
  await expect(dialog(page).getByText('無効な式です', { exact: true })).toBeVisible();
  await formula.fill('=MOD(DAY(D),10)=5');
  await expect(dialog(page).getByText('無効な式です')).toHaveCount(0);
  await expect(dialog(page).getByText(/^次の回：/)).toBeVisible();
  // 右上の ? を押すと式の書き方が出て、もう一度押すと閉じる。Esc でも閉じ、予定の小窓は残る（2026-12-22）
  const help = page.getByRole('dialog', { name: '式の書き方' });
  const helpButton = dialog(page).getByRole('button', { name: '式の書き方' });
  await helpButton.click();
  await expect(help).toBeVisible();
  await expect(help).toContainText('TRUE になった日に予定を入れます');
  await helpButton.click();
  await expect(help).toBeHidden();
  await helpButton.click();
  await expect(help).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  // 次の月の 15 日に出る
  await setView(page, '月');
  await page.getByRole('button', { name: '次の月' }).click();
  const next = new Date();
  next.setDate(1);
  next.setMonth(next.getMonth() + 1);
  await expect(
    page
      .getByRole('gridcell', { name: new RegExp(`^${String(next.getMonth() + 1)}月15日`) })
      .getByRole('button', { name: /集金\s*、/ }),
  ).toBeVisible();
});

test('式は、関数の候補と記号のボタンで組み立てられる', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByLabel('繰り返し', { exact: true }).selectOption('rule:formula');
  const formula = dialog(page).getByRole('combobox', { name: '式', exact: true });
  const symbols = dialog(page).getByRole('toolbar', { name: '式の記号' });
  const candidates = page.getByRole('listbox', { name: '関数の候補' });

  // まだ欄にさわっていなくても、記号のボタンで末尾に入る
  await symbols.getByRole('button', { name: '= 等しい' }).click();
  await symbols.getByRole('button', { name: 'D 調べている日' }).click();
  await expect(formula).toHaveValue('=D');
  await expect(formula).toBeFocused();
  await expect(candidates).toBeHidden();

  // 途中まで書くと候補が出て、↓↑ で選び、Tab で決めると「(」まで入る
  await formula.fill('');
  await formula.pressSequentially('=da');
  await expect(candidates.getByRole('option')).toHaveCount(3);
  await expectAccessible(page, '関数の候補');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(candidates.getByRole('option', { selected: true })).toContainText('DAYS(');
  await page.keyboard.press('ArrowUp');
  await expect(candidates.getByRole('option', { selected: true })).toContainText('DAY(日付)');
  await page.keyboard.press('Tab');
  await expect(formula).toHaveValue('=DAY(');
  await expect(formula).toBeFocused();
  await expect(candidates).toBeHidden();

  // 続けて打てて、ボタンの記号もカーソルの位置に入る
  await symbols.getByRole('button', { name: 'D 調べている日' }).click();
  await symbols.getByRole('button', { name: ') かっこを閉じる' }).click();
  await symbols.getByRole('button', { name: '> より大きい' }).click();
  await symbols.getByRole('button', { name: '= 等しい' }).click();
  await page.keyboard.type('5');
  await expect(formula).toHaveValue('=DAY(D)>=5');
  await expect(dialog(page).getByText(/^次の回：/)).toBeVisible();
  await page.keyboard.press('Home');
  await symbols.getByRole('button', { name: '( かっこを開く' }).click();
  await expect(formula).toHaveValue('(=DAY(D)>=5');

  // Esc は候補だけを閉じ、小窓は残る。閉じたあとの Tab は次へ進む
  await formula.fill('');
  await formula.pressSequentially('=W');
  await expect(candidates).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(candidates).toBeHidden();
  await expect(dialog(page)).toBeVisible();
  await expect(formula).toHaveValue('=W');
  await page.keyboard.press('Tab');
  await expect(formula).not.toBeFocused();

  // 候補は押しても選べる
  await formula.fill('');
  await formula.pressSequentially('=D=wor');
  await candidates.getByRole('option', { name: /^WORKDAY/ }).click();
  await expect(formula).toHaveValue('=D=WORKDAY(');

  // かっこの中では、いま書いている引数を太字にする
  const bold = page.locator('strong').filter({ hasText: /^(日付|日数|月数)$/ });
  await expect(bold).toHaveText('日付');
  await formula.pressSequentially('D,1');
  await expect(bold).toHaveText('日数');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(bold).toHaveText('日付');
  await page.keyboard.press('End');
  await page.keyboard.type(')');
  await expect(bold).toHaveCount(0);

  // 関数の前に関数を足しても、後ろの関数は消えない
  await page.keyboard.press('Home');
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.type('eom');
  await page.keyboard.press('Tab');
  await expect(formula).toHaveValue('=D=EOMONTH(WORKDAY(D,1)');
  await expect(bold).toHaveText('日付');
  // Esc は引数の表示だけを閉じる
  await page.keyboard.press('Escape');
  await expect(bold).toHaveCount(0);
  await expect(dialog(page)).toBeVisible();
});

test('無効な式は、確定したときだけシェイクして知らせ、保存しない', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('集金');
  await dialog(page).getByLabel('繰り返し', { exact: true }).selectOption('rule:formula');
  const formula = dialog(page).getByRole('combobox', { name: '式', exact: true });
  await countShakes(page);

  // 入力の途中と、欄から離れただけでは、文字で知らせるだけ
  await formula.pressSequentially('=DAY(D)=');
  await expect(dialog(page).getByText('無効な式です', { exact: true })).toBeVisible();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).focus();
  await expectShakes(page, 0);

  // Enter でも保存ボタンでもシェイクし、小窓は開いたまま式の欄に戻る
  await formula.press('Enter');
  await expectShakes(page, 1);
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expectShakes(page, 2);
  await expect(formula).toBeFocused();
  await expect(dialog(page)).toBeVisible();

  // 読めても計算できない式（0 で割る）も同じ
  await formula.fill('=MOD(DAY(D),0)=5');
  await formula.press('Enter');
  await expectShakes(page, 3);
  await expect(dialog(page)).toBeVisible();

  // 直せばシェイクせずに保存できる
  await formula.fill('=MOD(DAY(D),10)=5');
  await formula.press('Enter');
  await expect(dialog(page)).toBeHidden();
  await expectShakes(page, 3);
});

test('会社の休みを設定すると、カレンダーに名前が出る', async ({ page }) => {
  await page.goto('./#/settings/workdays');
  const section = page.getByRole('region', { name: '営業日・休み' });
  await section.getByLabel('休みの日').fill(iso(0));
  await section.getByRole('textbox', { name: '休みの名前' }).fill('創立記念日');
  await section.getByRole('button', { name: '休みを追加' }).click();
  await expect(section.getByText('創立記念日')).toBeVisible();

  await openCalendar(page);
  await expect(page.getByRole('main').getByText('創立記念日').first()).toBeVisible();
});

test('登録した会社の休みは年まで出て、日付と名前を直せる', async ({ page }) => {
  await page.goto('./#/settings/workdays');
  const section = page.getByRole('region', { name: '営業日・休み' });
  const add = async (date: string, name: string) => {
    await section.getByLabel('休みの日').fill(date);
    await section.getByRole('textbox', { name: '休みの名前' }).fill(name);
    await section.getByRole('button', { name: '休みを追加' }).click();
    await expect(section.getByText(name)).toBeVisible();
  };
  await add('2027-08-12', '夏休み');
  await add('2027-12-30', '年末の休み');
  await expect(section.getByText('2027年8月12日(木)')).toBeVisible();

  await section.getByRole('button', { name: '2027年8月12日(木)の休みを編集' }).click();
  const form = section.getByRole('form', { name: '2027年8月12日(木)の休みの編集' });
  await expect(form.getByLabel('名前')).toHaveValue('夏休み');
  await expectAccessible(page, '休みの編集');
  // ほかの休みと同じ日にはできない（上書きして消さないように）
  await form.getByLabel('日付').fill('2027-12-30');
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(form.getByRole('button', { name: '保存' })).toBeDisabled();

  await form.getByLabel('日付').fill('2028-08-14');
  await form.getByLabel('名前').fill('お盆休み');
  await form.getByRole('button', { name: '保存' }).click();
  await expect(section.getByText('2028年8月14日(月)')).toBeVisible();
  await expect(section.getByText('お盆休み')).toBeVisible();
  await expect(section.getByText('夏休み')).toHaveCount(0);
  await expect(section.getByText('年末の休み')).toBeVisible();

  // Esc で取り消すと、元のまま
  await section.getByRole('button', { name: '2028年8月14日(月)の休みを編集' }).click();
  await section.getByRole('form').getByLabel('名前').fill('まちがい');
  await page.keyboard.press('Escape');
  await expect(section.getByText('お盆休み')).toBeVisible();
});

test('月の表示で、祝日（休み）の名前は何日かにまたがる帯に隠れない', async ({ page }) => {
  await page.goto('./#/settings/workdays');
  const section = page.getByRole('region', { name: '営業日・休み' });
  await section.getByLabel('休みの日').fill(iso(1));
  await section.getByRole('textbox', { name: '休みの名前' }).fill('会社の休み');
  await section.getByRole('button', { name: '休みを追加' }).click();
  await expect(section.getByText('会社の休み')).toBeVisible();

  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('研修');
  // 前と同じ時刻のある予定にする（新しい予定ははじめ終日。2026-12-21）
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByLabel('終了日').fill(iso(2));
  // 開始日を変えても、何日間の予定かは変わらない（2026-12-25）
  await dialog(page).getByLabel('開始日').fill(iso(1));
  await expect(dialog(page).getByLabel('終了日')).toHaveValue(iso(3));
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await expect(dialog(page).getByLabel('終了日')).toHaveValue(iso(2));
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  await setView(page, '月');
  const name = page.getByRole('grid', { name: '月のカレンダー' }).getByText('会社の休み');
  await expect(name).toBeVisible();
  // 名前の真ん中にあるのが名前そのもの（帯が上に重なっていない）
  const covered = await name.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return top !== element && !element.contains(top);
  });
  expect(covered).toBe(false);
  // すぐ下の帯とのあいだを空ける（2026-12-22）
  const bottom = await name.evaluate((element) => element.getBoundingClientRect().bottom);
  const tops = await page
    .getByRole('grid', { name: '月のカレンダー' })
    .getByRole('button', { name: /研修/ })
    .evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().top));
  const below = tops.filter((top) => top >= bottom - 1).map((top) => top - bottom);
  expect(Math.min(...below)).toBeGreaterThanOrEqual(5);
});

test('1 日だけの予定は、ほかの日の帯の下ではなく、空いた上の段から並ぶ', async ({ page }) => {
  // 同じ週の中で、1 日目に 1 日だけの予定、2〜3 日目に何日かにまたがる予定を置く（週は日曜始まり）
  const start = -new Date().getDay();
  await openCalendar(page);
  const create = async (title: string, from: number, to: number) => {
    await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
    await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill(title);
    // 前と同じ時刻のある予定にする（新しい予定ははじめ終日。2026-12-21）
    await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
    await dialog(page).getByLabel('開始日').fill(iso(from));
    await dialog(page).getByLabel('終了日').fill(iso(to));
    await dialog(page).getByRole('button', { name: '保存' }).click();
    await expect(dialog(page)).toBeHidden();
  };
  await create('テスト', start, start);
  await create('出張', start + 1, start + 2);

  await setView(page, '月');
  const grid = page.getByRole('grid', { name: '月のカレンダー' });
  const single = grid.getByRole('button', { name: /テスト\s*、/ });
  const bar = grid.getByRole('button', { name: /出張\s*、/ }).first();
  await expect(single).toBeVisible();
  // 同じ段（同じ高さ）に並ぶ。前は 1 日だけの予定が帯の段の下へずれていた
  await expect
    .poll(async () => {
      const a = (await single.boundingBox())?.y ?? 0;
      const b = (await bar.boundingBox())?.y ?? 100;
      return Math.abs(a - b) <= 1;
    })
    .toBe(true);
});

test('リスト：仕事のリストを作って予定を入れ、チェックを外すとカレンダーから隠れる', async ({
  page,
}) => {
  // ほかの種類からカレンダーへ移ると、サイドパネル（一覧）も開く
  await openCalendar(page);
  await expect(
    page
      .getByRole('navigation', { name: 'メインメニュー' })
      .getByRole('link', { name: 'カレンダー', exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  const panel = page.getByRole('region', { name: 'カレンダーリスト' });
  await expect(panel.getByRole('checkbox', { name: 'メイン' })).toBeChecked();

  await panel.getByRole('button', { name: 'カレンダーリストを作成' }).click();
  const listDialog = page.getByRole('dialog', { name: 'カレンダーリストを作成' });
  await listDialog.getByRole('textbox', { name: 'カレンダーリスト名' }).fill('仕事');
  // 色の丸は、見えないラジオボタンの上に見える丸を重ねた作り。人と同じく見える丸（ラベル）を押す
  await listDialog.getByTitle('グリーン').click();
  await expect(listDialog.getByRole('radio', { name: 'グリーン' })).toBeChecked();
  await expectAccessible(page, 'リストの作成');
  await listDialog.getByRole('button', { name: '作成' }).click();
  await expect(listDialog).toBeHidden();
  await expect(panel.getByRole('checkbox', { name: '仕事' })).toBeChecked();

  // 予定は、はじめメインのリストに入る。仕事に変える
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await expect(dialog(page).getByLabel('カレンダーリスト', { exact: true })).toHaveValue('main');
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('打ち合わせ');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  // 新しい予定ははじめ終日（2026-12-21）。時刻を入れるときは外す
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始時刻').fill('14:00');
  await dialog(page).getByLabel('終了時刻').fill('15:00');
  await dialog(page)
    .getByLabel('カレンダーリスト', { exact: true })
    .selectOption({ label: '仕事' });
  // 色はタイトルの左の丸。作る時点で自動の色が決まっていて、その色の名前で読み上げる（2026-12-21）
  await expect(dialog(page).getByRole('button', { name: /^色：.+/ })).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: /自動/ })).toHaveCount(0);
  await expectAccessible(page, '予定の小窓（リスト）');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  const block = page.getByRole('button', { name: '打ち合わせ、14:00〜15:00' });
  await expect(block).toBeVisible();
  await expectAccessible(page, 'カレンダーのリスト');

  // 仕事を隠すと出なくなり、戻すとまた出る
  await panel.getByRole('checkbox', { name: '仕事' }).uncheck();
  await expect(block).toHaveCount(0);
  await panel.getByRole('checkbox', { name: '仕事' }).check();
  await expect(block).toBeVisible();

  // 右クリックのメニューからも隠せる・消せる（消すと予定はメインへ移って残る）
  await panel.getByText('仕事', { exact: true }).click({ button: 'right' });
  const listMenu = page.getByRole('menu', { name: 'カレンダーリスト「仕事」の操作' });
  await expect(listMenu.getByRole('menuitem', { name: '名前・色を変更' })).toBeVisible();
  await listMenu.getByRole('menuitem', { name: 'カレンダーで隠す' }).click();
  await expect(block).toHaveCount(0);
  await expect(panel.getByRole('checkbox', { name: '仕事' })).not.toBeChecked();
  await panel.getByText('仕事', { exact: true }).click({ button: 'right' });
  await listMenu.getByRole('menuitem', { name: '削除' }).click();
  await page
    .getByRole('alertdialog', { name: 'カレンダーリスト「仕事」を削除' })
    .getByRole('button', { name: '削除' })
    .click();
  await expect(panel.getByRole('checkbox', { name: '仕事' })).toHaveCount(0);
  await expect(block).toBeVisible();

  // メインは消せない
  await panel.getByText('メイン', { exact: true }).click({ button: 'right' });
  await expect(
    page
      .getByRole('menu', { name: 'カレンダーリスト「メイン」の操作' })
      .getByRole('menuitem', { name: '削除' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('何日かにまたがる予定は、月の表示で 1 本の帯になる', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('出張');
  // 前と同じ時刻のある予定にする（新しい予定ははじめ終日。2026-12-21）
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByLabel('終了日').fill(iso(2));
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  await setView(page, '月');
  const bars = page
    .getByRole('grid', { name: '月のカレンダー' })
    .getByRole('button', { name: /出張\s*、/ });
  await expect(bars.first()).toBeVisible();
  // 3 日にまたがっても、日ごとの 3 つではなく、週ごとの帯（週をまたぐときだけ 2 本）
  expect(await bars.count()).toBeLessThan(3);
  await expectAccessible(page, '月の表示の帯');
});

test('スケジュールは日付ごとのリストで、はじめは今日の欄をいちばん上に出す', async ({ page }) => {
  await openCalendar(page);
  for (const [title, day] of [
    ['先月の予定', -40],
    ['今日の予定', 0],
    ['来月の予定', 40],
  ] as const) {
    await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
    await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill(title);
    // 前と同じ時刻のある予定にする（新しい予定ははじめ終日。2026-12-21）
    await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
    await dialog(page).getByLabel('開始日').fill(iso(day));
    await dialog(page).getByRole('button', { name: '保存' }).click();
    await expect(dialog(page)).toBeHidden();
  }

  // サイドバーの「すべての予定」は、日・週・月・スケジュールを切り替えるカレンダーの画面
  await page.getByRole('link', { name: 'すべての予定' }).click();
  await setView(page, 'スケジュール');
  const list = page.getByRole('region', { name: '予定の一覧' });
  await expect(list.getByRole('button', { name: /今日の予定/ })).toBeInViewport();
  const todayHeading = list.getByRole('heading', { name: /今日$/ });
  await expect(todayHeading).toBeVisible();
  // 今日の欄がリストのいちばん上にある（前の予定は上へスクロールすると見える）
  await expect
    .poll(async () => {
      const top = (await list.boundingBox())?.y ?? 0;
      const heading = (await todayHeading.boundingBox())?.y ?? -100;
      return Math.abs(heading - top) <= 3;
    })
    .toBe(true);
  await expect(list.getByRole('button', { name: /先月の予定/ })).not.toBeInViewport();
  // 前後の予定もスクロールすれば見られる
  await expect(list.getByRole('button', { name: /先月の予定/ })).toBeAttached();
  await expect(list.getByRole('button', { name: /来月の予定/ })).toBeAttached();
  await expectAccessible(page, 'スケジュール');

  // 押すと予定の小窓が開く
  await list.getByRole('button', { name: /今日の予定/ }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: '予定を編集' })).toBeVisible();
});

test('カレンダーの予定は、右クリックで複製・色の変更・削除ができる', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('面談');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  // 新しい予定ははじめ終日（2026-12-21）。時刻を入れるときは外す
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始時刻').fill('13:00');
  await dialog(page).getByLabel('終了時刻').fill('14:00');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  const block = page.getByRole('button', { name: '面談、13:00〜14:00' });
  await block.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '予定「面談」の操作' });
  await expect(menu).toBeVisible();

  // 色を変える（サブメニュー）
  await menu.getByRole('menuitem', { name: '色' }).click();
  // サブメニューの名前は、開いた項目の名前（「色」）になる
  await page.getByRole('menuitem', { name: 'グレー' }).click();
  await expect(menu).toBeHidden();

  // 複製する
  await block.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '複製' }).click();
  await expect(page.getByText('予定「面談」を複製しました')).toBeVisible();
  await expect(page.getByRole('button', { name: '面談（コピー）、13:00〜14:00' })).toBeVisible();

  // 削除して、元に戻す
  await block.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  await expect(block).toHaveCount(0);
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(block).toBeVisible();

  // Ctrl＋Z でも戻せる（2026-12-25）
  await block.click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  await expect(block).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(block).toBeVisible();
  await expect(page.getByText('予定「面談」を削除しました')).toHaveCount(0);
  // メニューを閉じたあとの画面に問題がない（開いている間は、メニューの外を読み上げから隠す）
  await expectAccessible(page, '予定の右クリックのあと');
});

test('消した予定はゴミ箱に入り、元に戻すか完全に削除できる', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('面談');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();
  const event = page.getByRole('main').getByRole('button', { name: /^面談/ });
  await event.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  await expect(event).toHaveCount(0);

  await openSettings(page, 'ゴミ箱');
  const trash = page.getByRole('list', { name: 'ゴミ箱の予定' });
  await expect(trash).toContainText('面談');
  await expect(trash).toContainText('あと 30 日で完全に削除');
  await expectAccessible(page, '予定の入ったゴミ箱');
  await page.getByRole('button', { name: '「面談」を元に戻す' }).click();
  await expect(page.getByText('ゴミ箱は空です')).toBeVisible();

  await openCalendar(page);
  await expect(event.first()).toBeVisible();
  await event.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  await openSettings(page, 'ゴミ箱');
  await page.getByRole('button', { name: 'ゴミ箱を空にする' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'ゴミ箱を空にする' });
  await expect(confirm).toContainText('ゴミ箱の予定 1 件をすべて完全に削除します');
  await confirm.getByRole('button', { name: '空にする' }).click();
  await expect(page.getByText('ゴミ箱は空です')).toBeVisible();
});

test('月の表示で日の空いた所を押すと、その日の一覧が出て、選ぶと編集の小窓へ移る', async ({
  page,
}) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('歯医者');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  // 新しい予定ははじめ終日（2026-12-21）。時刻を入れるときは外す
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始時刻').fill('15:00');
  await dialog(page).getByLabel('終了時刻').fill('16:00');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  await setView(page, '月');
  const today = new Date();
  const cell = page.getByRole('grid', { name: '月のカレンダー' }).getByRole('gridcell', {
    name: new RegExp(`^${String(today.getMonth() + 1)}月${String(today.getDate())}日`),
  });
  const box = await cell.boundingBox();
  // 予定のない、マスの左下の空いた所を押す
  await cell.click({ position: { x: 4, y: (box?.height ?? 90) - 4 } });
  const list = page.getByRole('dialog', {
    name: new RegExp(`^${String(today.getMonth() + 1)}月${String(today.getDate())}日（.）$`),
  });
  await expect(list).toBeVisible();
  await expectAccessible(page, 'その日の一覧');
  await list.getByRole('button', { name: /歯医者/ }).click();
  await expect(list).toBeHidden();
  await expect(viewDialog(page, '歯医者')).toContainText('15:00〜16:00');
});

test('カレンダーは前回の表示（日・週・月・スケジュール）で開く', async ({ page }) => {
  await openCalendar(page);
  await setView(page, '月');
  const rail = page.getByRole('navigation', { name: 'メインメニュー' });
  const trigger = (label: string) =>
    page.getByRole('button', { name: new RegExp(`^表示：\\s*${label}$`) });

  // タスクへ移ってから、アイコンでカレンダーへ戻る
  await rail.getByRole('link', { name: 'タスク', exact: true }).click();
  await expect(page).toHaveURL(/#\/$/);
  await rail.getByRole('link', { name: 'カレンダー', exact: true }).click();
  await expect(trigger('月')).toBeVisible();

  // リロードしても月のまま。スケジュールも覚える
  await page.reload();
  await expect(trigger('月')).toBeVisible();
  await setView(page, 'スケジュール');
  await page.reload();
  await expect(trigger('スケジュール')).toBeVisible();

  // 前の「すべての予定」のアドレスは、カレンダーの画面へ移る
  await page.goto('./#/calendar/events');
  await expect(page).toHaveURL(/#\/calendar$/);
});

/** 今日と同じ月のうちの、今日から数日離れた日（月をまたがないように前後を選ぶ） */
function otherDayOffset(): number {
  return new Date().getDate() < 20 ? 3 : -3;
}

function monthCell(page: Page, offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return page.getByRole('grid', { name: '月のカレンダー' }).getByRole('gridcell', {
    name: new RegExp(`^${String(date.getMonth() + 1)}月${String(date.getDate())}日`),
  });
}

/** マスの左下の空いた所 */
async function emptySpot(cell: ReturnType<typeof monthCell>) {
  const box = await cell.boundingBox();
  return { x: 4, y: (box?.height ?? 90) - 4 };
}

test('予定の作成の窓で日付を何日か選ぶと、日ごとに同じ予定ができる', async ({ page }) => {
  const other = otherDayOffset();
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('朝会');
  // 前と同じ時刻のある予定にする（新しい予定ははじめ終日。2026-12-21）
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByLabel('終了日').fill(iso(0));
  // カレンダーは「日付を追加」を押すと出る。日を押してまとめて選ぶ（もう一度押すと外れる）
  const picker = dialog(page).getByRole('group', { name: 'ほかの日を選ぶカレンダー' });
  await expect(picker).toHaveCount(0);
  await dialog(page).getByRole('button', { name: '日付を追加' }).click();
  await expect(dialog(page).getByRole('button', { name: 'カレンダーを閉じる' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const dayButton = (offset: number) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return picker.getByRole('button', {
      name: new RegExp(`^${String(date.getMonth() + 1)}月\\s*${String(date.getDate())}\\s*日`),
    });
  };
  await expect(dayButton(0)).toBeDisabled();
  await dayButton(other).click();
  await dayButton(other * 2).click();
  await dayButton(other * 3).click();
  await dayButton(other * 3).click();
  await expect(dayButton(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(dayButton(other * 3)).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog(page).getByText(/^ほかに 2 日：/)).toBeVisible();
  await expectAccessible(page, 'ほかの日にも作成');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  await setView(page, '月');
  const chip = (offset: number) =>
    monthCell(page, offset).getByRole('button', { name: /朝会\s*、/ });
  for (const offset of [0, other, other * 2]) {
    await expect(chip(offset)).toBeVisible();
  }

  // 一緒に作った予定は、消すときに「この予定だけ」か「すべて」かを選べる
  const confirm = page.getByRole('alertdialog', { name: '予定「朝会」を削除' });
  await chip(other * 2).click({ button: 'right' });
  await page.getByRole('menuitem', { name: '削除' }).click();
  await expect(confirm.getByText(/一緒に作った 3 件/)).toBeVisible();
  await expectAccessible(page, '一緒に作った予定の削除');
  await confirm.getByRole('button', { name: 'この予定だけ削除' }).click();
  await expect(confirm).toBeHidden();
  await expect(chip(other * 2)).toHaveCount(0);
  await expect(chip(0)).toBeVisible();
  await expect(chip(other)).toBeVisible();

  // 予定の小窓の「削除」からでも選べる。「すべて」で残りの 2 件を消す
  await chip(0).click();
  await viewDialog(page, '朝会').getByRole('button', { name: '削除' }).click();
  await confirm.getByRole('button', { name: '2 件すべて削除' }).click();
  await expect(confirm).toBeHidden();
  await expect(viewDialog(page, '朝会')).toBeHidden();
  await expect(chip(0)).toHaveCount(0);
  await expect(chip(other)).toHaveCount(0);
});

test('月の表示で予定をドラッグすると移動し、右クリックのコピーで別の日に貼り付けられる', async ({
  page,
}) => {
  const other = otherDayOffset();
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('面談');
  // 前と同じ時刻のある予定にする（新しい予定ははじめ終日。2026-12-21）
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByLabel('終了日').fill(iso(0));
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();
  await setView(page, '月');

  // ドラッグで移動
  const chip = (offset: number) =>
    monthCell(page, offset).getByRole('button', { name: /面談\s*、/ });
  await chip(0).dragTo(monthCell(page, other), {
    targetPosition: await emptySpot(monthCell(page, other)),
  });
  await expect(chip(other)).toBeVisible();
  await expect(chip(0)).toHaveCount(0);

  // 右クリックの「コピー」から、今日のマスの右クリックで貼り付け
  await chip(other).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'コピー', exact: true }).click();
  await monthCell(page, 0).click({
    button: 'right',
    position: await emptySpot(monthCell(page, 0)),
  });
  const menu = page.getByRole('menu', { name: 'カレンダーの日の操作' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: '「面談」を貼り付け' }).click();
  await expect(chip(0)).toBeVisible();
  await expect(chip(other)).toBeVisible();
  // メニューが開いている間は、ほかの所（通知など）を読み上げから外す作りなので、閉じてから確かめる
  await expect(menu).toBeHidden();
  await expectAccessible(page, '貼り付けたあとのカレンダー');
});

test('週の表示で予定を Ctrl を押しながらドラッグすると、別の時刻へ複写する', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('勉強会');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByLabel('終了日').fill(iso(0));
  // 新しい予定ははじめ終日（2026-12-21）。時刻を入れるときは外す
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始時刻').fill('10:00');
  await dialog(page).getByLabel('終了時刻').fill('11:00');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();
  await setView(page, '日');

  const block = page.getByRole('button', { name: /^勉強会、/ });
  await expect(block).toHaveCount(1);
  const box = await block.boundingBox();
  if (!box) throw new Error('予定が見つかりません');
  await page.keyboard.down('Control');
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 130, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Control');

  await expect(block).toHaveCount(2);
  await expect(page.getByRole('button', { name: '勉強会、10:00〜11:00' })).toBeVisible();
});

test('日の表示で予定をドラッグして動かしても、「元に戻す」で戻せる', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('面談');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始時刻').fill('10:00');
  await dialog(page).getByLabel('終了時刻').fill('11:00');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();
  await setView(page, '日');

  const box = await page.getByRole('button', { name: '面談、10:00〜11:00' }).boundingBox();
  if (!box) throw new Error('予定が見つかりません');
  // 1 時間 48px。2 時間あとへ動かす
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 106, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: '面談、12:00〜13:00' })).toBeVisible();
  await page
    .getByRole('listitem')
    .filter({ hasText: '予定「面談」を移動しました' })
    .getByRole('button', { name: '元に戻す' })
    .click();
  await expect(page.getByRole('button', { name: '面談、10:00〜11:00' })).toBeVisible();
});

test('月の表示で何もない日を押すと、一覧の窓の ＋ で予定を作れ、右上の × で閉じられる', async ({
  page,
}) => {
  await openCalendar(page);
  await setView(page, '月');
  const cell = monthCell(page, 0);
  await cell.click({ position: await emptySpot(cell) });
  const today = new Date();
  const list = page.getByRole('dialog', {
    name: new RegExp(`^${String(today.getMonth() + 1)}月${String(today.getDate())}日（.）$`),
  });
  await expect(list.getByText('予定もタスクもありません')).toBeVisible();
  await expectAccessible(page, '何もない日の一覧');

  // × で閉じる
  await list.getByRole('button', { name: '閉じる' }).click();
  await expect(list).toBeHidden();

  // ＋ でその日の予定を作る
  await cell.click({ position: await emptySpot(cell) });
  await list.getByRole('button', { name: 'この日に予定を作成' }).click();
  await expect(list).toBeHidden();
  await expect(dialog(page)).toHaveAccessibleName('予定を作成');
  await expect(dialog(page).getByLabel('開始日')).toHaveValue(iso(0));
});

test('予定は見るだけの表示で開き、入っている項目だけを出して、URL は押せるリンクになる', async ({
  page,
}) => {
  await openCalendar(page);
  await setView(page, '週');
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('説明会');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  // 新しい予定ははじめ終日（2026-12-21）。時刻を入れるときは外す
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始時刻').fill('13:00');
  await dialog(page).getByLabel('終了時刻').fill('14:00');
  await dialog(page).getByLabel('メモ').fill('資料は https://example.com/slides を見る');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  await page.getByRole('button', { name: '説明会、13:00〜14:00' }).click();
  const view = viewDialog(page, '説明会');
  await expect(view).toContainText('13:00〜14:00');
  // 入れていない「場所」「繰り返し」は出さない
  await expect(view.getByText('場所', { exact: true })).toHaveCount(0);
  await expect(view.getByText('繰り返し', { exact: true })).toHaveCount(0);
  const link = view.getByRole('link', { name: 'https://example.com/slides' });
  await expect(link).toHaveAttribute('href', 'https://example.com/slides');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expectAccessible(page, '予定の詳細');

  // 鉛筆で編集に切り替え、キャンセルすると小窓ごと閉じる（2026-12-21 の依頼）
  await editEvent(page);
  await expect(dialog(page).getByRole('textbox', { name: 'タイトル' })).toHaveValue('説明会');
  await dialog(page).getByRole('button', { name: 'キャンセル' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('見出しは「年月」‹ 今日 › の順で、月の表示ではカレンダーのボタンから年と月を選んで移れる', async ({
  page,
}) => {
  await openCalendar(page);
  await setView(page, '月');
  const header = page.getByRole('main').getByRole('button', { name: '前の月' }).locator('..');
  await expect(header.getByRole('button')).toHaveText(['', '今日', '', '']);
  await expect(header.getByRole('button').nth(3)).toHaveAccessibleName('年と月を選んで移動');

  await page.getByRole('button', { name: '年と月を選んで移動' }).click();
  const jump = page.getByRole('dialog', { name: '年と月を選ぶ' });
  await expect(jump).toBeVisible();
  await expectAccessible(page, '年と月を選ぶ小窓');
  const nextYear = new Date().getFullYear() + 1;
  // 年は押すと縦の一覧が出て、そこから選ぶ
  await jump.getByRole('button', { name: /年を選ぶ/ }).click();
  await expect(jump.getByRole('list', { name: '年', exact: true })).toBeVisible();
  await expectAccessible(page, '年の一覧');
  await jump.getByRole('button', { name: `${String(nextYear)}年`, exact: true }).click();
  await expect(jump.getByRole('button', { name: /年を選ぶ/ })).toHaveText(`${String(nextYear)}年`);
  await jump.getByRole('button', { name: '3月', exact: true }).click();
  await expect(jump).toBeHidden();
  await expect(page.getByText(`${String(nextYear)}年3月`, { exact: true })).toBeVisible();

  // 月の表の上でホイールを回すと、前後の月へ移る
  await page.getByRole('grid', { name: '月のカレンダー' }).hover();
  await page.mouse.wheel(0, 200);
  await expect(page.getByText(`${String(nextYear)}年4月`, { exact: true })).toBeVisible();
  await page.waitForTimeout(600);
  await page.mouse.wheel(0, -200);
  await expect(page.getByText(`${String(nextYear)}年3月`, { exact: true })).toBeVisible();

  // 週・日の表示には出さない
  await setView(page, '週');
  await expect(page.getByRole('button', { name: '年と月を選んで移動' })).toHaveCount(0);
});

test('予定にリマインドをいくつでも付けられ、場所の下の URL も入れられる（2026-12-21）', async ({
  page,
}) => {
  await openCalendar(page);
  await setView(page, '週');
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill('面接');
  await dialog(page).getByLabel('開始日').fill(iso(0));
  await dialog(page).getByRole('checkbox', { name: '終日' }).uncheck();
  await dialog(page).getByLabel('開始時刻').fill('15:00');
  await dialog(page).getByLabel('終了時刻').fill('16:00');

  // はじめは「しない」（2026-12-21）。押すとチェックで何分前かを選べる
  const reminder = dialog(page).getByRole('button', { name: 'リマインド：しない' });
  await reminder.click();
  const picker = page.getByRole('dialog', { name: 'リマインドを選ぶ' });
  await picker.getByRole('checkbox', { name: '1 時間前' }).check();
  await picker.getByRole('checkbox', { name: '1 日前' }).check();
  await expectAccessible(page, 'リマインドを選ぶ');
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(
    dialog(page).getByRole('button', { name: 'リマインド：1 時間前、1 日前' }),
  ).toBeVisible();

  await dialog(page).getByRole('textbox', { name: '場所' }).fill('本社 3F');
  await dialog(page).getByRole('textbox', { name: 'URL' }).fill('https://example.com/meet');
  await expectAccessible(page, '予定の小窓（面と行の形）');
  await dialog(page).getByRole('button', { name: '保存' }).click();
  await expect(dialog(page)).toBeHidden();

  await page.getByRole('button', { name: '面接、15:00〜16:00' }).click();
  const view = viewDialog(page, '面接');
  await expect(view).toContainText('1 時間前、1 日前');
  await expect(view.getByRole('link', { name: 'https://example.com/meet' })).toHaveAttribute(
    'href',
    'https://example.com/meet',
  );
});

test('リマインドを選んだとき、通知が切れていればその場でオンにできる', async ({ page }) => {
  await openCalendar(page);
  // 画面のないブラウザでは許可を聞けないので、許可のやり取りだけ差し替える（settings.spec.ts と同じ）
  await page.evaluate(() => {
    let permission: NotificationPermission = 'default';
    Object.defineProperty(Notification, 'permission', {
      configurable: true,
      get: () => permission,
    });
    Object.defineProperty(Notification, 'requestPermission', {
      configurable: true,
      value: () => {
        permission = 'granted';
        return Promise.resolve(permission);
      },
    });
  });
  await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
  await dialog(page).getByRole('button', { name: 'リマインド：しない' }).click();
  const picker = page.getByRole('dialog', { name: 'リマインドを選ぶ' });
  const turnOn = picker.getByRole('button', { name: '通知をオンにする' });
  // 「しない」のままなら、案内は出さない
  await expect(turnOn).toHaveCount(0);
  await picker.getByRole('checkbox').first().check();
  await expect(picker.getByText('この端末は、まだ通知が切れています。')).toBeVisible();
  await expectAccessible(page, '通知をオンにする案内');
  await turnOn.click();
  await expect(page.getByText('この端末の通知をオンにしました')).toBeVisible();
  await expect(turnOn).toHaveCount(0);
});

test('月の表示は、マスに入るだけ予定を出し、入りきらないときだけ「ほか N 件」にする', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await openCalendar(page);
  await setView(page, '月');
  const grid = page.getByRole('grid', { name: '月のカレンダー' });
  for (const title of ['用事1', '用事2', '用事3', '用事4']) {
    await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
    await dialog(page).getByRole('textbox', { name: 'タイトル' }).fill(title);
    await dialog(page).getByLabel('開始日').fill(iso(0));
    await dialog(page).getByRole('button', { name: '保存' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(grid.getByRole('button', { name: new RegExp(title) })).toBeVisible();
  }
  const more = grid.getByRole('button', { name: /^ほか \d+ 件$/ });
  await expect(more).toHaveCount(0);
  // 出した分は表からはみ出していない
  expect(await grid.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

  // 窓を低くすると、2 段だけ残し、入りきらない分が「ほか N 件」になる（2026-12-25。前は 3 段で、次の週に重なっていた）
  await page.setViewportSize({ width: 1280, height: 500 });
  await expect(more).toHaveAccessibleName('ほか 2 件');
  // 予定も「ほか N 件」も、その日のマスからはみ出さない
  const over = await monthCell(page, 0).evaluate((cell) => {
    const bottoms = [...cell.querySelectorAll('button')].map(
      (button) => button.getBoundingClientRect().bottom,
    );
    return Math.max(...bottoms) - cell.getBoundingClientRect().bottom;
  });
  expect(over).toBeLessThanOrEqual(0);
});
