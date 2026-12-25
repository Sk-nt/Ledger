import { expect, test, type Locator, type Page } from '@playwright/test';
import { cards, openTask } from './taskBoard';

test.use({ viewport: { width: 1280, height: 800 } });

const title = (page: Page) => page.getByRole('textbox', { name: 'タイトル', exact: true });
const memo = (page: Page) => page.getByRole('textbox', { name: 'メモ', exact: true });
/** Inbox：まだ決めていないもの（古い順に、広い画面では、はじめは 6 件まで） */
const inbox = (page: Page) => page.getByRole('list', { name: 'Inbox', exact: true });
const asking = (page: Page) => inbox(page).getByRole('listitem');
/** あとで聞くもの（開いているときだけ） */
const waiting = (page: Page) =>
  page.getByRole('list', { name: 'あとで聞くもの' }).getByRole('listitem');
const late = (page: Page) =>
  page.getByRole('list', { name: '期限が過ぎています' }).getByRole('listitem');
/** 今日までのタスクのうち、時刻のないもの */
const due = (page: Page) =>
  page.getByRole('list', { name: '今日のどこかで' }).getByRole('listitem');
/** 時刻のある予定とタスク（「いま」の線も 1 件に数える） */
const timed = (page: Page) =>
  page.getByRole('list', { name: '時刻のあるもの' }).getByRole('listitem');
const item = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const pick = (page: Page, name: string, label: '今日' | '明日' | '来週') =>
  page.getByRole('button', { name: `「${name}」を${label}にする` });
const more = (page: Page, name: string) =>
  page.getByRole('button', { name: `「${name}」のほかの整理` });
const undo = (page: Page) => page.getByRole('button', { name: '元に戻す' });
const editor = (page: Page) => page.getByRole('dialog', { name: 'Inbox を編集' });
const logo = (page: Page) =>
  page.getByRole('navigation', { name: 'メインメニュー' }).getByRole('link', { name: /^Drop/ });
const dot = (page: Page) => page.getByTestId('capture-dot').filter({ visible: true });

async function write(page: Page, text: string) {
  await title(page).fill(text);
  await title(page).press('Enter');
  await expect(title(page)).toHaveValue('');
}

/** 書く順がそのまま並び順になるよう、1 件ずつ保存を待つ */
async function writeAll(page: Page, names: readonly string[]) {
  for (const [index, name] of names.entries()) {
    await write(page, name);
    await expect(
      page.getByText(`「${name}」を Inbox に入れました（全部で ${String(index + 1)} 件）`),
    ).toBeVisible();
  }
}

async function choose(page: Page, name: string, choice: '編集' | 'ノートにする' | 'ゴミ箱') {
  await more(page, name).click();
  await page
    .getByRole('dialog', { name: `「${name}」のほかの整理` })
    .getByRole('button', { name: choice })
    .click();
}

async function openAllTasks(page: Page) {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: 'タスク', exact: true })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
});

test('アプリを開くと Drop から始まり、#/ を開くとすべてのタスクが出る', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Drop' })).toBeVisible();
  await expect(page).toHaveURL(/#\/inbox$/);
  await expect(title(page)).toBeFocused();
  await expect(page.getByText('今日までのものはありません。')).toBeVisible();
  await openAllTasks(page);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'すべてのタスク' })).toBeVisible();
});

test('書いたものは、日付があればタスクに、なければ Inbox に入る', async ({ page }) => {
  await expect(dot(page)).toHaveCount(0);
  await logo(page).click();
  await expect(title(page)).toBeFocused();
  await write(page, '請求書を送る 今日');
  await expect(page.getByText('「請求書を送る 今日」を「今日」に入れました')).toBeVisible();
  await expect(due(page)).toHaveCount(1);
  await expect(dot(page)).toHaveCount(0);

  await write(page, 'コピー用紙が少ない');
  await expect(
    page.getByText('「コピー用紙が少ない」を Inbox に入れました（全部で 1 件）'),
  ).toBeVisible();
  await expect(asking(page)).toHaveCount(1);
  await expect(asking(page).first().getByText('今日', { exact: true }).first()).toBeVisible();
  await expect(dot(page)).toHaveCount(1);

  // 決めていないものは、ほかの画面に出さない
  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('請求書を送る 今日');

  // 書いた直後なら取り消せる
  await logo(page).click();
  await write(page, '間違い');
  await expect(asking(page)).toHaveCount(2);
  await page.getByRole('button', { name: '取り消す' }).click();
  await expect(asking(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: '取り消す' })).toHaveCount(0);
  await undo(page).click();
  await expect(asking(page)).toHaveCount(2);
});

