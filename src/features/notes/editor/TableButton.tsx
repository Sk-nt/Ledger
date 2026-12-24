import * as Popover from '@radix-ui/react-popover';
import type { Editor } from '@tiptap/react';
import { useState } from 'react';
import { TableIcon } from '../../../components/icons';
import { cx } from '../../../lib/cx';
import { ActionButton } from './ToolbarParts';
import { TOOL_BUTTON_CLASS, TOOL_MENU_ITEM_CLASS, TOOL_POPOVER_CLASS } from './toolbarClass';

const TABLE_ACTIONS: { label: string; run: (editor: Editor) => void }[] = [
  { label: '上に行を追加', run: (e) => e.chain().focus().addRowBefore().run() },
  { label: '下に行を追加', run: (e) => e.chain().focus().addRowAfter().run() },
  { label: '左に列を追加', run: (e) => e.chain().focus().addColumnBefore().run() },
  { label: '右に列を追加', run: (e) => e.chain().focus().addColumnAfter().run() },
  { label: '行を削除', run: (e) => e.chain().focus().deleteRow().run() },
  { label: '列を削除', run: (e) => e.chain().focus().deleteColumn().run() },
  { label: '表を削除', run: (e) => e.chain().focus().deleteTable().run() },
];

/** 表（2026-12-24 の依頼）。表の外では 3 行 × 3 列の表を入れ、表の中では行・列の操作を出す */
export function TableButton({ editor, inTable }: { editor: Editor; inTable: boolean }) {
  const [open, setOpen] = useState(false);

  if (!inTable) {
    return (
      <ActionButton
        label="表を入れる"
        title="表を入れる（Excel からの貼り付けもできます）"
        onPress={() => {
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        }}
      >
        <TableIcon aria-hidden="true" className="size-4" />
      </ActionButton>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label="表の操作"
          title="表の行・列を変える"
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          className={cx(TOOL_BUTTON_CLASS, 'bg-ai-soft text-ai')}
        >
          <TableIcon aria-hidden="true" className="size-4" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label="表の操作"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
          className={cx(TOOL_POPOVER_CLASS, 'w-44')}
        >
          {TABLE_ACTIONS.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={() => {
                setOpen(false);
                action.run(editor);
              }}
              className={cx(TOOL_MENU_ITEM_CLASS, action.label === '表を削除' && 'text-red-700')}
            >
              {action.label}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
