import { describe, expect, it } from 'vitest';
import {
  addedLabel,
  askAgainDate,
  captureEntry,
  memoToNoteBody,
  mondayInstead,
  parseCaptureDate,
  splitCaptureLines,
  splitUndecided,
  taskFromLine,
} from './capture';
import type { Task } from './types';

// 2026-12-23 は水曜日
const TODAY = '2026-12-23';
const parse = (text: string, today = TODAY) => parseCaptureDate(text, today);

describe('parseCaptureDate', () => {
  it.each([
    ['今日 電話する', '2026-12-23'],
    ['明日までに見積もり', '2026-12-24'],
    ['明後日 返信', '2026-12-25'],
    ['請求書を送る 金曜', '2026-12-25'],
    ['水曜日に確認', '2026-12-23'],
    ['火曜 会議', '2026-12-29'],
    ['今週の金曜 提出', '2026-12-25'],
    ['来週 発注', '2026-12-28'],
    ['来週の金曜 締め', '2027-01-01'],
    ['来週金曜日 締め', '2027-01-01'],
    ['25日 振込', '2026-12-25'],
    ['12/25 振込', '2026-12-25'],
    ['12月25日(金)に振込', '2026-12-25'],
    ['１２／２５ 振込', '2026-12-25'],
  ])('%s → %s', (text, expected) => {
    expect(parse(text)).toBe(expected);
  });

  it('過ぎた日は、次に来るその日にする（翌月・翌年）', () => {
    expect(parse('10日 支払い')).toBe('2027-01-10');
    expect(parse('1/5 新年の挨拶')).toBe('2027-01-05');
    expect(parse('31日 締め', '2027-02-01')).toBe('2027-03-31');
    expect(parse('23日 今やる')).toBe(TODAY);
  });

  it.each([
    'コピー用紙が少ない',
    '3日間の研修',
    '25日分の請求書',
    '3日以内に返す',
    '1日1回 確認',
    '毎週金曜 掃除',
    '先週の金曜の議事録',
    '再来週の金曜',
    '再来週 出張',
    '来週末 出かける',
    '第2金曜 会議',
    '来月25日 更新',
    '来月の25日 更新',
    '2/30 ない日',
    '13/5 ない月',
    '2027/12/25 年付き',
    '今日の議事録を明日送る',
  ])('迷うもの・期日でないものは読み取らない：%s', (text) => {
    expect(parse(text)).toBeNull();
  });

  it('同じ日を 2 通りで書いていれば読み取る', () => {
    expect(parse('12/25（金曜）に送る')).toBe('2026-12-25');
  });
});

describe('splitCaptureLines', () => {
  it('1 行 1 件に分け、空の行と箇条書きの印を除く', () => {
    expect(splitCaptureLines('・牛乳\r\n\n - 電話 \n  返信\n-5 度')).toEqual([
      '牛乳',
      '電話',
      '返信',
      '-5 度',
    ]);
  });
});

describe('captureEntry', () => {
  it('タイトルとメモの前後の空白を除く', () => {
    expect(captureEntry(' 電話 ', '\n田中さん\n10 時\n')).toEqual({
      title: '電話',
      body: '田中さん\n10 時',
    });
  });

  it('タイトルが空なら、メモの最初の行をタイトルにする', () => {
    expect(captureEntry('', '電話\n10 時')).toEqual({ title: '電話', body: '10 時' });
    expect(captureEntry('  ', ' \n ')).toBeNull();
  });

  it('長すぎるタイトルは、全文をメモに残す', () => {
    const long = 'あ'.repeat(600);
    expect(captureEntry(long)).toEqual({ title: 'あ'.repeat(500), body: long });
    expect(captureEntry(long, 'メモ')?.body).toBe(`${long}\n\nメモ`);
  });
});

