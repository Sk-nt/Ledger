import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { XIcon as X } from '../../components/icons';
import { Button } from '../../components/ui/Button';
import {
  EDIT_DIALOG_CLASS,
  EDIT_DIALOG_FOOTER_CLASS,
  EDIT_DIALOG_NAME_INPUT_CLASS,
} from '../../components/ui/dialogClasses';
import { parseCaptureDate } from '../../domain/capture';
import { isDomainError } from '../../domain/errors';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, Task } from '../../domain/types';
import { MAX_TITLE_LENGTH } from '../../domain/validation';
import { cx } from '../../lib/cx';
import { useRepositories } from '../../state/repositoriesContext';
import { showUndoToast } from '../../state/toastStore';
import { MemoField } from '../tasks/detail/MemoField';
import { captureCardId, undecidedPatch } from './captureActions';

function EditForm({
  task,
  today,
  onDirtyChange,
  onDated,
  onClose,
}: {
  task: Task;
  today: DateOnly;
  onDirtyChange: (dirty: boolean) => void;
  /** 期日が付いて、一覧から消える */
  onDated: () => void;
  onClose: () => void;
}) {
  const repositories = useRepositories();
  const errorId = useId();
  const [title, setTitle] = useState(task.title);
  const [body, setBody] = useState(task.body);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const canSubmit = title.trim() !== '' && !saving;

  async function save() {
    const nextTitle = title.trim();
    // 外した日付が勝手に戻らないよう、書いてある日付が変わったときだけ期日を付け直す
    const dueDate = parseCaptureDate(nextTitle, today);
    const dated = dueDate !== null && dueDate !== parseCaptureDate(task.title, today);
    setSaving(true);
    try {
      await repositories.tasks.update(task.id, {
        title: nextTitle,
        body: body.trim(),
        ...(dated ? { dueDate, undecidedAt: null } : {}),
      });
      if (dated) {
        onDated();
        // 期日が付くとこの一覧から消えるので、どこへ行ったかを知らせる
        showUndoToast(
          `「${nextTitle}」を${shortDateLabel(dueDate)}のタスクにしました`,
          async () => {
            await repositories.tasks.update(task.id, {
              title: task.title,
              body: task.body,
              ...undecidedPatch(task),
            });
          },
        );
      }
      onClose();
    } catch (caught: unknown) {
      console.error(caught);
      setError(
        isDomainError(caught) ? caught.message : '保存できませんでした。もう一度お試しください',
      );
      setSaving(false);
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSubmit) void save();
  }

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={(event) => {
        // メモの中からも Ctrl（⌘）＋Enter で保存できる（タスクの編集と同じ）
        if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        if (canSubmit) void save();
      }}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-0.5">
        <input
          data-autofocus
          aria-label="タイトル"
          placeholder="タイトルを追加"
          autoComplete="off"
          aria-required="true"
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : errorId}
          maxLength={MAX_TITLE_LENGTH}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            onDirtyChange(true);
          }}
          className={EDIT_DIALOG_NAME_INPUT_CLASS}
        />
        {error !== null && (
          <p id={errorId} role="alert" className="text-sm text-red-800">
            {error}
          </p>
        )}
        <MemoField
          value={body}
          onChange={(value) => {
            setBody(value);
            onDirtyChange(true);
          }}
        />
      </div>
      <div className={`${EDIT_DIALOG_FOOTER_CLASS} justify-end`}>
        <Dialog.Close asChild>
          <Button variant="ghost">キャンセル</Button>
        </Dialog.Close>
        <Button type="submit" variant="primary" disabled={!canSubmit}>
          保存
        </Button>
      </div>
    </form>
  );
}

/** Inbox に書いたものを編集する窓（タイトルとメモ）。形はタスクを追加する窓にそろえる（2026-12-23 の依頼） */
export function CaptureEditDialog({
  task,
  today,
  onDone,
  onClose,
}: {
  /** 編集するもの（なければ閉じている） */
  task: Task | undefined;
  today: DateOnly;
  /** 戻る行が見えていないとき（畳まれている・一覧から消えた）に、入力欄へ戻る */
  onDone: () => void;
  onClose: () => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(false);
  const cardRef = useRef<string | null>(null);
  // 窓を開いたまま次のものに替わることもある（検索から選んだとき）ので、1 件ごとに始めから数える
  const taskId = task?.id;
  useEffect(() => {
    if (taskId === undefined) return;
    dirtyRef.current = false;
    cardRef.current = captureCardId(taskId);
  }, [taskId]);
  return (
    <Dialog.Root
      open={task !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="animate-scrim-in fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const input = contentRef.current?.querySelector<HTMLInputElement>('[data-autofocus]');
            input?.focus();
            input?.setSelectionRange(input.value.length, input.value.length);
          }}
          // 書きかけのときは、窓の外を押しても閉じない
          onPointerDownOutside={(event) => {
            if (dirtyRef.current) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const card = cardRef.current === null ? null : document.getElementById(cardRef.current);
            if (card === null) onDone();
            else card.focus();
          }}
          // タスク・予定の小窓と同じ出し方（2026-12-24 の依頼）
          className={cx(EDIT_DIALOG_CLASS, 'animate-dialog-in')}
        >
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-base font-medium text-ink">Inbox を編集</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" aria-label="閉じる" className="px-2">
                <X aria-hidden="true" className="size-4" />
              </Button>
            </Dialog.Close>
          </div>
          {task !== undefined && (
            <EditForm
              key={task.id}
              task={task}
              today={today}
              onDirtyChange={(dirty) => {
                dirtyRef.current = dirty;
              }}
              onDated={() => {
                cardRef.current = null;
              }}
              onClose={onClose}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
