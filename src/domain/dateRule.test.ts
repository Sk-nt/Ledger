import { describe, expect, it } from 'vitest';
import {
  checkFormula,
  normalizeFormula,
  dateRuleDates,
  describeDateRule,
  matchesDateRule,
  nextDateRuleDate,
  upcomingDates,
  validateDateRule,
} from './dateRule';
import { FORMULA_GUIDE } from './formulaGuide';
import type { CalendarSettings, DateRule } from './types';
import { DEFAULT_CALENDAR_SETTINGS, holidayName, isWorkday } from './workdays';

const settings: CalendarSettings = DEFAULT_CALENDAR_SETTINGS;

function dates(rule: DateRule, from: string, to: string, custom = settings) {
  return dateRuleDates(rule, from, to, custom, '2000-01-01', null);
}

describe('営業日', () => {
  it('土日と祝日は休み。会社の休み・営業日にする日も効く', () => {
    expect(isWorkday('2026-12-16', settings)).toBe(true);
    expect(isWorkday('2026-12-19', settings)).toBe(false); // 土曜
    expect(isWorkday('2027-01-01', settings)).toBe(false); // 元日
    const custom = {
      ...settings,
      holidays: [{ date: '2026-12-29', name: '年末休み' }],
      workdays: ['2026-12-19'],
    };
    expect(isWorkday('2026-12-29', custom)).toBe(false);
    expect(isWorkday('2026-12-19', custom)).toBe(true);
  });
});

describe('日付のルール', () => {
  it('5 のつく日', () => {
    const rule: DateRule = { kind: 'monthDays', days: [5, 15, 25], shift: 'none' };
    expect(dates(rule, '2027-01-01', '2027-01-31')).toEqual([
      '2027-01-05',
      '2027-01-15',
      '2027-01-25',
    ]);
    expect(describeDateRule(rule)).toBe('毎月 5・15・25 日');
  });

  it('休みなら前の営業日にずらす（25 日払い）', () => {
    // 2027-04-25 は日曜 → 23 日（金）
    const rule: DateRule = { kind: 'monthDays', days: [25], shift: 'before' };
    expect(dates(rule, '2027-04-01', '2027-04-30')).toEqual(['2027-04-23']);
  });

  it('月末と、休みならなし', () => {
    const rule: DateRule = { kind: 'monthDays', days: [32], shift: 'skip' };
    // 2027-02-28 は日曜なのでなし、2027-03-31 は水曜
    expect(dates(rule, '2027-02-01', '2027-03-31')).toEqual(['2027-03-31']);
    expect(describeDateRule(rule)).toBe('毎月 月末（休みならなし）');
  });

  it('第 n 営業日と最終営業日', () => {
    // 2027 年 1 月：1 日は元日、4 日（月）が第 1 営業日、29 日（金）が最終営業日
    expect(dates({ kind: 'nthWorkday', n: 1 }, '2027-01-01', '2027-01-31')).toEqual(['2027-01-04']);
    expect(dates({ kind: 'nthWorkday', n: -1 }, '2027-01-01', '2027-01-31')).toEqual([
      '2027-01-29',
    ]);
  });

  it('式：日本語の名前を続けて書いても読める', () => {
    const rule: DateRule = { kind: 'formula', expression: '営業日かつ曜日==金曜', shift: 'none' };
    expect(dates(rule, '2026-12-01', '2026-12-31')).toEqual([
      '2026-12-04',
      '2026-12-11',
      '2026-12-18',
      '2026-12-25',
    ]);
  });

  it('式：in と %', () => {
    const rule: DateRule = {
      kind: 'formula',
      expression: 'day % 10 == 5 and month in [1, 2]',
      shift: 'none',
    };
    expect(dates(rule, '2027-01-01', '2027-03-31')).toEqual([
      '2027-01-05',
      '2027-01-15',
      '2027-01-25',
      '2027-02-05',
      '2027-02-15',
      '2027-02-25',
    ]);
  });

  it('式の誤りは、どこがおかしいか伝える', () => {
    expect(() => {
      checkFormula('=DAY(D)=');
    }).toThrow('式が途中で終わっています');
    expect(() => {
      checkFormula('=RINGO(D)');
    }).toThrow('という関数はありません');
    expect(() => {
      checkFormula('=X+1');
    }).toThrow('D と書きます');
    expect(() => {
      checkFormula('=WEEKDAY()');
    }).toThrow('WEEKDAY の引数は 1〜2 個です');
    expect(() => {
      validateDateRule({ kind: 'formula', expression: '=DAY(D)=', shift: 'none' });
    }).toThrow('無効な式です');
    expect(() => {
      validateDateRule({ kind: 'monthDays', days: [], shift: 'none' });
    }).toThrow('日を 1 つ以上選んでください');
  });

  it('前の形の式は、保存するときに新しい形へ書き直す', () => {
    expect(normalizeFormula('日 in [5, 15, 25]')).toBe('=OR(DAY(D)=5,DAY(D)=15,DAY(D)=25)');
    expect(normalizeFormula('=DAY(D)=5')).toBe('=DAY(D)=5');
    const saved = validateDateRule({ kind: 'formula', expression: '月末', shift: 'none' });
    expect(saved).toEqual({ kind: 'formula', expression: '=D=EOMONTH(D,0)', shift: 'none' });
  });

  it('次の回の見本', () => {
    expect(
      upcomingDates({ kind: 'monthDays', days: [10], shift: 'none' }, '2026-12-16', settings, 2),
    ).toEqual(['2027-01-10', '2027-02-10']);
  });
});

