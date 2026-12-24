import * as Popover from '@radix-ui/react-popover';
import type { Editor } from '@tiptap/react';
import { useRef, useState } from 'react';
import {
  LayoutTemplateIcon as LayoutTemplate,
  PencilSimpleIcon as Pencil,
  PlusIcon as Plus,
  TrashIcon as Trash,
} from '../../../components/icons';
import { fillTemplate, TODAY_MARK } from '../../../domain/noteTemplates';
import type { NoteTemplate } from '../../../domain/types';
import { cx } from '../../../lib/cx';
import { useToday } from '../../../state/clock';
import { useNoteTemplates } from '../../../state/liveData';
import { useRepositories } from '../../../state/repositoriesContext';
import { showToast, UNDO_TOAST_DURATION_MS } from '../../../state/toastStore';
import { reportActionError } from '../../tasks/taskActions';
import { FolderNameDialog } from '../FolderNameDialog';
import { TOOL_BUTTON_CLASS, TOOL_MENU_ITEM_CLASS, TOOL_POPOVER_CLASS } from './toolbarClass';

const ICON_BUTTON_CLASS =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink';

/** テンプレート（2026-12-24 の依頼）。選ぶとカーソルの位置に入る。名前の変更・削除・新しく保存もここから */
export function TemplateButton({
  editor,
  canSave,
  onSave,
}: {
  editor: Editor;
  /** 本文の文字を選んでいるか（選んでいないと保存できない） */
  canSave: boolean;
  /** 選んだ部分を保存する小窓を開く */
  onSave: () => void;
}) {
  const repositories = useRepositories();
  const templates = useNoteTemplates();
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<NoteTemplate | null>(null);
  // 小窓を開くために閉じるときは、本文にフォーカスを戻さない
  const toDialogRef = useRef(false);
  const items = templates.status === 'ready' ? templates.data : [];

  function closeForDialog() {
    toDialogRef.current = true;
    setOpen(false);
  }

  function remove(template: NoteTemplate) {
    repositories.noteTemplates
      .remove(template.id)
      .then(() => {
        showToast({
          message: `テンプレート「${template.name}」を削除しました`,
          durationMs: UNDO_TOAST_DURATION_MS,
          action: {
            label: '元に戻す',
            onAction: () => repositories.noteTemplates.restore(template),
          },
        });
      })
      .catch((error: unknown) => {
        reportActionError(error, 'テンプレートを削除できませんでした。もう一度お試しください');
      });
  }

  return (
    <>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label="テンプレート"
            title="テンプレートを入れる・保存する"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            className={TOOL_BUTTON_CLASS}
          >
            <LayoutTemplate aria-hidden="true" className="size-4" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            collisionPadding={8}
            aria-label="テンプレート"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!toDialogRef.current) editor.commands.focus();
              toDialogRef.current = false;
            }}
            className={cx(TOOL_POPOVER_CLASS, 'w-72')}
          >
            {items.length === 0 ? (
              <p className="px-2 py-2 text-xs leading-relaxed text-ink-muted">
                テンプレートはまだありません。本文の文字を選んで保存すると、ほかのノートでも使えます。
              </p>
            ) : (
              <ul aria-label="テンプレートの一覧" className="max-h-64 overflow-y-auto">
                {items.map((template) => (
                  <li key={template.id} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        editor
                          .chain()
                          .focus()
                          .insertContent(fillTemplate(template.body, today))
                          .run();
                      }}
                      className={cx(TOOL_MENU_ITEM_CLASS, 'min-w-0 flex-1')}
                    >
                      <span className="truncate">{template.name}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`「${template.name}」の名前を変更`}
                      title="名前を変更"
                      onClick={() => {
                        closeForDialog();
                        setRenaming(template);
                      }}
                      className={ICON_BUTTON_CLASS}
                    >
                      <Pencil aria-hidden="true" className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`「${template.name}」を削除`}
                      title="削除"
                      onClick={() => {
                        remove(template);
                      }}
                      className={ICON_BUTTON_CLASS}
                    >
                      <Trash aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-1 border-t border-line pt-1">
              <button
                type="button"
                disabled={!canSave}
                onClick={() => {
                  closeForDialog();
                  onSave();
                }}
                className={TOOL_MENU_ITEM_CLASS}
              >
                <Plus aria-hidden="true" className="size-4 shrink-0" />
                選んだ部分を保存
              </button>
              <p className="px-2 py-1 text-xs leading-relaxed text-ink-muted">
                {`${TODAY_MARK} と書いた所は、入れた日の日付になります`}
              </p>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <FolderNameDialog
        open={renaming !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRenaming(null);
        }}
        title="テンプレートの名前を変更"
        fieldLabel="テンプレート名"
        initialName={renaming?.name ?? ''}
        submitLabel="変更する"
        onSubmit={async (name) => {
          if (renaming !== null) await repositories.noteTemplates.rename(renaming.id, name);
        }}
      />
    </>
  );
}
