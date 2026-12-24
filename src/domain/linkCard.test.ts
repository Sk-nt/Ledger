import { describe, expect, it } from 'vitest';
import { normalizeUrl, shortUrl, suggestLinkTitle } from './linkCard';

const MEET = 'https://meet.google.com/abc-defg-hij';

function event(title: string, patch: { startDate?: string; url?: string; memo?: string } = {}) {
  return { title, startDate: '2026-12-24', location: '', memo: '', ...patch };
}

describe('normalizeUrl', () => {
  it('http・https の URL にし、https:// は省ける', () => {
    expect(normalizeUrl(` ${MEET} `)).toBe(MEET);
    expect(normalizeUrl('meet.google.com/abc-defg-hij')).toBe(MEET);
    expect(normalizeUrl('localhost:5173/a')).toBe('https://localhost:5173/a');
  });

  it('URL でない文字と、ほかの種類のリンクは受け付けない', () => {
    for (const text of ['', '会議', 'a b.com', 'javascript:alert(1)', 'file:///c:/a.txt']) {
      expect(normalizeUrl(text)).toBeNull();
    }
  });
});

describe('shortUrl', () => {
  it('サイトの名前だけにする', () => {
    expect(shortUrl(MEET)).toBe('meet.google.com');
    expect(shortUrl('https://www.example.com/a?b=c')).toBe('example.com');
  });
});

describe('suggestLinkTitle', () => {
  it('同じ URL の予定があれば、いちばん新しい予定のタイトルにする', () => {
    const events = [
      event('先月の定例', { startDate: '2026-11-24', url: MEET }),
      event('定例', { memo: `参加はこちら ${MEET}?authuser=0` }),
      event('別の会議', { startDate: '2027-01-10', url: 'https://meet.google.com/zzz-zzzz-zzz' }),
    ];
    expect(suggestLinkTitle(MEET, events)).toBe('定例');
  });

  it('なければサービスの名前、知らないサイトは短い URL', () => {
    expect(suggestLinkTitle(MEET, [])).toBe('Google Meet');
    expect(suggestLinkTitle('https://docs.google.com/spreadsheets/d/1/edit', [])).toBe(
      'Google スプレッドシート',
    );
    expect(suggestLinkTitle('https://www.example.com/a', [])).toBe('example.com');
  });
});
