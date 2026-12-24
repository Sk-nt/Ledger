import * as Popover from '@radix-ui/react-popover';
import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react';
import { useState } from 'react';
import { LinkIcon, PencilSimpleIcon as Pencil } from '../../../components/icons';
import { shortUrl } from '../../../domain/linkCard';
import { cx } from '../../../lib/cx';
import { LinkForm } from './LinkForm';
import { LINK_POPOVER_CLASS } from './toolbarClass';
import { useCardSelected } from './useCardSelected';

/** 横長のカード（本文の幅いっぱいには広げない）：上にタイトル、下に短い URL。押すと別のタブで開く。右の鉛筆で直す・消す */
export function NoteLinkView(props: ReactNodeViewProps) {
  const { node, editor, updateAttributes, deleteNode } = props;
  const selected = useCardSelected(props);
  const { href, title } = node.attrs as { href: string; title: string };
  const [open, setOpen] = useState(false);
  const name = title === '' ? shortUrl(href) : title;

  return (
    <NodeViewWrapper data-drag-handle contentEditable={false} className="my-3">
      <div
        data-card-face=""
        className={cx(
          'flex w-full max-w-sm items-center rounded-lg border border-line bg-paper-raised hover:bg-paper-sunken',
          selected && 'ring-2 ring-ai ring-offset-2 ring-offset-paper-raised',
        )}
      >
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          // Shift＋クリックは、まとめて選ぶ操作に使う
          onClick={(event) => {
            if (event.shiftKey) event.preventDefault();
          }}
          title={href}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-4 py-2.5 no-underline"
        >
          <LinkIcon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{name}</span>
            <span className="block truncate text-xs text-ink-muted">{shortUrl(href)}</span>
          </span>
        </a>
        {editor.isEditable && (
          <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label={`リンク「${name}」を編集`}
                title="リンクを編集"
                data-link-edit=""
                className="mr-2 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper hover:text-ink"
              >
                <Pencil aria-hidden="true" className="size-4" />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={6}
                collisionPadding={8}
                aria-label="リンクを編集"
                // 本文の右クリックのメニューを、欄の中では出さない
                onContextMenu={(event) => {
                  event.stopPropagation();
                }}
                className={LINK_POPOVER_CLASS}
              >
                <LinkForm
                  initialUrl={href}
                  initialTitle={title}
                  submitLabel="保存する"
                  onSubmit={(link) => {
                    setOpen(false);
                    updateAttributes({ ...link });
                  }}
                  onRemove={() => {
                    setOpen(false);
                    deleteNode();
                    editor.commands.focus();
                  }}
                />
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
    </NodeViewWrapper>
  );
}