describe('memoToNoteBody', () => {
  it('1 行を 1 段落にし、記号はそのままの文字として出す', () => {
    expect(memoToNoteBody('a < b & c\n\n次')).toBe('<p>a &lt; b &amp; c</p><p></p><p>次</p>');
    expect(memoToNoteBody('')).toBe('');
  });
});

describe('addedLabel', () => {
  it('今日・昨日・◯日前で表す（時刻ではなく日付で数える）', () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
    expect(addedLabel(at(23, 0), TODAY)).toBe('今日');
    expect(addedLabel(at(22, 23), TODAY)).toBe('昨日');
    expect(addedLabel(at(13, 12), TODAY)).toBe('10日前');
    // 時計のずれた端末で先の時刻になっていても、今日とする
    expect(addedLabel(at(24, 1), TODAY)).toBe('今日');
  });
});

describe('splitUndecided', () => {
  const item = (id: string, order: number, askOn?: string | null, day = 20) =>
    ({ id, order, askOn, createdAt: `2026-12-${String(day)}T00:00:00.000Z` }) as Task;

  it('次に聞く日が来るまでは、あとで聞くものに分ける', () => {
    const { asking, waiting } = splitUndecided(
      [
        item('古い', 1),
        item('来週', 2, '2026-12-30'),
        item('今日聞く', 3, TODAY),
        item('明日聞く', 4, '2026-12-24'),
        item('新しい', 5, null),
      ],
      TODAY,
    );
    expect(asking.map((task) => task.id)).toEqual(['古い', '今日聞く', '新しい']);
    expect(waiting.map((task) => task.id)).toEqual(['明日聞く', '来週']);
  });

  it('いま聞くものは、並びの番号ではなく書いた日の古い順', () => {
    const { asking } = splitUndecided(
      [item('昨日', 1, null, 22), item('先週', 2, null, 16), item('先週の次', 3, null, 16)],
      TODAY,
    );
    expect(asking.map((task) => task.id)).toEqual(['先週', '先週の次', '昨日']);
  });

  it('次に聞く日は 7 日後', () => {
    expect(askAgainDate('2026-12-28')).toBe('2027-01-04');
  });
});

describe('mondayInstead', () => {
  it('「明日」と書いて土日になったときだけ、次の月曜を返す', () => {
    // 2026-12-26 は土曜日
    expect(mondayInstead('請求書を送る 明日', '2026-12-26')).toBe('2026-12-28');
    expect(mondayInstead('明後日 返信', '2026-12-27')).toBe('2026-12-28');
    expect(mondayInstead('土曜 買い物', '2026-12-26')).toBeNull();
    expect(mondayInstead('請求書を送る 明日', '2026-12-25')).toBeNull();
  });
});

describe('taskFromLine', () => {
  it.each([
    // 文の終わりの日付は期日にして、題名から外す
    ['見積もりを 2 社から取る 12/25', '見積もりを 2 社から取る', '2026-12-25'],
    ['会議室を予約する １月８日（金）', '会議室を予約する', '2027-01-08'],
    ['請求書を送る 金曜まで', '請求書を送る', '2026-12-25'],
    ['発注する 〆12/28', '発注する', '2026-12-28'],
    // 途中の日付や、空白のない日付は残す
    ['12/25 までに送る', '12/25 までに送る', '2026-12-25'],
    ['請求書を送る12/25', '請求書を送る12/25', '2026-12-25'],
    // 日付が 2 つあるものは決めない。日付だけの行はそのまま題名にする
    ['12/25 か 12/28', '12/25 か 12/28', null],
    ['12/25', '12/25', '2026-12-25'],
    ['田中さんに席の数を確認する', '田中さんに席の数を確認する', null],
  ])('%s', (line, title, dueDate) => {
    expect(taskFromLine(line, TODAY)).toEqual({ title, body: '', dueDate });
  });

  it('空の行はタスクにしない', () => {
    expect(taskFromLine('  ', TODAY)).toBeNull();
  });
});