test('書いた文字が札になって、入った所まで飛ぶ（動きを減らす設定では飛ばない）', async ({
  page,
}) => {
  // 札は 0.6 秒で消えるので、出たことを控えておいて確かめる
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seenChips: seen });
    new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (node instanceof HTMLElement && node.dataset.captureChip !== undefined) {
          seen.push(node.textContent);
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const seenChips = () =>
    page.evaluate(() => (window as unknown as { seenChips: string[] }).seenChips);
  await page.clock.setFixedTime(new Date(2026, 11, 25, 10, 0));
  await page.goto('./');
  const names = ['一', '二', '三', '四', '五', '六', '七'];
  await writeAll(page, names);
  // 7 件目は畳まれているので、「ほか 1 件を見る」へ飛ぶ
  await expect.poll(seenChips).toEqual(names);
  await write(page, '日報 今日');
  await expect.poll(seenChips).toHaveLength(8);
  // この画面にないものは飛ばない
  await write(page, '面談 12/31');
  await expect(page.getByText('「面談 12/31」を12月31日(木)のタスクにしました')).toBeVisible();
  expect(await seenChips()).toHaveLength(8);
  await expect(page.locator('[data-capture-chip]')).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await write(page, '八');
  await expect(page.getByText('「八」を Inbox に入れました（全部で 8 件）')).toBeVisible();
  expect(await seenChips()).toHaveLength(8);
});

