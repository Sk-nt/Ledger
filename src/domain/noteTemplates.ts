import type { DateOnly } from './types';

/** テンプレートの本文に書いておくと、入れた日の日付に変わる印 */
export const TODAY_MARK = '{今日}';

/** 2026-12-24 → 2026年12月24日 */
function longDate(date: DateOnly): string {
  const [year = '', month = '', day = ''] = date.split('-');
  return `${year}年${String(Number(month))}月${String(Number(day))}日`;
}

/** ノートに入れるときに、{今日}（全角のかっこでもよい）をその日の日付に変える */
export function fillTemplate(body: string, today: DateOnly): string {
  return body.replace(/[{｛]今日[}｝]/g, longDate(today));
}

/**
 * テンプレートとして保存する HTML。写真・PDF は元のノートに属していて、
 * そのノートを消すと見られなくなるので、テンプレートには入れない
 */
export function templateBody(html: string): string {
  return html.replace(/<figure\b[^>]*data-note-file[^>]*><\/figure>/g, '');
}

/** 名前の欄に入れておく文字（選んだ文字の 1 行目。長ければ切る） */
export function suggestTemplateName(text: string): string {
  const first = text.split('\n').find((line) => line.trim() !== '') ?? '';
  return first.trim().slice(0, 40);
}
