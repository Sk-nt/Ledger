import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model';
import {
  NodeSelection,
  Plugin,
  Selection,
  TextSelection,
  type SelectionBookmark,
} from '@tiptap/pm/state';
import type { Mappable } from '@tiptap/pm/transform';
import { Extension, type Editor } from '@tiptap/react';

/** 1 つの塊として扱うもの（写真・PDF とリンクのカード） */
const CARD_TYPES = new Set(['noteFile', 'noteLink']);

/**
 * 文字と、写真・リンクのカードをまとめた選択（2026-12-24 の依頼）。
 * ふつうの文字の選択は両端が文字のある所に限られ、カードで終わると手前の文字まで縮むので、カードの端も使えるようにする
 */
export class NoteRangeSelection extends Selection {
  static between(doc: ProseMirrorNode, anchor: number, head: number): Selection {
    const $head = doc.resolve(head);
    if (anchor === head) return Selection.near($head);
    return new NoteRangeSelection(doc.resolve(anchor), $head);
  }

  static override fromJSON(
    doc: ProseMirrorNode,
    json: { anchor: number; head: number },
  ): Selection {
    return NoteRangeSelection.between(doc, json.anchor, json.head);
  }

  override map(doc: ProseMirrorNode, mapping: Mappable): Selection {
    return NoteRangeSelection.between(doc, mapping.map(this.anchor), mapping.map(this.head));
  }

  override eq(other: Selection): boolean {
    return (
      other instanceof NoteRangeSelection &&
      other.anchor === this.anchor &&
      other.head === this.head
    );
  }

  override toJSON(): { type: string; anchor: number; head: number } {
    return { type: 'noteRange', anchor: this.anchor, head: this.head };
  }

  override getBookmark(): SelectionBookmark {
    return bookmark(this.anchor, this.head);
  }
}
Selection.jsonID('noteRange', NoteRangeSelection);

/** 元に戻す・やり直すときに、選択を戻すための控え */
function bookmark(anchor: number, head: number): SelectionBookmark {
  return {
    map: (mapping) => bookmark(mapping.map(anchor), mapping.map(head)),
    resolve: (doc) => NoteRangeSelection.between(doc, anchor, head),
  };
}

/** 文字の選択に縮めると、範囲の中のカードが外れてしまうときだけ、カードも含む選択を返す */
function rangeWithCards($anchor: ResolvedPos, $head: ResolvedPos): Selection | null {
  const from = Math.min($anchor.pos, $head.pos);
  const to = Math.max($anchor.pos, $head.pos);
  if (from === to) return null;
  const doc = $anchor.doc;
  const text = TextSelection.between($anchor, $head);
  let result: Selection | null = null;
  doc.nodesBetween(from, to, (node, pos) => {
    const end = pos + node.nodeSize;
    if (!CARD_TYPES.has(node.type.name) || pos < from || end > to) return;
    if (pos === from && end === to) result = NodeSelection.create(doc, pos);
    else if (pos < text.from || end > text.to) {
      result = NoteRangeSelection.between(doc, $anchor.pos, $head.pos);
    }
  });
  return result;
}

/** ドラッグなどで選んだ範囲の端にカードがあっても、選択から外さない */
export const NoteRange = Extension.create({
  name: 'noteRange',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          createSelectionBetween: (_view, $anchor, $head) => rangeWithCards($anchor, $head),
        },
      }),
    ];
  },
});

/** target を含むカードの位置（カードの外なら null） */
function cardPosition(editor: Editor, target: Element): number | null {
  const dom = target.closest('[data-node-view-wrapper]')?.closest('.react-renderer');
  if (!dom || !editor.view.dom.contains(dom)) return null;
  const pos = editor.view.posAtDOM(dom, 0);
  const node = editor.state.doc.nodeAt(pos);
  return node !== null && CARD_TYPES.has(node.type.name) ? pos : null;
}

/**
 * カードの上でマウスを押したときの選び方。処理したら true。
 * 右ボタンはそのカードを選び（まとめて選んでいる中なら、そのまま）、Shift＋クリックは今の選択をカードまで広げる
 */
export function selectCardByMouse(editor: Editor, event: MouseEvent): boolean {
  if (!(event.target instanceof Element)) return false;
  const extending = event.button === 0 && event.shiftKey;
  if (event.button !== 2 && !extending) return false;
  const pos = cardPosition(editor, event.target);
  if (pos === null) return false;
  const { doc, selection, tr } = editor.state;
  const end = pos + 1;
  if (extending) {
    const before = pos < selection.from;
    editor.view.dispatch(
      tr.setSelection(
        NoteRangeSelection.between(
          doc,
          before ? selection.to : selection.from,
          before ? pos : Math.max(end, selection.to),
        ),
      ),
    );
  } else if (selection.from > pos || selection.to < end) {
    editor.view.dispatch(tr.setSelection(NodeSelection.create(doc, pos)));
  }
  editor.view.focus();
  return true;
}

/** 選んでいるのがリンクのカード 1 つだけなら、その URL */
export function selectedLinkHref(editor: Editor): string | null {
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'noteLink') return null;
  return (selection.node.attrs as { href: string }).href;
}