test('メモは Tab で開き、タスクのメモにもノートの本文にもなる', async ({ page }) => {
  await logo(page).click();
  await expect(memo(page)).toHaveCount(0);
  await title(page).fill('備品の注文');
  await title(page).press('Tab');
  await expect(memo(page)).toBeFocused();
  await page.keyboard.type('コピー用紙');
  await memo(page).press('Shift+Enter');
  await page.keyboard.type('ホチキスの針');
  await memo(page).press('Enter');
  // 入れると畳んで、タイトルへ戻る
  await expect(memo(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await expect(asking(page).getByText('コピー用紙 ホチキスの針')).toBeVisible();
  await pick(page, '備品の注文', '今日').click();
  await expect(due(page)).toHaveCount(1);

  await title(page).fill('会議で聞いたこと');
  await page.getByRole('button', { name: 'メモ', exact: true }).click();
  await memo(page).fill('来期の予定\n担当の変更');
  await memo(page).press('Enter');
  await choose(page, '会議で聞いたこと', 'ノートにする');
  await expect(asking(page)).toHaveCount(0);

  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(1);
  const panel = await openTask(page, '備品の注文');
  await expect(panel.getByRole('textbox', { name: 'メモ', exact: true })).toHaveValue(
    'コピー用紙\nホチキスの針',
  );

  await page.goto('./#/notes');
  await page.reload();
  await page
    .getByRole('main')
    .getByRole('link', { name: /^会議で聞いたこと/ })
    .dblclick();
  // 改行が段落として残る
  await expect(page.getByRole('main').getByText('来期の予定', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText('担当の変更', { exact: true })).toBeVisible();
});

test('メモは、書いてあれば畳んでも残り、空なら離れると畳む', async ({ page }) => {
  await logo(page).click();
  await title(page).fill('書きかけ');
  await title(page).press('Tab');
  await memo(page).fill('途中のメモ');
  await memo(page).press('Escape');
  await expect(memo(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole('button', { name: 'メモあり' })).toBeVisible();

  // 書きかけは、ほかの画面へ移っても残る
  await openAllTasks(page);
  await logo(page).click();
  await expect(title(page)).toHaveValue('書きかけ');
  await page.getByRole('button', { name: 'メモあり' }).click();
  await expect(memo(page)).toHaveValue('途中のメモ');

  await memo(page).fill('');
  await title(page).click();
  await expect(memo(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'メモ', exact: true })).toBeVisible();
});

test('W キーで開き、キーボードだけで整理して元に戻せる', async ({ page }) => {
  await page.getByRole('heading', { level: 1 }).click();
  await page.keyboard.press('w');
  await expect(title(page)).toBeFocused();
  await page.keyboard.type('棚を片付ける');
  await page.keyboard.press('Enter');
  await expect(asking(page)).toHaveCount(1);
  await more(page, '棚を片付ける').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '編集', exact: true })).toBeFocused();
  // Esc で閉じると「…」へ戻る
  await page.keyboard.press('Escape');
  await expect(more(page, '棚を片付ける')).toBeFocused();
  await choose(page, '棚を片付ける', 'ゴミ箱');
  await expect(asking(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();

  await undo(page).click();
  await expect(asking(page)).toHaveCount(1);
});

test('複数行を貼ると 1 行が 1 件になり、編集で日付を書くとタスクになる', async ({ page }) => {
  await logo(page).click();
  await title(page).evaluate((element) => {
    const data = new DataTransfer();
    data.setData('text/plain', '・見積もり 今日\n\n・備品を頼む\n');
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(page.getByText('2 件を入れました')).toBeVisible();
  await expect(asking(page)).toHaveCount(1);
  await expect(due(page)).toHaveCount(1);

  await choose(page, '備品を頼む', '編集');
  const field = editor(page).getByRole('textbox', { name: 'タイトル', exact: true });
  await expect(field).toHaveValue('備品を頼む');
  await field.fill('備品を頼む 今日');
  await field.press('Enter');
  await expect(editor(page)).toBeHidden();
  await expect(asking(page)).toHaveCount(0);
  await expect(due(page)).toHaveCount(2);
  // 編集していた行は一覧から消えるので、書く欄へ戻る
  await expect(title(page)).toBeFocused();
  // 元に戻すと、書き直す前の Inbox に戻る
  await undo(page).click();
  await expect(item(page, '備品を頼む')).toBeVisible();
  await expect(due(page)).toHaveCount(1);
});

test('ダブルクリックで編集の窓を開き、保存・キャンセルできる', async ({ page }) => {
  await logo(page).click();
  await write(page, '電話する');
  await item(page, '電話する').dblclick();
  await expect(editor(page).getByRole('textbox', { name: 'タイトル', exact: true })).toBeFocused();
  await editor(page).getByRole('textbox', { name: 'タイトル', exact: true }).fill('田中さんに電話');
  await editor(page).getByRole('textbox', { name: 'メモ', exact: true }).fill('請求書の件');
  await editor(page).getByRole('button', { name: '保存' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(item(page, '田中さんに電話')).toBeFocused();
  await expect(asking(page).getByText('請求書の件')).toBeVisible();

  // 編集中の Delete・Backspace は、一覧のものを消さない。キャンセルすると変わらない
  await item(page, '田中さんに電話').dblclick();
  await page.keyboard.press('Backspace');
  await editor(page).getByRole('button', { name: 'キャンセル' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(item(page, '田中さんに電話')).toBeVisible();
});

test('ボタンで期日を決めると、すべてのタスクへ移る', async ({ page }) => {
  await logo(page).click();
  await writeAll(page, ['電話する', '予約する']);

  await pick(page, '電話する', '明日').click();
  await expect(asking(page)).toHaveCount(1);
  await expect(title(page)).toBeFocused();
  // 元に戻すと、Inbox に戻る
  await undo(page).click();
  await expect(asking(page)).toHaveCount(2);

  await pick(page, '電話する', '来週').click();
  await expect(asking(page)).toHaveCount(1);
  await page.getByLabel('「予約する」の日付を選ぶ').fill('2099-01-15');
  await expect(asking(page)).toHaveCount(0);

  await openAllTasks(page);
  await expect(cards(page)).toHaveCount(2);
  const panel = await openTask(page, '予約する');
  await expect(panel.getByLabel('期日', { exact: true })).toHaveValue('2099-01-15');
});

test('1 週間後に聞くものは畳んでおき、「いま決める」でその場で決められる', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 25, 10, 0));
  await page.goto('./');
  await writeAll(page, ['棚を片付ける', '見積もりを頼む']);
  await expect(dot(page)).toHaveCount(1);
  await page.getByRole('button', { name: '「棚を片付ける」は 1 週間後に聞く' }).click();
  await expect(page.getByText('「棚を片付ける」は1月1日(金)にまた聞きます')).toBeVisible();
  await page.getByRole('button', { name: '「見積もりを頼む」は 1 週間後に聞く' }).click();
  await expect(asking(page)).toHaveCount(0);
  // 待っているものだけなら、印は付けない
  await expect(dot(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'あとで聞く 2 件' }).click();
  await expect(waiting(page)).toHaveCount(2);
  await expect(waiting(page).first()).toContainText('1月1日(金)にまた聞きます');
  await page.getByRole('button', { name: '「棚を片付ける」をいま決める' }).click();
  await expect(waiting(page)).toHaveCount(2);
  await expect(pick(page, '棚を片付ける', '今日')).toBeFocused();
  await pick(page, '棚を片付ける', '今日').click();
  await expect(waiting(page)).toHaveCount(1);
  await expect(due(page)).toHaveCount(1);

  // その日が来たら、また Inbox に出る
  await page.clock.setFixedTime(new Date(2027, 0, 1, 10, 0));
  await page.reload();
  await expect(asking(page)).toHaveCount(1);
  await expect(asking(page).first()).toContainText('見積もりを頼む');
  await expect(page.getByRole('button', { name: /^あとで聞く/ })).toHaveCount(0);
});

test('Inbox は、古い順に 6 件（狭い画面では 3 件）だけ出し、残りは押すと出る', async ({ page }) => {
  await logo(page).click();
  await writeAll(page, ['一', '二', '三', '四', '五', '六', '七']);
  await expect(asking(page)).toHaveCount(6);
  await expect(item(page, '一')).toBeVisible();
  await expect(item(page, '七')).toHaveCount(0);
  await page.getByRole('button', { name: 'ほか 1 件を見る' }).click();
  await expect(asking(page)).toHaveCount(7);
  await page.getByRole('button', { name: '6 件だけにする' }).click();
  await expect(asking(page)).toHaveCount(6);
  await page.setViewportSize({ width: 400, height: 800 });
  await expect(asking(page)).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'ほか 4 件を見る' })).toBeVisible();
});

test('整理のボタンは、いちばん古い 1 件と、マウスを乗せた・選んだカードにだけ出る', async ({
  page,
}) => {
  await logo(page).click();
  await writeAll(page, ['一', '二', '三']);
  /** ボタンが目に見えているカードの番号（見えないだけで、部品はある） */
  const open = () =>
    asking(page).evaluateAll((rows) =>
      rows.flatMap((row, index) => {
        let shown = 1;
        let part: Element | null = row.querySelector('[aria-label$="を明日にする"]');
        while (part !== null && part !== row) {
          shown *= Number(getComputedStyle(part).opacity);
          part = part.parentElement;
        }
        return shown === 1 ? [index] : [];
      }),
    );
  await title(page).hover();
  await expect.poll(open).toEqual([0]);
  await asking(page).nth(1).hover();
  await expect.poll(open).toEqual([0, 1]);
  await item(page, '三').click();
  await title(page).hover();
  await expect.poll(open).toEqual([2]);
  // カードの外を押すと、選択が外れて元に戻る
  await title(page).click();
  await expect.poll(open).toEqual([0]);

  // キーボードで入っても出る
  await item(page, '二').focus();
  await page.keyboard.press('Tab');
  await expect(pick(page, '二', '今日')).toBeFocused();
  await expect.poll(open).toEqual([0, 1]);
});

test('「明日」が土日になるときは、月曜にするかを聞く', async ({ page }) => {
  // 2026-12-25 は金曜日
  await page.clock.setFixedTime(new Date(2026, 11, 25, 10, 0));
  await page.goto('./');
  await write(page, '見積もりを送る 明日');
  await expect(
    page.getByText('「見積もりを送る 明日」を12月26日(土)のタスクにしました'),
  ).toBeVisible();
  await page.getByRole('button', { name: '土曜です。月曜にする' }).click();
  await expect(
    page.getByText('「見積もりを送る 明日」を12月28日(月)のタスクにしました'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /月曜にする$/ })).toHaveCount(0);
});

test('「今日」のタスクは、過ぎたものと今日までのものに分け、その場で完了・日送りできる', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 25, 10, 0));
  await page.goto('./');
  await write(page, '経費の精算 今日');
  await expect(due(page)).toHaveCount(1);
  await write(page, '名刺を頼む 今日');
  await expect(due(page)).toHaveCount(2);

  await page.clock.setFixedTime(new Date(2026, 11, 28, 10, 0));
  await page.reload();
  await expect(late(page)).toHaveCount(2);
  await expect(late(page).first()).toContainText('12月25日(金)・3日前まで');
  await write(page, '日報を出す 今日');
  await expect(due(page)).toHaveCount(1);
  await expect(page.getByText('12月28日(月)・やること 3')).toBeVisible();

  // 完了にすると消え、元に戻せる
  const done = page.getByRole('checkbox', { name: '「日報を出す 今日」を完了にする' });
  await done.click();
  await expect(due(page)).toHaveCount(0);
  await undo(page).click();
  await expect(due(page)).toHaveCount(1);

  // 過ぎたものを今日へ
  await page.getByRole('button', { name: '「経費の精算 今日」を今日へ' }).click();
  await expect(late(page)).toHaveCount(1);
  await expect(due(page)).toHaveCount(2);
  // 来週へは「…」から送る
  await page.getByRole('button', { name: '「名刺を頼む 今日」の日を変える' }).click();
  const move = page.getByRole('dialog', { name: '「名刺を頼む 今日」の日を変える' });
  await expect(move.getByRole('button')).toHaveText([/^今日へ/, /^明日へ/, /^来週へ/]);
  await move.getByRole('button', { name: /^来週へ/ }).click();
  await expect(late(page)).toHaveCount(0);
  await expect(page.getByText('「名刺を頼む 今日」の期日を1月4日(月)にしました')).toBeVisible();

  // ぜんぶ片付いたら、そう伝える
  await page.getByRole('checkbox', { name: '「経費の精算 今日」を完了にする' }).click();
  await expect(due(page)).toHaveCount(1);
  await done.click();
  await expect(page.getByText('今日の分は、ぜんぶ終わりました。')).toBeVisible();

  // 題名を押すと、タスクの小窓が開く
  await write(page, '電話をかける 今日');
  await item(page, '電話をかける 今日').click();
  await expect(page.getByRole('dialog', { name: '電話をかける 今日' })).toBeVisible();
});

