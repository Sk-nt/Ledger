import type { MouseEvent } from 'react';
import { ClockIcon as Clock, PencilLineIcon as Pencil, XIcon as X } from '../../components/icons';
import { addedLabel } from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, ID, Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { useRepositories } from '../../state/repositoriesContext';
import { showUndoToast } from '../../state/toastStore';
import { deleteTaskWithUndo, saveTaskPatch } from '../tasks/taskActions';
import { captureCardId, decideDate, decideLater, moveToNote } from './captureActions';
import { CaptureCardMenu } from './CaptureCardMenu';

/**
 * Inbox のカード 1 枚（見るだけ。直すのは編集の窓で）。大きさは「題名 1 行＋メモ 2 行」で固定する。
 * クリックで選び、ダブルクリックか鉛筆で編集、右上の「…」で整理する
 */
export function CaptureCard({
  task,
  today,
  selected,
  onSelect,
  onEdit,
  onKeep,
  onHide,
  onDone,
}: {
  task: Task;
  today: DateOnly;
  selected: boolean;
  onSelect: (event: MouseEvent) => void;
  onEdit: () => void;
  /** 期日が付いても、この画面を開いている間は一覧に残す */
  onKeep: (id: ID) => void;
  /** 一覧から外す（期日の付いたものは、もうふつうのタスクになっている） */
  onHide: (id: ID) => void;
  /** 操作が終わって、入力欄へ戻るとき */
  onDone: () => void;
}) {
  const repositories = useRepositories();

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
    <li
      data-capture-card
      className={cx(
        'relative flex min-w-0 flex-col select-none rounded-xl p-3 ring-1 has-[[data-card-title]:focus-visible]:ring-2 has-[[data-card-title]:focus-visible]:ring-ai',
        selected ? 'bg-ai-soft ring-ai' : 'bg-paper-raised ring-line',
      )}
    >
      <div className="flex items-center gap-0.5">
        {/* 題名のボタンを見えない面でカード全体に広げ、どこを押しても選べるようにする */}
        <button
          type="button"
          id={captureCardId(task.id)}
          data-card-title
          aria-pressed={selected}
          title={task.title}
          onClick={onSelect}
          onDoubleClick={(event) => {
            // 続けて選んでいる途中（Ctrl・Shift）では開かない
            if (!event.ctrlKey && !event.metaKey && !event.shiftKey) onEdit();
          }}
          className="min-h-8 min-w-0 flex-1 cursor-default truncate text-left text-base font-bold text-ink after:absolute after:inset-0 after:rounded-xl focus-visible:outline-hidden"
        >
          {task.title}
        </button>
        <button
          type="button"
          aria-label={`「${task.title}」を編集`}
          title="編集"
          onClick={onEdit}
          className="relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink"
        >
          <Pencil aria-hidden="true" className="size-4" />
        </button>
        <CaptureCardMenu
          title={task.title}
          today={today}
          onDate={(date) => {
            // 期日を読み取って残していたカードも、決めたら一覧から外す
            const dated = task.dueDate !== null;
            onHide(task.id);
            void decideDate(repositories, task, date, () => {
              if (dated) onKeep(task.id);
            });
          }}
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
      {/* メモは 2 行分の高さで固定する（なくても、短くても、カードの大きさは同じ） */}
      <div className="mt-1 h-12">
        <p className="line-clamp-2 text-sm leading-6 break-words whitespace-pre-line text-ink">
          {task.body}
        </p>
      </div>
      <div className="mt-1 flex min-h-7 items-center justify-between gap-2">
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
            className="relative z-10 inline-flex min-h-7 items-center gap-1 rounded-md bg-paper-sunken px-2 text-xs text-ink hover:ring-1 hover:ring-line"
          >
            {shortDateLabel(task.dueDate)}
            <X aria-hidden="true" className="size-3" />
          </button>
        )}
        <p className="ml-auto inline-flex items-center gap-1 text-xs text-ink-muted">
          <Clock aria-hidden="true" className="size-3.5" />
          <span className="sr-only">追加した日：</span>
          <time dateTime={task.createdAt}>{addedLabel(task.createdAt, today)}</time>
        </p>
      </div>
    </li>
  );
}
