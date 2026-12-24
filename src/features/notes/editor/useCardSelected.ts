import { useEditorState, type ReactNodeViewProps } from '@tiptap/react';

/**
 * 写真・リンクのカードが選択に入っているか。
 * Tiptap が渡す selected は、カード 1 つだけを選んだときしか true にならないので、まとめて選んだときも含めて調べる
 */
export function useCardSelected({
  editor,
  getPos,
  node,
  selected,
}: Pick<ReactNodeViewProps, 'editor' | 'getPos' | 'node' | 'selected'>): boolean {
  const covered = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const pos = getPos();
      if (pos === undefined) return false;
      const { from, to } = current.state.selection;
      return from <= pos && to >= pos + node.nodeSize;
    },
  });
  return selected || covered;
}
