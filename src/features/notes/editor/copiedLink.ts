import { normalizeUrl } from '../../../domain/linkCard';

/**
 * コピーした内容（HTML）に入っているリンクの、URL とページ名。
 * Edge のアドレスバーやページの中のリンクをコピーすると、URL と一緒に名前も入っている
 */
export function copiedLink(html: string): { href: string; title: string } | null {
  if (html === '') return null;
  const anchor = new DOMParser().parseFromString(html, 'text/html').querySelector('a[href]');
  const href = normalizeUrl(anchor?.getAttribute('href') ?? '');
  const title = (anchor?.textContent ?? '').replace(/\s+/g, ' ').trim();
  // 名前の代わりに URL がそのまま入っているときは使わない
  if (href === null || title === '' || normalizeUrl(title) === href) return null;
  return { href, title };
}
