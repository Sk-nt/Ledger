import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { memo } from 'react';
import {
  CalendarDotsIcon as CalendarDays,
  CaretRightIcon as ChevronRight,
} from '../../../components/icons';
import { isOverdue, statusIdForCompletion } from '../../../domain/completion';
import { isTaskDone } from '../../../domain/task';
import type { StatusDef, Tag, Task } from '../../../domain/types';
import { COLOR_STYLES, fillStyle } from '../../../lib/colors';
import { cx } from '../../../lib/cx';
import { formatDue } from '../../../lib/date';
import { reportActionError, saveTaskPatch, setTaskDone } from '../../tasks/taskActions';
import { RecurrenceBadge } from '../../tasks/RecurrenceBadge';
import { TaskContextMenu } from '../../tasks/TaskContextMenu';
import { useRepositories } from '../../../state/repositoriesContext';
import { useNow } from '../../../state/clock';
import { projectLabel } from '../../../domain/projects';
import { useTaskColor } from '../../../state/itemColors';
import { useProjects } from '../../../state/liveData';
import { useQuickAddProjectId } from '../../../state/quickAddStore';
import { toggleCollapsed, useCollapsedIds } from '../../../state/collapsedTasks';
import { ProgressBadge } from '../tree/TreeControls';
import { preventDoubleClickSelection } from '../../../lib/preventDoubleClickSelection';
import { openTaskOnClick } from '../../tasks/taskClick';

interface CardContentProps {
  task: Task;
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
}

function displayTitle(task: Task): string {
  return task.title === '' ? '無題' : task.title;
}

/**
 * カードの中身（ドラッグ中に指先に表示するカードでも使う）。
 * ドラッグ中はカードが動くたびに描き直されるので、受け取るものが変わらなければ中身は描き直さない
 */
/**
 * 期日の文字。期限切れかどうかは時刻で変わるので、時計に合わせて描き直すのはここだけにする
 * （2026-12-21。前はカード全体を 30 秒ごとに描き直していた）
 */
function DueLabel({
  task,
  dueDate,
  statuses,
}: {
  task: Task;
  dueDate: NonNullable<Task['dueDate']>;
  statuses: readonly StatusDef[];
}) {
  const now = useNow();
  const overdue = isOverdue(task, statuses, now);
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 text-xs',
        overdue ? 'font-medium text-red-700' : 'text-ink-muted',
      )}
    >
      <CalendarDays aria-hidden="true" className="size-4" />
      {formatDue(dueDate, task.dueTime, now)}
      {overdue && <span className="sr-only">（期限切れ）</span>}
    </span>
  );
}

