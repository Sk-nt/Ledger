import { splitLinks } from '../lib/links';
import type { CalendarEvent } from './types';

/** 入力された文字を URL にする（https:// は省ける）。http・https のほかと、URL でない文字は null */
export function normalizeUrl(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === '' || /\s/.test(trimmed)) return null;
  const hasScheme = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(trimmed);
  let url: URL;
  try {
    url = new URL(hasScheme ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
  return url.href;
}

/** カードに出す短い URL（meet.google.com） */
export function shortUrl(href: string): string {
  try {
    return new URL(href).host.replace(/^www\./, '');
  } catch {
    return href;
  }
}

/** よく使うサービスの名前（タイトルが分からないときに出す）。上から順に見る */
const SERVICES: readonly { pattern: RegExp; name: string }[] = [
  { pattern: /^meet\.google\.com/, name: 'Google Meet' },
  { pattern: /^docs\.google\.com\/document/, name: 'Google ドキュメント' },
  { pattern: /^docs\.google\.com\/spreadsheets/, name: 'Google スプレッドシート' },
  { pattern: /^docs\.google\.com\/presentation/, name: 'Google スライド' },
  { pattern: /^(docs\.google\.com\/forms|forms\.gle)/, name: 'Google フォーム' },
  { pattern: /^drive\.google\.com/, name: 'Google ドライブ' },
  { pattern: /^calendar\.google\.com/, name: 'Google カレンダー' },
  { pattern: /^([\w-]+\.)*zoom\.us/, name: 'Zoom' },
  { pattern: /^teams\.(microsoft|live)\.com/, name: 'Microsoft Teams' },
  { pattern: /^(youtube\.com|youtu\.be)/, name: 'YouTube' },
];

function serviceName(href: string): string {
  const short = shortUrl(href);
  const path = `${short}${new URL(href).pathname}`;
  return SERVICES.find((service) => service.pattern.test(path))?.name ?? short;
}

/** 同じページかを比べるための形。会議の URL は、うしろの ?authuser= などを見ない */
function pageKey(href: string): string {
  const url = new URL(href);
  const path = url.pathname.replace(/\/$/, '');
  return `${url.host}${path}${url.host === 'meet.google.com' ? '' : url.search}`;
}

type LinkedEvent = Pick<CalendarEvent, 'title' | 'startDate' | 'location' | 'url' | 'memo'>;

/**
 * リンクのタイトルを、アプリの中の情報だけで決める（2026-12-24 の依頼）。
 * ほかのサイトのページ名はブラウザの決まりで読めないので、同じ URL の予定があればそのタイトル、なければサービス名
 */
export function suggestLinkTitle(href: string, events: readonly LinkedEvent[]): string {
  const key = pageKey(href);
  let found: LinkedEvent | undefined;
  for (const event of events) {
    if (event.title.trim() === '') continue;
    const links = splitLinks(`${event.url ?? ''} ${event.location} ${event.memo}`);
    const same = links.some((part) => {
      const link = part.href === undefined ? null : normalizeUrl(part.href);
      return link !== null && pageKey(link) === key;
    });
    // 何件もあれば、いちばん新しい予定
    if (same && (found === undefined || event.startDate > found.startDate)) found = event;
  }
  return found?.title.trim() ?? serviceName(href);
}
