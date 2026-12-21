import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState, type SubmitEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { isDomainError } from '../../domain/errors';
import type { ProjectInput } from '../../data/repositories';
import { ColorPicker } from '../../components/ColorPicker';
import { EDIT_DIALOG_NAME_INPUT_CLASS } from '../../components/ui/dialogClasses';
import { isCustomColor } from '../../lib/colors';
import { ProjectIconPicker } from './ProjectIconPicker';

interface ProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial: ProjectInput;
  submitLabel: string;
  /** 保存する。失敗したら例外を投げる（ダイアログにエラーを表示する） */
  onSubmit: (input: ProjectInput) => Promise<void>;
}

function ProjectForm({
  initial,
  submitLabel,
  onSubmit,
}: Pick<ProjectDialogProps, 'initial' | 'submitLabel' | 'onSubmit'>) {
  const nameId = useId();
  const errorId = useId();
  const [name, setName] = useState(initial.name);
  const [icon, setIcon] = useState(initial.icon);
  const [color, setColor] = useState(initial.color);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (trimmed === '') {
      setError('名前を入力してください');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ name: trimmed, icon, color });
    } catch (caught: unknown) {
      setError(
        isDomainError(caught) ? caught.message : '保存できませんでした。もう一度お試しください',
      );
      setSaving(false);
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void save();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={nameId} className="sr-only">
          プロジェクトの名前
        </label>
        {/* タスクと同じ形：色の丸・アイコン・下線だけの名前の欄（2026-12-21 の依頼） */}
        <div className="flex items-end gap-1">
          <ColorPicker
            value={color}
            autoColor={color}
            allowCustom={false}
            onChange={(value) => {
              if (!isCustomColor(value)) setColor(value);
            }}
          />
          <ProjectIconPicker icon={icon} color={color} onChange={setIcon} />
          <input
            id={nameId}
            value={name}
            autoFocus
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : errorId}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            placeholder="プロジェクト名を追加"
            className={EDIT_DIALOG_NAME_INPUT_CLASS}
          />
        </div>
        {error !== null && (
          <p id={errorId} role="alert" className="text-sm text-red-800">
            {error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Dialog.Close asChild>
          <Button variant="ghost">キャンセル</Button>
        </Dialog.Close>
        <Button type="submit" variant="primary" disabled={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** プロジェクトの作成・編集ダイアログ（名前・アイコン・色） */
export function ProjectDialog({ open, onOpenChange, title, ...form }: ProjectDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[15vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl bg-paper p-5 shadow-2xl ring-1 ring-line focus:outline-none sm:p-6"
        >
          <Dialog.Title className="mb-4 text-base font-medium text-ink">{title}</Dialog.Title>
          {open && <ProjectForm {...form} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