describe('設定の「日付の式」に載せる例', () => {
  it('どの例も、式として読める', () => {
    for (const group of FORMULA_GUIDE) {
      for (const item of group.items) {
        expect(() => {
          checkFormula(item.example);
        }, item.example).not.toThrow();
      }
    }
  });

  it('例が、説明どおりの日になる', () => {
    const formula = (expression: string): DateRule => ({
      kind: 'formula',
      expression,
      shift: 'none',
    });
    const december = (expression: string) => dates(formula(expression), '2026-12-01', '2026-12-31');
    expect(december('=D=WORKDAY(EOMONTH(D,-1),3)')).toEqual(['2026-12-03']);
    expect(december('=D=WORKDAY(EOMONTH(D,0)+1,-1)')).toEqual(['2026-12-31']);
    expect(december('=AND(WORKDAY(D-1,1)=D,NETWORKDAYS(D,EOMONTH(D,0))=2)')).toEqual([
      '2026-12-30',
    ]);
    expect(december('=AND(ROUNDUP(DAY(D)/7,0)=2,WEEKDAY(D)=3)')).toEqual(['2026-12-08']);
    expect(december('=AND(DAY(D)<=7,WEEKDAY(D)=2)')).toEqual(['2026-12-07']);
    expect(december('=AND(NOT(ISHOLIDAY(D)),WEEKDAY(D)=2)')).toEqual([
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(
      dates(formula('=IF(MONTH(D)=12,DAY(D)=20,DAY(D)=25)'), '2026-11-01', '2026-12-31'),
    ).toEqual(['2026-11-25', '2026-12-20']);
    expect(
      dates(formula('=D=MIN(DATE(YEAR(D),MONTH(D),31),EOMONTH(D,0))'), '2027-02-01', '2027-03-31'),
    ).toEqual(['2027-02-28', '2027-03-31']);
    expect(dates(formula('=MOD(DAYS(D,DATE(2027,1,4)),14)=0'), '2027-01-01', '2027-01-31')).toEqual(
      ['2027-01-04', '2027-01-18'],
    );
    expect(dates(formula('=D=EDATE(DATE(2027,1,31),1)'), '2027-01-01', '2027-03-31')).toEqual([
      '2027-02-28',
    ]);
  });

  it('前の形の例（休日・でない・日数）も、新しい形に直して同じ日になる', () => {
    const formula = (expression: string): DateRule => ({
      kind: 'formula',
      expression,
      shift: 'none',
    });
    expect(dates(formula('休日 かつ 日 <= 7'), '2026-12-01', '2026-12-31')).toEqual([
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(dates(formula('でない 祝日 かつ 曜日 == 月曜'), '2026-12-01', '2026-12-31')).toEqual([
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(dates(formula('日 == 日数 - 1'), '2027-02-01', '2027-02-28')).toEqual(['2027-02-27']);
    expect(dates(formula('営業日目 == 3'), '2026-12-01', '2026-12-31')).toEqual(['2026-12-03']);
    expect(dates(formula('末営業日目 == 1'), '2026-12-01', '2026-12-31')).toEqual(['2026-12-31']);
    expect(dates(formula('週 == 2 かつ 曜日 == 火曜'), '2026-12-01', '2026-12-31')).toEqual([
      '2026-12-08',
    ]);
  });
});

describe('nextDateRuleDate（タスクの次回の期日。2026-12-21）', () => {
  const rule: DateRule = { kind: 'monthDays', days: [5, 15, 25], shift: 'none' };

  it('元の期日の次の、ルールに合う日', () => {
    expect(nextDateRuleDate(rule, '2026-12-05', '2026-12-01', DEFAULT_CALENDAR_SETTINGS)).toBe(
      '2026-12-15',
    );
  });

  it('今日より前の回は飛ばす', () => {
    expect(nextDateRuleDate(rule, '2026-12-05', '2026-12-20', DEFAULT_CALENDAR_SETTINGS)).toBe(
      '2026-12-25',
    );
  });
});

describe('覚え書き（2026-12-21）', () => {
  const workdayRule: DateRule = { kind: 'workdays' };
  const holidayRule: DateRule = { kind: 'formula', expression: '=ISHOLIDAY(D)', shift: 'none' };
  const nextDayRule: DateRule = { kind: 'formula', expression: '=WORKDAY(D,1)-D=1', shift: 'none' };

  it('同じ設定で 2 回調べても同じ結果（ルールを作り直しても同じ）', () => {
    const first = dates(workdayRule, '2026-12-01', '2026-12-31');
    expect(first).toContain('2026-12-28');
    expect(first).not.toContain('2026-12-19');
    expect(dates(workdayRule, '2026-12-01', '2026-12-31')).toEqual(first);
    expect(dates({ kind: 'workdays' }, '2026-12-01', '2026-12-31')).toEqual(first);
    expect(matchesDateRule(nextDayRule, '2026-12-28', settings)).toBe(true);
    expect(matchesDateRule(nextDayRule, '2026-12-28', settings)).toBe(true);
    expect(isWorkday('2026-12-19', settings)).toBe(false);
    expect(isWorkday('2026-12-19', settings)).toBe(false);
  });

  it('設定が変われば、前の結果を使わずに調べ直す', () => {
    expect(dates(holidayRule, '2026-12-01', '2026-12-31')).toEqual([]);
    expect(matchesDateRule(nextDayRule, '2026-12-28', settings)).toBe(true);
    const custom: CalendarSettings = {
      ...settings,
      holidays: [{ date: '2026-12-29', name: '年末休み' }],
    };
    expect(dates(holidayRule, '2026-12-01', '2026-12-31', custom)).toEqual(['2026-12-29']);
    expect(dates(workdayRule, '2026-12-01', '2026-12-31', custom)).not.toContain('2026-12-29');
    expect(matchesDateRule(nextDayRule, '2026-12-28', custom)).toBe(false);
    expect(isWorkday('2026-12-29', custom)).toBe(false);
    expect(holidayName('2026-12-29', custom)).toBe('年末休み');
    // 元の設定の結果は変わらない
    expect(dates(workdayRule, '2026-12-01', '2026-12-31')).toContain('2026-12-29');
    expect(isWorkday('2026-12-29', settings)).toBe(true);
    expect(holidayName('2026-12-29', settings)).toBeNull();
  });

  it('会社の休みが同じ日に 2 つあれば先の名前。名前が空なら「休み」', () => {
    const custom: CalendarSettings = {
      ...settings,
      holidays: [
        { date: '2026-12-29', name: '' },
        { date: '2026-12-29', name: '年末休み' },
      ],
      workdays: ['2026-12-19'],
      offWeekdays: [0],
    };
    expect(holidayName('2026-12-29', custom)).toBe('休み');
    expect(isWorkday('2026-12-19', custom)).toBe(true);
    expect(isWorkday('2026-12-26', custom)).toBe(true); // 土曜も休みにしない設定
    expect(isWorkday('2026-12-27', custom)).toBe(false); // 日曜
  });

  it('壊れた式は覚えずに、毎回間違いを返す', () => {
    const broken: DateRule = { kind: 'formula', expression: '=MOD(DAY(D),0)=1', shift: 'none' };
    expect(() => matchesDateRule(broken, '2026-12-01', settings)).toThrow();
    expect(() => matchesDateRule(broken, '2026-12-01', settings)).toThrow();
    expect(dates(broken, '2026-12-01', '2026-12-31')).toEqual([]);
  });
});