test('過ぎたものが多いときは 5 件に畳み、まとめて来週へ送れる', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 25, 10, 0));
  await page.goto('./');
  for (let index = 1; index <= 6; index += 1) {
    await write(page, `たまった${String(index)} 今日`);
    await expect(due(page)).toHaveCount(index);
  }
  await page.clock.setFixedTime(new Date(2026, 11, 28, 10, 0));
  await page.reload();
  await expect(late(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'ほか 1 件を見る' }).click();
  await expect(late(page)).toHaveCount(6);
  await page.getByRole('button', { name: '6 件まとめて来週へ' }).click();
  await expect(late(page)).toHaveCount(0);
  await undo(page).click();
  await expect(late(page)).toHaveCount(6);
});

test('予定は、「今日」に時刻の順で出し、「いま」の線と次の予定が分かるようにする', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 11, 25, 10, 0));
  await page.goto('./#/calendar');
  await page.reload();
  const dialog = page.getByRole('dialog');
  for (const [name, start] of [
    ['来客', '13:00'],
    ['朝礼', '09:00'],
  ] as const) {
    await page.getByRole('main').getByRole('button', { name: '予定を作成' }).click();
    await dialog.getByRole('textbox', { name: 'タイトル' }).fill(name);
    await dialog.getByLabel('開始日').fill('2026-12-25');
    await dialog.getByRole('checkbox', { name: '終日' }).uncheck();
    await dialog.getByLabel('開始時刻').fill(start);
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden();
  }
  await logo(page).click();
  await expect(timed(page)).toHaveCount(3);
  await expect(timed(page).nth(0)).toContainText('朝礼');
  await expect(timed(page).nth(0)).toContainText('終わりました');
  await expect(timed(page).nth(1)).toHaveText('いま 10:00');
  await expect(timed(page).nth(2)).toContainText('13:00');
  await expect(timed(page).nth(2)).toContainText('次の予定');
  await expect(page.getByText('12月25日(金)・予定 2')).toBeVisible();

  // 始まると「いまの予定」になり、線の上へ移る
  await page.clock.setFixedTime(new Date(2026, 11, 25, 13, 5));
  await page.reload();
  await expect(timed(page).nth(1)).toContainText('いまの予定');
  await expect(timed(page).nth(2)).toHaveText('いま 13:05');
  await timed(page).nth(1).getByRole('button').click();
  await expect(page.getByRole('dialog', { name: '来客' })).toBeVisible();
});

