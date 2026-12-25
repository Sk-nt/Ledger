import { mondayInstead } from '../../domain/capture';
import { shortDateLabel, WEEKDAY_LABELS } from '../../domain/recurrence';
import type { DateOnly, Task } from '../../domain/types';
import { parseDateOnly } from '../../lib/date';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteTasksWithUndo, saveTaskPatch } from '../tasks/taskActions';
import { SmallButton } from './SmallButton';

const MAX_NAME = 18;

function resultText(tasks: readonly Task[], askingCount: number, today: DateOnly): string {
  const [first] = tasks;
  if (first === undefined) return '';
  if (tasks.length > 1) return `${String(tasks.length)} 件を入れました`;
  const name =
    first.title.length > MAX_NAME ? `${first.title.slice(0, MAX_NAME)}…` : first.title;
  if (first.dueDate === null) {
    return `「${name}」を Inbox に入れました（全部で ${String(askingCount)} 件）`;
  }
  return first.dueDate === today
    ? `「${name}」を今日やることに入れました`
    : `「${name}」を${shortDateLabel(first.dueDate)}のタスクにしました`;
}

/**
 * 書いた直後の返事（2026-12-25）。一覧は古い順に 3 件だけなので、書いたものがどこへ行ったかをここで伝える。
 * 「明日」と書いて土日になったときは、月曜にするかも聞く
 */
export function CaptureResult({
  tasks,
  askingCount,
  today,
  onCancel,
}: {
  /** いま書いたもの（なければ何も出さない） */
  tasks: readonly Task[];
  askingCount: number;
  today: DateOnly;
  /** 取り消した */
  onCancel: () => void;
}) {
  const repositories = useRepositories();
  const [first] = tasks;
  const dueDate = tasks.length === 1 && first !== undefined ? first.dueDate : null;
  const monday =
    first === undefined || dueDate === null ? null : mondayInstead(first.title, dueDate);
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pl-4 text-xs text-ink">
      <p role="status" className="min-w-0">
        {resultText(tasks, askingCount, today)}
      </p>
      {first !== undefined && dueDate !== null && monday !== null && (
        <SmallButton
          title={shortDateLabel(monday)}
          onClick={() => {
            saveTaskPatch(repositories, first.id, { dueDate: monday });
          }}
        >
          {`${WEEKDAY_LABELS[parseDateOnly(dueDate).getDay()] ?? ''}曜です。月曜にする`}
        </SmallButton>
      )}
      {first !== undefined && (
        <SmallButton
          plain
          onClick={() => {
            void deleteTasksWithUndo(repositories, tasks);
            onCancel();
          }}
        >
          取り消す
        </SmallButton>
      )}
    </div>
  );
}
