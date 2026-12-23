import type { KeyboardEvent } from 'react';
import { XIcon as X } from '../../components/icons';
import { parseCaptureDate } from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, ID, Task } from '../../domain/types';
import { MAX_TITLE_LENGTH } from '../../domain/validation';
import { useRepositories } from '../../state/repositoriesContext';
import { showUndoToast } from '../../state/toastStore';
import { deleteTaskWithUndo, saveTaskPatch } from '../tasks/taskActions';
import { decideLater, moveToNote } from './captureActions';
import { CaptureCardMenu } from './CaptureCardMenu';

const FIELD_CLASS =
  'block w-full resize-none field-sizing-content bg-transparent text-sm text-ink focus-visible:outline-hidden';

/** Inbox のカード 1 枚。文字はその場で直せ、右上の「…」から 1 枚ずつ整理する */
export function CaptureCard({
  task,
  today,
  onKeep,
  onHide,
  onDone,
}: {
  task: Task;
  today: DateOnly;
  /** 期日が付いても、この画面を開いている間は一覧に残す */
  onKeep: (id: ID) => void;
  /** 一覧から外す（期日の付いたものは、もうふつうのタスクになっている） */
  onHide: (id: ID) => void;
  /** 操作が終わって、入力欄へ戻るとき */
  onDone: () => void;
}) {
  const repositories = useRepositories();

  function saveTitle(field: HTMLTextAreaElement) {
    const title = field.value.replace(/\s*\r?\n\s*/g, ' ').trim();
    if (title === '' || title === task.title) {
      field.value = task.title;
      return;
    }
    // 外した日付が勝手に戻らないよう、書いてある日付が変わったときだけ期日を付け直す
    const dueDate = parseCaptureDate(title, today);
    if (dueDate !== null && dueDate !== parseCaptureDate(task.title, today)) {
      onKeep(task.id);
      saveTaskPatch(repositories, task.id, { title, dueDate, undecidedAt: null });
    } else {
      saveTaskPatch(repositories, task.id, { title });
    }
  }

  function cancelOnEscape(event: KeyboardEvent<HTMLTextAreaElement>, saved: string) {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.currentTarget.value = saved;
    event.currentTarget.blur();
  }

  function later() {
    if (task.dueDate === null) {
      void decideLater(repositories, task);
      return;
    }
    onHide(task.id);
    showUndoToast(`「${task.title}」を${shortDateLabel(task.dueDate)}のタスクにしました`, () => {
      onKeep(task.id);
    });
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl bg-paper-raised p-3 ring-1 ring-line has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-ai">
      <div className="flex items-start gap-2">
        <textarea
          // 保存した中身が変わったら、欄も作り直す
          key={task.title}
          rows={1}
          aria-label="カードのタイトル"
          defaultValue={task.title}
          maxLength={MAX_TITLE_LENGTH}
          onBlur={(event) => {
            saveTitle(event.currentTarget);
          }}
          onKeyDown={(event) => {
            cancelOnEscape(event, task.title);
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className={`${FIELD_CLASS} min-w-0 flex-1 py-1.5 font-medium break-words`}
        />
        <CaptureCardMenu
          title={task.title}
          onLater={later}
          onNote={() => {
            void moveToNote(repositories, task);
          }}
          onTrash={() => {
            void deleteTaskWithUndo(repositories, task);
          }}
          onDone={onDone}
        />
      </div>
      {task.body !== '' && (
        <textarea
          key={task.body}
          rows={1}
          aria-label="カードのメモ"
          defaultValue={task.body}
          onBlur={(event) => {
            const body = event.currentTarget.value.trim();
            if (body !== task.body) saveTaskPatch(repositories, task.id, { body });
          }}
          onKeyDown={(event) => {
            cancelOnEscape(event, task.body);
          }}
          className={`${FIELD_CLASS} max-h-60 leading-relaxed`}
        />
      )}
      {task.dueDate !== null && (
        <button
          type="button"
          aria-label={`${shortDateLabel(task.dueDate)} の期日を外す`}
          title="期日を外す"
          onClick={() => {
            saveTaskPatch(repositories, task.id, {
              dueDate: null,
              undecidedAt: new Date().toISOString(),
            });
            onDone();
          }}
          className="inline-flex min-h-7 items-center gap-1 self-start rounded-md bg-paper-sunken px-2 text-xs text-ink hover:ring-1 hover:ring-line"
        >
          {shortDateLabel(task.dueDate)}
          <X aria-hidden="true" className="size-3" />
        </button>
      )}
    </li>
  );
}
