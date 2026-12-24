import * as Popover from '@radix-ui/react-popover';
import type { Editor } from '@tiptap/react';
import { useState } from 'react';
import { HighlighterIcon as Highlighter } from '../../../components/icons';
import { cx } from '../../../lib/cx';
import { HIGHLIGHT_COLORS } from './highlight';
import { TOOL_BUTTON_CLASS, TOOL_POPOVER_CLASS } from './toolbarClass';

/** 蛍光ペン（2026-12-24 の依頼）。色を選ぶと、選んだ文字の後ろに敷く */
export function HighlightButton({ editor, current }: { editor: Editor; current: string | null }) {
  const [open, setOpen] = useState(false);
  const currentName = HIGHLIGHT_COLORS.find((color) => color.value === current)?.name ?? 'なし';

  function apply(value: string | null) {
    setOpen(false);
    const chain = editor.chain().focus();
    if (value === null) chain.unsetHighlight().run();
    else chain.setHighlight({ color: value }).run();
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`蛍光ペン（今は${currentName}）`}
          title="蛍光ペン（Ctrl+Shift+H で黄色）"
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          className={TOOL_BUTTON_CLASS}
          style={current === null ? undefined : { backgroundColor: current }}
        >
          <Highlighter aria-hidden="true" className="size-4" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label="蛍光ペン"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
          className={cx(TOOL_POPOVER_CLASS, 'flex gap-1 p-2')}
        >
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color.name}
              type="button"
              aria-pressed={color.value === current}
              onClick={() => {
                apply(color.value);
              }}
              className={cx(
                'min-h-8 rounded-md px-2.5 text-xs text-ink',
                color.value === null && 'border border-line hover:bg-paper-sunken',
                color.value === current && 'ring-1 ring-ai',
              )}
              style={color.value === null ? undefined : { backgroundColor: color.value }}
            >
              {color.name}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
