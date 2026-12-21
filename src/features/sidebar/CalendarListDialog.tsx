import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState, type SubmitEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { MAIN_LIST_ID } from '../../domain/calendarLists';
import { isDomainError } from '../../domain/errors';
import { COLOR_TOKENS, type CalendarList, type ColorToken } from '../../domain/types';
import { COLOR_STYLES } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { useRepositories } from '../../state/repositoriesContext';

/** カレンダーのリストを作る・変える小窓。list が null なら新しく作る */
export function CalendarListDialog({
  open,
  onOpenChange,
  list,
  initialColor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list: CalendarList | null;
  /** 新しく作るときの色 */
  initialColor: ColorToken;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[15vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-xl bg-paper p-5 shadow-2xl ring-1 ring-line focus:outline-none sm:p-6"
        >
          <Dialog.Title className="mb-3 text-base font-medium text-ink">
            {list === null ? 'カレンダーリストを作成' : 'カレンダーリストを編集'}
          </Dialog.Title>
          {open && (
            <ListForm
              list={list}
              initialColor={initialColor}
              onDone={() => {
                onOpenChange(false);
              }}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ListForm({
  list,
  initialColor,
  onDone,
}: {
  list: CalendarList | null;
  initialColor: ColorToken;
  onDone: () => void;
}) {
  const repositories = useRepositories();
  const ids = useId();
  const [name, setName] = useState(list?.name ?? '');
  const [color, setColor] = useState<ColorToken>(list?.color ?? initialColor);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  // 削除は 2 回押す（1 回目で確かめる文に変わる）
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setRunning(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (caught: unknown) {
      setError(
        isDomainError(caught) ? caught.message : '保存できませんでした。もう一度お試しください',
      );
      setRunning(false);
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(() =>
      list === null
        ? repositories.calendarLists.create({ name, color })
        : repositories.calendarLists.update(list.id, { name, color }),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <label className="block">
        <span className="mb-2 block text-sm text-ink">カレンダーリスト名</span>
        <input
          value={name}
          autoFocus
          autoComplete="off"
          onChange={(event) => {
            setName(event.target.value);
          }}
          className="min-h-9 w-full rounded-md border border-line bg-paper-raised px-3 text-sm text-ink"
        />
      </label>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm text-ink">色</legend>
        <div className="flex flex-wrap gap-2">
          {COLOR_TOKENS.map((token) => (
            <label key={token} className="cursor-pointer" title={COLOR_STYLES[token].label}>
              <input
                type="radio"
                name={`${ids}-color`}
                value={token}
                checked={color === token}
                onChange={() => {
                  setColor(token);
                }}
                aria-label={COLOR_STYLES[token].label}
                className="peer sr-only"
              />
              <span
                className={cx(
                  'block size-6 rounded-full ring-1 ring-line ring-offset-2 ring-offset-paper peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:outline-2 peer-focus-visible:outline-ai',
                  COLOR_STYLES[token].bar,
                )}
              />
            </label>
          ))}
        </div>
      </fieldset>

      {error !== null && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {list !== null && list.id !== MAIN_LIST_ID && (
          <Button
            variant={confirmDelete ? 'danger' : 'secondary'}
            className="mr-auto"
            disabled={running}
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              void run(() => repositories.calendarLists.remove(list.id));
            }}
          >
            {confirmDelete ? '削除する（予定はメインへ）' : 'カレンダーリストを削除'}
          </Button>
        )}
        <Dialog.Close asChild>
          <Button variant="ghost">キャンセル</Button>
        </Dialog.Close>
        <Button type="submit" variant="primary" disabled={running}>
          {list === null ? '作成' : '保存'}
        </Button>
      </div>
    </form>
  );
}
