import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { Editor } from '@tiptap/react';
import { CARD_TYPES, markRangeDrag, NoteRangeSelection, ownDrags } from './noteRange';

/** これより動かしたら、クリックではなくドラッグとして扱う（px） */
const DRAG_THRESHOLD_PX = 4;
/** 端より外へドラッグしている間の、1 コマごとのスクロールの上限（px） */
const MAX_SCROLL_PX = 24;
/** 本文の外でも、ここから始めたドラッグは範囲選択にしない（それぞれの操作や、文字の選択に使う） */
const IGNORED = 'a, button, input, select, textarea, label, li, aside, [role="search"]';

/** マウスの位置に当たる範囲。文字の上なら from と to は同じ、カードや表ならその全体 */
interface Hit {
  from: number;
  to: number;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** 高さ y にいちばん近い塊を、折りたたみや箇条書きの中までたどって探す */
function hitAt(view: EditorView, x: number, y: number): Hit {
  let container: ProseMirrorNode = view.state.doc;
  let start = 0;
  for (;;) {
    let nearest: { node: ProseMirrorNode; pos: number; rect: DOMRect; distance: number } | null =
      null;
    let pos = start;
    for (const node of container.children) {
      const dom = view.nodeDOM(pos);
      const rect = dom instanceof HTMLElement ? dom.getBoundingClientRect() : null;
      // 閉じた折りたたみの中身など、見えていないものは飛ばす
      if (rect !== null && rect.height > 0) {
        const distance = Math.max(rect.top - y, y - rect.bottom, 0);
        if (nearest === null || distance < nearest.distance) {
          nearest = { node, pos, rect, distance };
        }
      }
      pos += node.nodeSize;
    }
    if (nearest === null) return { from: start, to: start };
    const { node, pos: at, rect } = nearest;
    // 表は、途中で切れないように丸ごと選ぶ
    if (node.isAtom || node.type.name === 'table') return { from: at, to: at + node.nodeSize };
    if (node.isTextblock) {
      const first = at + 1;
      const last = first + node.content.size;
      if (y < rect.top) return { from: first, to: first };
      if (y > rect.bottom) return { from: last, to: last };
      const found = view.posAtCoords({
        left: clamp(x, rect.left + 1, rect.right - 1),
        top: clamp(y, rect.top + 1, rect.bottom - 1),
      });
      const text = clamp(found?.pos ?? first, first, last);
      return { from: text, to: text };
    }
    container = node;
    start = at + 1;
  }
}

/** 折りたたみの中と外にまたがるときは、折りたたみを丸ごと選ぶ */
function wholeDetails(doc: ProseMirrorNode, hit: Hit, other: Hit): Hit {
  const $from = doc.resolve(hit.from);
  for (let depth = 1; depth <= $from.depth; depth += 1) {
    if ($from.node(depth).type.name !== 'details') continue;
    const from = $from.before(depth);
    const to = $from.after(depth);
    if (other.from < from || other.to > to) return { from, to };
  }
  return hit;
}

function selectionOf(doc: ProseMirrorNode, start: Hit, end: Hit): Selection {
  const a = wholeDetails(doc, start, end);
  const b = wholeDetails(doc, end, start);
  const forward = a.from <= b.from;
  const anchor = forward ? a.from : a.to;
  const head = forward ? b.to : b.from;
  const $anchor = doc.resolve(anchor);
  const $head = doc.resolve(head);
  if ($anchor.parent.inlineContent && $head.parent.inlineContent) {
    return TextSelection.create(doc, anchor, head);
  }
  const from = Math.min(anchor, head);
  const node = doc.nodeAt(from);
  if (node && CARD_TYPES.has(node.type.name) && Math.max(anchor, head) === from + node.nodeSize) {
    return NodeSelection.create(doc, from);
  }
  return NoteRangeSelection.between(doc, anchor, head);
}

/** 押し始めた所：本文の外／本文の中の余白／カードの横の空いた所。範囲選択を始めない所なら null */
function originOf(
  view: EditorView,
  scroller: HTMLElement,
  target: Element,
): 'outside' | 'margin' | 'beside-card' | null {
  if (target === view.dom) return 'margin';
  if (view.dom.contains(target)) {
    const card = target.closest('[data-node-view-wrapper]');
    return card !== null && target.closest('[data-card-face]') === null ? 'beside-card' : null;
  }
  // scroller そのものが押されるのは、スクロールバーのとき
  return target === scroller || target.closest(IGNORED) !== null ? null : 'outside';
}

/**
 * 本文の外や余白からのドラッグで、文字・写真・リンクのカードをまとめて選ぶ（2026-12-24 の依頼）。
 * area の中で始めたドラッグを受け、やめる関数を返す
 */
export function listenRangeDrag(
  editor: Editor,
  scroller: HTMLElement,
  area: HTMLElement,
): () => void {
  let stop: (() => void) | null = null;

  const onDown = (event: MouseEvent) => {
    stop?.();
    if (event.button !== 0 || event.shiftKey || event.defaultPrevented) return;
    if (!(event.target instanceof Element)) return;
    const { view } = editor;
    const origin = originOf(view, scroller, event.target);
    if (origin === null) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const hit = (x: number, y: number) => {
      const { top, bottom } = scroller.getBoundingClientRect();
      return hitAt(view, x, clamp(y, top, bottom));
    };
    const start = hit(startX, startY);
    const startDoc = view.state.doc;
    let x = startX;
    let y = startY;
    let frame = 0;
    let dragging = false;

    if (origin !== 'margin') {
      // 本文の外の文字が選ばれないようにする。代わりに、押した所の外にあるフォーカスは自分で外す
      event.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }

    const update = () => {
      const { state } = view;
      const selection = selectionOf(state.doc, start, hit(x, y));
      ownDrags.set(view, selection);
      if (!state.selection.eq(selection)) view.dispatch(state.tr.setSelection(selection));
    };
    // 上下の端より外へ引っぱっている間は、本文をスクロールしながら選ぶ
    const scroll = () => {
      const { top, bottom } = scroller.getBoundingClientRect();
      const over = y > bottom && y > startY ? y - bottom : y < top && y < startY ? y - top : 0;
      if (over !== 0 && view.state.doc === startDoc) {
        const before = scroller.scrollTop;
        scroller.scrollTop += clamp(over, -MAX_SCROLL_PX, MAX_SCROLL_PX);
        if (scroller.scrollTop !== before) update();
      }
      frame = requestAnimationFrame(scroll);
    };
    const end = () => {
      cancelAnimationFrame(frame);
      markRangeDrag(view, false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      stop = null;
      // 離した直後に選択が読み直されるので、それが済んでから終える
      const last = ownDrags.get(view);
      window.setTimeout(() => {
        if (ownDrags.get(view) === last) ownDrags.delete(view);
      }, 50);
    };
    const onMove = (move: MouseEvent) => {
      // 窓の外で離したときや、途中でほかの端末の変更が入ったときはやめる
      if ((move.buttons & 1) === 0 || view.state.doc !== startDoc) {
        end();
        return;
      }
      x = move.clientX;
      y = move.clientY;
      if (!dragging) {
        if (Math.hypot(x - startX, y - startY) < DRAG_THRESHOLD_PX) return;
        dragging = true;
        view.focus();
        markRangeDrag(view, true);
        frame = requestAnimationFrame(scroll);
      }
      update();
    };
    const onUp = () => {
      end();
      if (dragging || origin === 'margin') return;
      // 動かさずに離したとき：カードの横ならそのカードを選び、本文の外なら選択を外す
      const { state } = view;
      if (origin === 'beside-card') {
        view.dispatch(state.tr.setSelection(selectionOf(state.doc, start, start)));
        view.focus();
      } else {
        if (!state.selection.empty) {
          view.dispatch(state.tr.setSelection(Selection.near(state.selection.$head)));
        }
        window.getSelection()?.removeAllRanges();
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    stop = end;
  };

  area.addEventListener('mousedown', onDown, true);
  return () => {
    stop?.();
    area.removeEventListener('mousedown', onDown, true);
  };
}
