import { describe, expect, it } from 'vitest';
import { inPeriod, periodRange, takePeriod, withoutPeriod } from './searchPeriod';

// 2026-12-25 は金曜日（週は日曜始まり）
const TODAY = '2026-12-25';

describe('検索の期間', () => {
  it('今週・先週は日曜から土曜、今月は 1 日から末日', () => {
    expect(periodRange('今日', TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(periodRange('今週', TODAY)).toEqual({ from: '2026-12-20', to: '2026-12-26' });
    expect(periodRange('先週', TODAY)).toEqual({ from: '2026-12-13', to: '2026-12-19' });
    expect(periodRange('今月', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('直した日を、その土地の日付で見る', () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
    expect(inPeriod(at(13, 0), '先週', TODAY)).toBe(true);
    expect(inPeriod(at(19, 23), '先週', TODAY)).toBe(true);
    expect(inPeriod(at(20, 0), '先週', TODAY)).toBe(false);
    expect(inPeriod(at(1, 0), null, TODAY)).toBe(true);
  });

  it('1 語として打ったときだけ、期間として取り出す', () => {
    expect(takePeriod(['先週', '忘年会'])).toEqual({ period: '先週', terms: ['忘年会'] });
    expect(takePeriod(['先週分'])).toEqual({ period: null, terms: ['先週分'] });
    expect(withoutPeriod('先週　忘年会')).toBe('忘年会');
  });
});