test('右クリックで、編集も整理もできる', async ({ page }) => {
  await logo(page).click();
  await writeAll(page, ['電話する', '予約する']);
  const menu = page.getByRole('dialog', { name: '「電話する」を整理する' });

  await item(page, '電話する').click({ button: 'right' });
  await expect(menu.getByText('いつやりますか？')).toBeVisible();
  await expect(menu.getByRole('button')).toHaveText([
    /^今日/,
    /^明日/,
    /^来週/,
    '編集',
    '1 週間後に聞く',
    'ノートにする',
    'ゴミ箱',
  ]);
  await expect(item(page, '電話する')).toHaveAttribute('aria-pressed', 'true');
  // Esc で閉じると、押したものへ戻る
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(item(page, '電話する')).toBeFocused();

  await item(page, '電話する').click({ button: 'right' });
  await menu.getByRole('button', { name: '編集' }).click();
  await expect(editor(page).getByRole('textbox', { name: 'タイトル', exact: true })).toHaveValue(
    '電話する',
  );
  await expect(editor(page).getByRole('textbox', { name: 'タイトル', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeHidden();

  await item(page, '電話する').click({ button: 'right' });
  await menu.getByRole('button', { name: /^明日/ }).click();
  await expect(asking(page)).toHaveCount(1);
  await expect(title(page)).toBeFocused();
  await undo(page).click();
  await expect(asking(page)).toHaveCount(2);
});

test('複数選んで右クリックすると、選んだものをまとめて整理できる', async ({ page }) => {
  await logo(page).click();
  await writeAll(page, ['一', '二', '三']);
  const both = page.getByRole('dialog', { name: '選んだ 2 件を整理する' });

  await item(page, '一').click();
  await item(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await item(page, '三').click({ button: 'right' });
  await expect(both.getByText('選んだ 2 件を、いつやりますか？')).toBeVisible();
  // 編集は 1 件ずつなので、まとめて選んでいるときは出さない
  await expect(both.getByRole('button', { name: '編集' })).toHaveCount(0);
  await both.getByRole('button', { name: '1 週間後に聞く' }).click();
  await expect(asking(page)).toHaveCount(1);
  await undo(page).click();
  await expect(asking(page)).toHaveCount(3);

  // 選んでいないものを右クリックしたら、それだけになる
  await item(page, '一').click();
  await item(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await item(page, '二').click({ button: 'right' });
  const one = page.getByRole('dialog', { name: '「二」を整理する' });
  await expect(one).toBeVisible();
  await expect(item(page, '一')).toHaveAttribute('aria-pressed', 'false');
  await one.getByRole('button', { name: 'ゴミ箱' }).click();
  await expect(asking(page)).toHaveCount(2);
  await expect(item(page, '二')).toHaveCount(0);
});

test('クリックで選び、Delete キーでゴミ箱に入れて元に戻せる', async ({ page }) => {
  await logo(page).click();
  await writeAll(page, ['残すもの', '消すもの']);

  // 選んだあと入力欄で Delete を押しても、一覧からは消えない
  await item(page, '消すもの').click();
  await expect(item(page, '消すもの')).toHaveAttribute('aria-pressed', 'true');
  await title(page).click();
  await expect(item(page, '消すもの')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Delete');
  await expect(asking(page)).toHaveCount(2);

  await item(page, '消すもの').click();
  await page.keyboard.press('Delete');
  await expect(asking(page)).toHaveCount(1);
  await expect(item(page, '残すもの')).toBeVisible();
  await undo(page).click();
  await expect(item(page, '消すもの')).toBeVisible();
});

test('Ctrl・Shift＋クリックで複数選び、Delete キーでまとめて消して戻せる', async ({ page }) => {
  await logo(page).click();
  await writeAll(page, ['一', '二', '三', '四']);
  await expect(asking(page)).toHaveCount(4);
  const pressed = inbox(page).locator('[aria-pressed="true"]');

  await item(page, '一').click();
  await item(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await expect(pressed).toHaveText(['一', '三']);
  await item(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await expect(pressed).toHaveText(['一']);
  await item(page, '三').click({ modifiers: ['ControlOrMeta'] });
  await page.keyboard.press('Delete');
  await expect(asking(page)).toHaveCount(2);
  await expect(item(page, '二')).toBeVisible();
  await expect(item(page, '四')).toBeVisible();
  await undo(page).click();
  await expect(asking(page)).toHaveCount(4);

  // Shift＋クリックで範囲、Esc で外す、Ctrl＋A ですべて
  await item(page, '四').click();
  await item(page, '二').click({ modifiers: ['Shift'] });
  await expect(pressed).toHaveText(['二', '三', '四']);
  await page.keyboard.press('Escape');
  await expect(pressed).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+a');
  await expect(pressed).toHaveCount(4);
  await page.keyboard.press('Delete');
  await expect(asking(page)).toHaveCount(0);
});

test('左に書く欄と Inbox、右に「今日」を並べ、Inbox は幅に合わせて 1〜2 列になる', async ({
  page,
}) => {
  await logo(page).click();
  await writeAll(page, ['一', '二', '三']);
  const boxOf = async (target: Locator) => {
    const box = await target.boundingBox();
    if (box === null) throw new Error('位置がわかりません');
    return box;
  };
  const left = page.getByRole('region', { name: 'Inbox', exact: true });
  const right = page.getByRole('region', { name: '今日', exact: true });
  const [a, b] = [await boxOf(left), await boxOf(right)];
  expect(b.x).toBeGreaterThan(a.x + a.width);
  // 3 分の 2 と 3 分の 1（右は、分ける線との間の分だけ狭い）
  expect(a.width / b.width).toBeGreaterThan(1.9);
  expect(a.width / b.width).toBeLessThan(2.4);
  // 見出しは、書く欄の真ん中にそろえる
  const center = async (target: Locator) => {
    const box = await boxOf(target);
    return box.x + box.width / 2;
  };
  const heading = page.getByRole('heading', { level: 1, name: 'Drop' });
  expect(Math.abs((await center(heading)) - (await center(left)))).toBeLessThan(1);
  expect(Math.abs((await center(title(page))) - (await center(left)))).toBeLessThan(1);
  /** 1 件目と 2 件目が横に並んでいるか */
  const sideBySide = async () =>
    (await boxOf(asking(page).nth(0))).y === (await boxOf(asking(page).nth(1))).y;
  expect(await sideBySide()).toBe(true);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(sideBySide).toBe(false);
  await page.setViewportSize({ width: 900, height: 800 });
  await expect.poll(sideBySide).toBe(true);
  await page.setViewportSize({ width: 600, height: 800 });
  await expect.poll(sideBySide).toBe(false);
});

test('狭い画面では 1 列に並び、横にはみ出さない', async ({ page }) => {
  await logo(page).click();
  await write(page, 'とても長い名前のもの'.repeat(8));
  await page.getByRole('button', { name: /は 1 週間後に聞く$/ }).click();
  await page.getByRole('button', { name: 'あとで聞く 1 件' }).click();
  await expect(waiting(page)).toHaveCount(1);
  await write(page, '片付ける 今日');
  await expect(due(page)).toHaveCount(1);
  const todo = page.getByRole('region', { name: '今日', exact: true });
  const undecided = page.getByRole('region', { name: 'Inbox', exact: true });
  const tops = async () => [(await todo.boundingBox())?.y, (await undecided.boundingBox())?.y];
  // 広い画面では、「今日」は書く欄と同じ高さから始まる
  const [wideTodo = 0, wideUndecided = 0] = await tops();
  expect(wideTodo).toBeLessThan(wideUndecided);

  await page.setViewportSize({ width: 400, height: 800 });
  await expect
    .poll(async () => {
      const [a = 0, b = 0] = await tops();
      return a > b;
    })
    .toBe(true);
  // 横に送れるのは main の中なので、そこで測る
  const overflow = await page
    .getByRole('main')
    .evaluate((main) => main.scrollWidth - main.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // 縦に送れるのも main の中だけ（ページ全体が動いて、下に空の余白が出ない）
  await page.setViewportSize({ width: 400, height: 500 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      ),
    )
    .toBe(0);
});

test('Drop の前のアドレスを開いたあとも、すべてのタスクを開ける', async ({ page }) => {
  await page.goto('./#/capture');
  await expect(page.getByRole('heading', { level: 1, name: 'Drop' })).toBeVisible();
  await openAllTasks(page);

  // 前の版で間違って覚えてしまった端末でも、開き直すと直る
  await logo(page).click();
  await page.evaluate(() => {
    localStorage.setItem(
      'ledger:last-places',
      JSON.stringify({ state: { pages: { tasks: '/capture' }, calendarMode: 'week' }, version: 1 }),
    );
  });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Drop' })).toBeVisible();
  await openAllTasks(page);
});

test('通知が出ているときにタスクを開いても、通知は画面の右下に出る', async ({ page }) => {
  await logo(page).click();
  await write(page, 'お腹すいた');
  await pick(page, 'お腹すいた', '今日').click();
  await openAllTasks(page);
  const panel = await openTask(page, 'お腹すいた');
  const toast = page.getByRole('region', { name: '通知' }).getByRole('listitem').first();
  // 通知が消えないよう、マウスを乗せておく
  await toast.hover();
  const toastBox = await toast.boundingBox();
  const panelBox = await panel.boundingBox();
  if (toastBox === null || panelBox === null) throw new Error('通知か小窓が見つかりません');
  // 画面（1280×800）の右下
  expect(toastBox.x + toastBox.width).toBeGreaterThan(1200);
  expect(toastBox.y + toastBox.height).toBeGreaterThan(740);
  // 小窓は画面の中央のまま
  expect(Math.abs(panelBox.x + panelBox.width / 2 - 640)).toBeLessThan(12);
  expect(Math.abs(panelBox.y + panelBox.height / 2 - 400)).toBeLessThan(12);
});
