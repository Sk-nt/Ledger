import { Highlight } from '@tiptap/extension-highlight';

const YELLOW = 'var(--mark-yellow)';

/** 蛍光ペンの色。文字色と同じく CSS 変数で保存し、ダークモードでは暗い色に差し替える */
export const HIGHLIGHT_COLORS: { name: string; value: string | null }[] = [
  { name: 'なし', value: null },
  { name: '黄', value: YELLOW },
  { name: '緑', value: 'var(--mark-green)' },
  { name: '青', value: 'var(--mark-blue)' },
  { name: 'ピンク', value: 'var(--mark-pink)' },
];

export const NoteHighlight = Highlight.extend({
  addKeyboardShortcuts() {
    return {
      'Mod-Shift-h': () => this.editor.commands.toggleHighlight({ color: YELLOW }),
    };
  },
}).configure({ multicolor: true });
