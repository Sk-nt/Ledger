import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';

const OPEN_CLASS = 'is-open';

function labelToggle(button: Element, isOpen: boolean): void {
  button.setAttribute('aria-label', isOpen ? '閉じる' : '開く');
  button.setAttribute('aria-expanded', String(isOpen));
}

/** ▶ で開く欄（2026-12-24 の依頼）。開いているかは保存せず、ノートを開いたときは閉じておく */
export const NOTE_DETAILS_EXTENSIONS = [
  Details.configure({
    persist: false,
    openClassName: OPEN_CLASS,
    renderToggleButton: ({ element, isOpen }) => {
      labelToggle(element, isOpen);
    },
  }),
  DetailsSummary,
  DetailsContent,
];

/** element を囲む ▶ の欄を、外側も含めてすべて開く（フォーカスは動かさない） */
export function openDetailsAround(element: Element | null): void {
  let details = element?.closest('[data-type="details"]') ?? null;
  while (details !== null) {
    if (!details.classList.contains(OPEN_CLASS)) {
      details.classList.add(OPEN_CLASS);
      const button = details.querySelector(':scope > button');
      if (button !== null) labelToggle(button, true);
      details
        .querySelector(':scope > div > [data-type="detailsContent"]')
        ?.dispatchEvent(new Event('toggleDetailsContent'));
    }
    details = details.parentElement?.closest('[data-type="details"]') ?? null;
  }
}

/** ▶ の欄を置ける場所（箇条書きの途中などでは、箇条書きごと包む） */
const CONTAINERS = new Set(['doc', 'detailsContent', 'tableCell', 'tableHeader', 'blockquote']);

/** カーソルのある所（選んでいればその範囲）を ▶ の欄に入れる。もう中にいれば、欄をやめて元に戻す */
export function toggleNoteDetails(editor: Editor): void {
  if (editor.isActive('details')) {
    editor.chain().focus().unsetDetails().run();
    return;
  }
  const inserted = editor
    .chain()
    .focus()
    .command(({ tr, state, dispatch }) => {
      const { details, detailsSummary, detailsContent } = state.schema.nodes;
      if (!details || !detailsSummary || !detailsContent) return false;
      const { $from, $to } = tr.selection;
      const range = $from.blockRange($to, (node) => CONTAINERS.has(node.type.name));
      if (range === null) return false;
      const blocks: ProseMirrorNode[] = [];
      for (let i = range.startIndex; i < range.endIndex; i += 1) blocks.push(range.parent.child(i));
      if (!detailsContent.validContent(Fragment.from(blocks))) return false;
      if (dispatch) {
        tr.replaceWith(
          range.start,
          range.end,
          details.create(null, [detailsSummary.create(), detailsContent.create(null, blocks)]),
        );
        // 見出しから書き始める
        tr.setSelection(TextSelection.create(tr.doc, range.start + 2));
      }
      return true;
    })
    .run();
  if (!inserted) return;
  const { node } = editor.view.domAtPos(editor.state.selection.from);
  openDetailsAround(node instanceof Element ? node : node.parentElement);
}
