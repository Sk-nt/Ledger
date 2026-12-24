import { describe, expect, it } from 'vitest';
import { fillTemplate, suggestTemplateName, templateBody } from './noteTemplates';

describe('fillTemplate', () => {
  it('{今日} を入れた日の日付に変える（全角のかっこも）', () => {
    expect(fillTemplate('<p>{今日} 議事録 ｛今日｝</p>', '2026-01-05')).toBe(
      '<p>2026年1月5日 議事録 2026年1月5日</p>',
    );
  });

  it('ほかのかっこはそのまま', () => {
    expect(fillTemplate('<p>{明日}</p>', '2026-01-05')).toBe('<p>{明日}</p>');
  });
});

describe('templateBody', () => {
  it('写真・PDF を外し、文字は残す', () => {
    expect(
      templateBody('<p>前</p><figure data-note-file="a" data-kind="image"></figure><p>後</p>'),
    ).toBe('<p>前</p><p>後</p>');
  });
});

describe('suggestTemplateName', () => {
  it('はじめの空でない行を使う', () => {
    expect(suggestTemplateName('\n  月次の締め  \n手順')).toBe('月次の締め');
    expect(suggestTemplateName('')).toBe('');
  });
});
