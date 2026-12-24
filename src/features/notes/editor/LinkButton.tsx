import * as Popover from '@radix-ui/react-popover';
import { NodeSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';
import { useState } from 'react';
import { LinkIcon } from '../../../components/icons';
import { normalizeUrl } from '../../../domain/linkCard';
import { LinkForm, type LinkValue } from './LinkForm';
import { selectedText } from './selection';
import { LINK_POPOVER_CLASS, TOOL_BUTTON_CLASS } from './toolbarClass';

/** 本文で選んでいる URL（URL でない文字を選んでいるときは空） */
function selectedUrl(editor: Editor): string {
  const text = selectedText(editor.state);
  return normalizeUrl(text) === null ? '' : text.trim();
}

function insertLink(editor: Editor, attrs: LinkValue): void {
  const content = { type: 'noteLink', attrs: { ...attrs } };
  const { selection } = editor.state;
  const chain = editor.chain().focus();
  if (selection instanceof NodeSelection) {
    // 写真やカードを選んでいるときは置き換えず、そのすぐ後ろに入れる
    chain.insertContentAt(selection.to, content).run();
  } else if (selectedUrl(editor) !== '') {
    // 選んだ URL をカードに変える
    chain.deleteSelection().insertContent(content).run();
  } else {
    chain.setTextSelection(selection.to).insertContent(content).run();
  }
}

/** リンクのカードを入れる（2026-12-24 の依頼） */
export function LinkButton({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label="リンクを入れる"
          title="リンクをカードで入れる"
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          className={TOOL_BUTTON_CLASS}
        >
          <LinkIcon aria-hidden="true" className="size-4" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          aria-label="リンクを入れる"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
          className={LINK_POPOVER_CLASS}
        >
          <LinkForm
            initialUrl={selectedUrl(editor)}
            submitLabel="入れる"
            onSubmit={(link) => {
              insertLink(editor, link);
              setOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
