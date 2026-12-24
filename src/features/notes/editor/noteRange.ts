import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model';
import {
  NodeSelection,
  Plugin,
  Selection,
  TextSelection,
  type SelectionBookmark,
} from '@tiptap/pm/state';
import type { Mappable } from '@tiptap/pm/transform';
import type { EditorView } from '@tiptap/pm/view';
import { Extension, type Editor } from '@tiptap/react';

/** 1 つの塊として扱うもの（写真・PDF とリンクのカード） */
export const CARD_TYPES = new Set(['noteFile', 'noteLink']);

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

/** 本文の外や余白から始めたドラッグ（rangeDrag.ts）で、いま選んでいる範囲 */
export const ownDrags = new WeakMap<EditorView, Selection>();

/** ドラッグで選んでいる間の印（PDF の枠の上でもマウスの動きを受けるため、本文の外側の枠に付ける） */
export function markRangeDrag(view: EditorView, active: boolean): void {
  view.dom.parentElement?.toggleAttribute('data-range-drag', active);
}

/** 選択した範囲の端にカードがあっても、選択から外さない */
export const NoteRange = Extension.create({
  name: 'noteRange',
  addProseMirrorPlugins() {
    return [dragPlugin()];
  },
});

/** マウスの位置に当たる、本文の中の位置。カードの上なら、そのカードまで含む側の端 */
function dragHead(view: EditorView, event: MouseEvent, anchor: number): number | null {
  const card = event.target instanceof Element ? cardPosition(view, event.target) : null;
  if (card !== null) return card < anchor ? card : card + 1;
  return view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
}

/**
 * 文字からカードの上までドラッグしたときに、カードごと選ぶ。
 * ブラウザは編集できない部分（カード）の上で選択を伸ばさず、手前の文字で止めるので、マウスの位置から選ぶ
 */
function dragPlugin(): Plugin {
  // head は、カードなど文字のない所まで伸ばしている間だけ入る（文字の上ではブラウザに任せる）
  let drag: { anchor: number; head: number | null } | null = null;

  const start = (view: EditorView, event: MouseEvent) => {
    drag = null;
    if (event.button !== 0 || event.shiftKey || !(event.target instanceof Element)) return;
    if (cardPosition(view, event.target) !== null) return;
    const anchor = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
    if (anchor === undefined) return;
    const { doc, selection } = view.state;
    // 選んだ部分をつかんで動かすとき
    if (!selection.empty && anchor >= selection.from && anchor <= selection.to) return;
    // 表のマスのドラッグは、表の選び方に任せる
    const $anchor = doc.resolve(anchor);
    for (let depth = $anchor.depth; depth > 0; depth -= 1) {
      if ($anchor.node(depth).type.name === 'table') return;
    }
    drag = { anchor, head: null };
    markRangeDrag(view, true);
  };

  const move = (view: EditorView, event: MouseEvent) => {
    if (drag === null || ownDrags.has(view)) return;
    const { doc, tr } = view.state;
    if ((event.buttons & 1) === 0 || drag.anchor > doc.content.size) {
      drag = null;
      markRangeDrag(view, false);
      return;
    }
    const pos = dragHead(view, event, drag.anchor);
    if (pos === null) return;
    const previous = drag.head;
    const $head = doc.resolve(pos);
    drag.head = $head.parent.inlineContent ? null : pos;
    if (drag.head === previous) return;
    view.dispatch(
      tr.setSelection(
        drag.head === null
          ? TextSelection.between(doc.resolve(drag.anchor), $head)
          : NoteRangeSelection.between(doc, drag.anchor, pos),
      ),
    );
  };

  return new Plugin({
    props: {
      createSelectionBetween: (view, $anchor, $head) => {
        const own = ownDrags.get(view);
        if (own !== undefined && own.$head.doc === $head.doc) return own;
        return drag !== null && drag.head !== null && drag.anchor === $anchor.pos
          ? NoteRangeSelection.between($anchor.doc, drag.anchor, drag.head)
          : rangeWithCards($anchor, $head);
      },
      handleDOMEvents: {
        mousedown: (view, event) => {
          start(view, event);
          return false;
        },
      },
    },
    view: (view) => {
      const onMove = (event: MouseEvent) => {
        move(view, event);
      };
      // 離した直後に選択が読み直されるので、それが済んでから終える
      const onUp = () => {
        const ended = drag;
        if (ended !== null) markRangeDrag(view, false);
        window.setTimeout(() => {
          if (drag === ended) drag = null;
        }, 50);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return {
        destroy: () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        },
      };
    },
  });
}

/** target を含むカードの位置（カードの外なら null） */
function cardPosition(view: EditorView, target: Element): number | null {
  const dom = target.closest('[data-node-view-wrapper]')?.closest('.react-renderer');
  if (!dom || !view.dom.contains(dom)) return null;
  const pos = view.posAtDOM(dom, 0);
  const node = view.state.doc.nodeAt(pos);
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
  const pos = cardPosition(editor.view, event.target);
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
