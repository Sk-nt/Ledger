import type { Editor } from '@tiptap/react';
import { selectedHtml, selectedText } from './selection';

/** 選んだ部分を、書式つきでクリップボードに入れる（右クリックのメニューから） */
export async function copySelection(editor: Editor): Promise<void> {
  const html = selectedHtml(editor.state);
  const text = selectedText(editor.state);
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    }),
  ]);
}