const CardBody = memo(function CardBody({ task, statuses, tags }: CardContentProps) {
  const done = isTaskDone(task, statuses);
  const color = useTaskColor()(task);
  // プロジェクトの名前（色だけに頼らないように）。そのプロジェクトのページでは、どれも同じなので出さない
  const projects = useProjects();
  const openProjectId = useQuickAddProjectId();
  const project =
    projects.status === 'ready' && task.projectId !== openProjectId
      ? projects.data.find((p) => p.id === task.projectId)
      : undefined;
  const assigned = task.tagIds
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined);

  return (
    <div className="min-w-0 flex-1 space-y-2">
      <p
        className={cx(
          'flex items-start gap-1.5 text-sm leading-snug break-words',
          done ? 'text-ink-muted line-through' : 'text-ink',
          task.title === '' && 'text-ink-muted italic',
        )}
      >
        {/* タスクの色（タイムライン・カレンダーの帯と同じ色）。名前はタイトルのままにするので見た目だけ */}
        <span
          style={fillStyle(color)}
          aria-hidden="true"
          // 色を選ぶ画面と同じ色。縁は付けない（2026-12-21 の依頼：枠不要）
          className="mt-1 size-2.5 shrink-0 rounded-full"
        />
        <span className="min-w-0">{displayTitle(task)}</span>
      </p>
      {(task.dueDate !== null ||
        task.recurrence !== null ||
        task.dateRule != null ||
        project !== undefined ||
        assigned.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {/* 未分類（仕分け）の印は出さない。仕分けの機能はなくした（2026-12-17） */}
          {task.dueDate !== null && (
            <DueLabel task={task} dueDate={task.dueDate} statuses={statuses} />
          )}
          <RecurrenceBadge recurrence={task.recurrence} dateRule={task.dateRule ?? null} />
          {project !== undefined && (
            <span className="max-w-full truncate text-xs text-ink-muted">
              {projectLabel(project)}
            </span>
          )}
          {assigned.map((tag) => (
            <span
              key={tag.id}
              className={cx(
                'rounded px-1.5 py-0.5 text-xs font-medium',
                COLOR_STYLES[tag.color].chip,
              )}
            >
              {tag.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
});

const cardClass = 'flex rounded-lg bg-paper-raised p-2.5 shadow-sm ring-1 ring-line/80';

/** チェックボックスの列。押す所（16px）の周りに、ほかの押せる所と重ならない 24px の範囲を取る */
const CHECK_COLUMN_CLASS = 'flex w-9 shrink-0 justify-center pt-3';

/**
 * カードの左上の完了のチェックボックス。カードを持ち上げる・開く操作とは別にする
 * （押しても、ドラッグやダブルクリックで詳細を開く動きにならないように）
 */
export function DoneCheckbox({ task, statuses }: { task: Task; statuses: readonly StatusDef[] }) {
  const repositories = useRepositories();
  const done = isTaskDone(task, statuses);
  const name = displayTitle(task);
  return (
    <input
      type="checkbox"
      checked={done}
      onChange={(event) => {
        setTaskDone(repositories, task, statuses, event.target.checked);
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        // Space で完了を切り替える操作はなくした（2026-12-21 の依頼）。押して切り替える
        if (event.key === ' ') event.preventDefault();
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
      }}
      aria-label={done ? `「${name}」を未完了に戻す` : `「${name}」を完了にする`}
      className="size-4 cursor-pointer accent-ai"
    />
  );
}

/**
 * カードの下に付く、サブタスクの一覧。ボードではサブタスクを別のカードにせず、親のカードの中にまとめる。
 * 開いているか（折りたたみ）はリスト表示と共通で、この端末に保存する
 */
function SubtaskList({
  parent,
  subtasks,
  statuses,
  onOpen,
}: {
  parent: Task;
  subtasks: readonly Task[];
  statuses: readonly StatusDef[];
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
}) {
  const repositories = useRepositories();
  const collapsed = useCollapsedIds().includes(parent.id);
  const done = subtasks.filter((task) => isTaskDone(task, statuses)).length;
  const listId = `board-subtasks-${parent.id}`;

  function toggleDone(task: Task) {
    try {
      const statusId = statusIdForCompletion(statuses, !isTaskDone(task, statuses));
      saveTaskPatch(repositories, task.id, { statusId });
    } catch (error: unknown) {
      reportActionError(error, '更新できませんでした。もう一度お試しください');
    }
  }

  return (
    // カードのドラッグや Enter（詳細を開く）が、ここでの操作に反応しないようにする
    <div
      className="border-t border-line/70 px-1.5 pt-1 pb-1.5"
      onKeyDown={(event) => {
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-controls={listId}
        aria-label={`「${displayTitle(parent)}」のサブタスク`}
        onClick={() => {
          toggleCollapsed(parent.id);
        }}
        className="flex min-h-7 w-full items-center gap-1 rounded px-1 text-xs text-ink-muted hover:bg-paper-sunken hover:text-ink"
      >
        <ChevronRight
          aria-hidden="true"
          className={cx('size-4 shrink-0 transition-transform', !collapsed && 'rotate-90')}
        />
        <span>サブタスク</span>
        <ProgressBadge progress={{ done, total: subtasks.length }} />
      </button>
      {!collapsed && (
        <ul id={listId} aria-label={`「${displayTitle(parent)}」のサブタスク`} className="mt-0.5">
          {subtasks.map((task) => {
            const taskDone = isTaskDone(task, statuses);
            const name = displayTitle(task);
            return (
              // サブタスクの行は、親のカードとは別に自分の右クリックメニューを持つ
              // （内側のメニューが先に開くので、親のメニューは開かない）
              <TaskContextMenu key={task.id} task={task}>
                <li className="flex items-center gap-2 px-1 py-0.5">
                  <input
                    type="checkbox"
                    checked={taskDone}
                    onChange={() => {
                      toggleDone(task);
                    }}
                    aria-label={taskDone ? `「${name}」を未完了に戻す` : `「${name}」を完了にする`}
                    className="size-4 shrink-0 cursor-pointer accent-ai"
                  />
                  <button
                    type="button"
                    data-task-opener={task.id}
                    onClick={(event) => {
                      openTaskOnClick(event, task.id, onOpen);
                    }}
                    className={cx(
                      'min-h-7 min-w-0 flex-1 truncate rounded text-left text-xs hover:underline hover:underline-offset-4',
                      taskDone ? 'text-ink-muted line-through' : 'text-ink',
                    )}
                  >
                    {name}
                  </button>
                </li>
              </TaskContextMenu>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * ボードのカード。1 回押すと詳細を見るだけの表示で、ダブルクリックで編集で開き（キーボードでは Enter）、
 * つかんで動かすと移動する。
 * キーボードで持ち上げて動かす操作はない（2026-12-21 になくした）。
 * 受け取るものが変わらなければ描き直さない（ほかのカードが変わったときに、全部を描き直さないため）
 */
export const BoardCard = memo(function BoardCard({
  task,
  statuses,
  tags,
  subtasks,
  onOpen,
}: CardContentProps & {
  subtasks: readonly Task[];
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'card', statusId: task.statusId },
    attributes: { roleDescription: '移動できるカード' },
  });
  return (
    <TaskContextMenu task={task}>
      <li
        ref={setNodeRef}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={cx(isDragging && 'opacity-40')}
        onKeyDown={(event) => {
          // Enter で詳細を開く。動かしている間は開かない
          if (event.key === 'Enter' && !isDragging && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onOpen(task.id);
          }
        }}
      >
        <div
          className={cx(
            'relative overflow-hidden rounded-lg shadow-sm transition-shadow',
            'bg-paper-raised ring-1 ring-line/80 hover:shadow-md hover:ring-line',
          )}
        >
          <div className="flex">
            <span className={CHECK_COLUMN_CLASS}>
              <DoneCheckbox task={task} statuses={statuses} />
            </span>
            <div
              {...attributes}
              {...listeners}
              data-task-opener={task.id}
              data-task-card=""
              // 1 回押すと見るだけの表示、ダブルクリックで編集（2026-12-21 の依頼）
              onClick={(event) => {
                openTaskOnClick(event, task.id, onOpen);
              }}
              onMouseDownCapture={preventDoubleClickSelection}
              className="flex min-w-0 flex-1 cursor-grab py-2.5 pr-2.5 text-left active:cursor-grabbing"
            >
              <CardBody task={task} statuses={statuses} tags={tags} />
            </div>
          </div>
          {subtasks.length > 0 && (
            <SubtaskList parent={task} subtasks={subtasks} statuses={statuses} onOpen={onOpen} />
          )}
        </div>
      </li>
    </TaskContextMenu>
  );
});

/**
 * 動かさないカード（「完了」の画面で、ステータスの列に分けずに並べる）。押すと詳細を開く（ダブルクリックで編集）
 */
export function StaticTaskCard({
  task,
  statuses,
  tags,
  onOpen,
}: CardContentProps & { onOpen: (id: string, mode?: 'view' | 'edit') => void }) {
  return (
    <TaskContextMenu task={task}>
      <li
        className={cx(
          'flex overflow-hidden rounded-lg shadow-sm transition-shadow',
          'bg-paper-raised ring-1 ring-line/80 hover:shadow-md hover:ring-line',
        )}
      >
        <span className={CHECK_COLUMN_CLASS}>
          <DoneCheckbox task={task} statuses={statuses} />
        </span>
        <button
          type="button"
          data-task-opener={task.id}
          data-task-card=""
          // 1 回押すと見るだけの表示、ダブルクリックで編集
          onClick={(event) => {
            openTaskOnClick(event, task.id, onOpen);
          }}
          onMouseDownCapture={preventDoubleClickSelection}
          className="flex min-w-0 flex-1 py-2.5 pr-2.5 text-left"
        >
          <CardBody task={task} statuses={statuses} tags={tags} />
        </button>
      </li>
    </TaskContextMenu>
  );
}

/** ドラッグ中に指先（マウス）について動くカード */
export function CardOverlay(props: CardContentProps) {
  return (
    <div className={cx(cardClass, 'cursor-grabbing p-0 shadow-xl ring-ai/40')}>
      <span className={CHECK_COLUMN_CLASS}>
        <span aria-hidden="true" className="size-4 rounded-sm ring-1 ring-ink/40" />
      </span>
      <div className="min-w-0 flex-1 py-2.5 pr-2.5">
        <CardBody {...props} />
      </div>
    </div>
  );
}
