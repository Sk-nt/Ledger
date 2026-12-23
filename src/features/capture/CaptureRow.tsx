import { TrashIcon as Trash, XIcon as X } from '../../components/icons';
import { parseCaptureDate } from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, Task } from '../../domain/types';
import { MAX_TITLE_LENGTH } from '../../domain/validation';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteTaskWithUndo, saveTaskPatch } from '../tasks/taskActions';

/** 書き出した 1 行。文字はその場で直せ、読み取った日付は外せる */
export function CaptureRow({
  task,
  today,
  onDated,
  onDone,
}: {
  task: Task;
  today: DateOnly;
  /** 直した文から日付を読み取ったとき（一覧に残しておくため） */
  onDated: (task: Task) => void;
  /** 操作が終わって、書き出しの欄へ戻るとき */
  onDone: () => void;
}) {
  const repositories = useRepositories();

  function save(input: HTMLInputElement) {
    const title = input.value.trim();
    if (title === '' || title === task.title) {
      input.value = task.title;
      return;
    }
    // 外した日付が勝手に戻らないよう、書いてある日付が変わったときだけ期日を付け直す
    const dueDate = parseCaptureDate(title, today);
    if (dueDate !== null && dueDate !== parseCaptureDate(task.title, today)) {
      onDated(task);
      saveTaskPatch(repositories, task.id, { title, dueDate, undecidedAt: null });
    } else {
      saveTaskPatch(repositories, task.id, { title });
    }
  }

  return (
    <li className="flex min-h-11 items-center gap-2 pr-1.5 pl-3">
      <input
        // 保存した題名が変わったら、欄の中身も作り直す
        key={task.title}
        aria-label="書き出したこと"
        defaultValue={task.title}
        maxLength={MAX_TITLE_LENGTH}
        onBlur={(event) => {
          save(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            onDone();
          } else if (event.key === 'Escape') {
            event.currentTarget.value = task.title;
            onDone();
          }
        }}
        className="min-h-9 min-w-0 flex-1 rounded-md bg-transparent text-sm text-ink focus-visible:outline-2 focus-visible:outline-ai"
      />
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
          className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-md bg-paper-sunken px-2 text-xs text-ink hover:ring-1 hover:ring-line"
        >
          {shortDateLabel(task.dueDate)}
          <X aria-hidden="true" className="size-3" />
        </button>
      )}
      <button
        type="button"
        aria-label={`「${task.title}」を捨てる`}
        title="捨てる"
        onClick={() => {
          void deleteTaskWithUndo(repositories, task);
          onDone();
        }}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink"
      >
        <Trash aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}
