import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { getHTMLFromFragment } from '@tiptap/react';

/** 文字のない塊（写真・リンクのカード・改行）を、文字だけにするとき。リンクはタイトルと URL にする */
function leafText(node: ProseMirrorNode): string {
  if (node.type.name === 'noteLink') {
    const { href, title } = node.attrs as { href: string; title: string };
    return title === '' ? href : `${title} ${href}`;
  }
  return node.type.name === 'hardBreak' ? '\n' : '';
}

/** 選んだ文字（段落ごとに改行） */
export function selectedText(state: EditorState): string {
  const { selection, doc } = state;
  // 表のマスをまとめて選んでいるときは範囲が 1 つとは限らないので、順につなぐ
  return selection.ranges
    .map(({ $from, $to }) => doc.textBetween($from.pos, $to.pos, '\n', leafText).trim())
    .filter((text) => text !== '')
    .join('\n');
}

/** 選んだ部分の HTML（書式つき） */
export function selectedHtml(state: EditorState): string {
  const { selection, schema } = state;
  const { $from, $to } = selection;
  // 1 つの段落の中だけなら、外側の箇条書きや表は付けずに段落だけにする
  if ($from.sameParent($to) && $from.parent.isTextblock) {
    const block = $from.parent.cut($from.parentOffset, $to.parentOffset);
    // ▶ の欄の見出しは単独では置けないので、ふつうの段落にする
    const paragraph = schema.nodes.paragraph;
    const alone =
      block.type.name === 'detailsSummary' && paragraph
        ? paragraph.create(null, block.content)
        : block;
    return getHTMLFromFragment(Fragment.from(alone), schema);
  }
  const { content } = selection.content();
  const table = schema.nodes.table;
  // 表のマスを選ぶと行だけが取り出されるので、表で包み直す
  if (content.firstChild?.type.name === 'tableRow' && table) {
    return getHTMLFromFragment(Fragment.from(table.create(null, content)), schema);
  }
  return getHTMLFromFragment(content, schema);
}
