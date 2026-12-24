import { Node, ReactNodeViewRenderer } from '@tiptap/react';
import { normalizeUrl } from '../../../domain/linkCard';
import { NoteLinkView } from './NoteLinkView';

/**
 * 本文の中のリンクのカード（2026-12-24 の依頼）。HTML には
 * <div data-note-link="URL"><a href="URL">タイトル</a></div> と残す（一覧の書き出しと検索にタイトルが出る）
 */
export const NoteLinkNode = Node.create({
  name: 'noteLink',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      href: { default: '', rendered: false },
      title: { default: '', rendered: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-note-link]',
        getAttrs: (element) => {
          // 貼り付けた HTML から、http・https のほかのリンクが入らないようにする
          const href = normalizeUrl(element.getAttribute('data-note-link') ?? '');
          return href === null ? false : { href, title: element.textContent.trim() };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const { href, title } = node.attrs as { href: string; title: string };
    return [
      'div',
      { 'data-note-link': href },
      ['a', { href, target: '_blank', rel: 'noopener noreferrer' }, title],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(NoteLinkView, {
      // リンクとボタンを押したときは、ブラウザに任せる（本文のリンクの処理と二重に開かないように）
      stopEvent: ({ event }) =>
        event.target instanceof Element &&
        event.target.closest('a, button') !== null &&
        !event.type.startsWith('drag') &&
        event.type !== 'drop',
    });
  },
});
