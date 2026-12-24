import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Extension, type Editor } from '@tiptap/react';
import { findText } from '../../../domain/textSearch';
import { openDetailsAround } from './noteDetails';

/** 見つかった場所（本文の中の位置） */
interface Match {
  from: number;
  to: number;
}

interface NoteSearchState {
  query: string;
  /** いま見ている場所（matches の何番目か） */
  index: number;
  matches: Match[];
  decorations: DecorationSet;
}

const searchKey = new PluginKey<NoteSearchState>('noteSearch');
const CURRENT_CLASS = 'note-search-current';

/** 段落ごとに探す（太字などで分かれた文字もつないで探せる） */
function findMatches(doc: ProseMirrorNode, query: string): Match[] {
  const matches: Match[] = [];
  if (query.trim() === '') return matches;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // 文字でないもの（改行など）は 1 文字に置き換え、位置がずれないようにする
    const text = node.textBetween(0, node.content.size, undefined, '\ufffc');
    for (const { start, end } of findText(text, query)) {
      matches.push({ from: pos + 1 + start, to: pos + 1 + end });
    }
    return false;
  });
  return matches;
}

function buildState(doc: ProseMirrorNode, query: string, index: number): NoteSearchState {
  const matches = findMatches(doc, query);
  const current = matches.length === 0 ? 0 : Math.min(Math.max(index, 0), matches.length - 1);
  const decorations = DecorationSet.create(
    doc,
    matches.map((match, i) =>
      Decoration.inline(match.from, match.to, {
        class: i === current ? `note-search-match ${CURRENT_CLASS}` : 'note-search-match',
      }),
    ),
  );
  return { query, index: current, matches, decorations };
}

const EMPTY: NoteSearchState = {
  query: '',
  index: 0,
  matches: [],
  decorations: DecorationSet.empty,
};

/** ノートの中の検索（2026-12-24 の依頼）。見つけた文字に色を敷くだけで、本文は変えない */
export const NoteSearch = Extension.create({
  name: 'noteSearch',
  addProseMirrorPlugins() {
    return [
      new Plugin<NoteSearchState>({
        key: searchKey,
        state: {
          init: () => EMPTY,
          apply(tr, previous) {
            const next = tr.getMeta(searchKey) as { query: string; index: number } | undefined;
            if (next !== undefined) return buildState(tr.doc, next.query, next.index);
            if (!tr.docChanged || previous.query === '') return previous;
            return buildState(tr.doc, previous.query, previous.index);
          },
        },
        props: {
          decorations: (state) => searchKey.getState(state)?.decorations,
        },
      }),
    ];
  },
});

function search(editor: Editor, query: string, index: number): void {
  editor.view.dispatch(editor.state.tr.setMeta(searchKey, { query, index }));
  const current = editor.view.dom.querySelector(`.${CURRENT_CLASS}`);
  if (current === null) return;
  // 閉じている ▶ の欄の中で見つかったら、開いて見せる
  openDetailsAround(current);
  current.scrollIntoView({ block: 'center' });
}

export function setNoteSearch(editor: Editor, query: string): void {
  search(editor, query, 0);
}

/** 次（1）・前（-1）へ。端まで行ったら反対の端へ戻る */
export function moveNoteSearch(editor: Editor, step: 1 | -1): void {
  const state = searchKey.getState(editor.state);
  if (state === undefined || state.matches.length === 0) return;
  const count = state.matches.length;
  search(editor, state.query, (state.index + step + count) % count);
}

export function noteSearchPosition(state: EditorState): { count: number; index: number } {
  const current = searchKey.getState(state);
  return { count: current?.matches.length ?? 0, index: current?.index ?? 0 };
}
