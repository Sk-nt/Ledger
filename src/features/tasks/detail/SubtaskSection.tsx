import {
  ArrowElbowLeftUpIcon as CornerLeftUp,
  ArrowRightIcon as ArrowRight,
} from '../../../components/icons';
import { useId, useState, type SubmitEvent } from 'react';
import { statusIdForCompletion } from '../../../domain/completion';
import { sortByOrder } from '../../../domain/order';
import { isTaskDone } from '../../../domain/task';
import type { StatusDef, Task } from '../../../domain/types';
import { cx } from '../../../lib/cx';
import { useRepositories } from '../../../state/repositoriesContext';
import { useTaskPanel } from '../../../state/taskPanel';
import { ProgressBadge } from '../../views/tree/TreeControls';
import { reportActionError, saveTaskPatch } from '../taskActions';
import { TaskContextMenu } from '../TaskContextMenu';
import { SubtaskAddInput } from './SubtaskAddInput';
import { ADD_CARD_CLASS, AddCardHeader } from '../../../components/ui/AddCard';

function displayTitle(task: Task): string {
  return task.title === '' ? '無題' : task.title;
}

/**
 * 詳細パネルの「サブタスク」：親へのリンク、子の一覧と進み具合、追加欄。
 * readOnly（見るだけの表示。2026-12-18）では追加欄を出さず、完了のチェックと移動だけができる
 */
export function SubtaskSection({
  task,
  allTasks,
  statuses,
  readOnly = false,
}: {
  task: Task;
  allTasks: readonly Task[];
  statuses: readonly StatusDef[];
  readOnly?: boolean;
}) {
  const repositories = useRepositories();
  const { openTask } = useTaskPanel();
  const headingId = useId();
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [inputOpen, setInputOpen] = useState(false);
  const inputId = useId();

  const parent = task.parentId === null ? undefined : allTasks.find((t) => t.id === task.parentId);
  const children = sortByOrder(allTasks.filter((t) => t.parentId === task.id));
  const done = children.filter((child) => isTaskDone(child, statuses)).length;

  function toggle(child: Task) {
    try {
      const statusId = statusIdForCompletion(statuses, !isTaskDone(child, statuses));
      saveTaskPatch(repositories, child.id, { statusId });
    } catch (error: unknown) {
      reportActionError(error, '更新できませんでした。もう一度お試しください');
    }
  }

  /** 入力した名前でサブタスクを作る（空なら何もしない） */
  function add() {
    const trimmed = title.trim();
    if (trimmed === '' || adding) return;
    setAdding(true);
    repositories.tasks
      .create({ title: trimmed, parentId: task.id, projectId: task.projectId })
      .then(() => {
        setTitle('');
      })
      .catch((error: unknown) => {
        reportActionError(error, 'サブタスクを追加できませんでした。もう一度お試しください');
      })
      .finally(() => {
        setAdding(false);
      });
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    add();
  }

  return (
    // 予定の「ほかの日にも作成」と同じ形：白い面に、左に名前・右に「サブタスクを追加」（2026-12-21 の依頼）
    <section aria-labelledby={headingId} className={ADD_CARD_CLASS}>
      {parent && (
        <button
          type="button"
          onClick={() => {
            openTask(parent.id);
          }}
          className="inline-flex max-w-full items-center gap-1.5 rounded text-sm text-ink-muted hover:text-ink hover:underline hover:underline-offset-4"
        >
          <CornerLeftUp aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{`親タスク：${displayTitle(parent)}`}</span>
        </button>
      )}
      {!(readOnly && children.length === 0) && (
        <AddCardHeader
          heading={
            <span className="flex items-center gap-2">
              <h2 id={headingId} className={cx('text-sm text-ink', readOnly && 'font-medium')}>
                サブタスク
              </h2>
              <ProgressBadge
                progress={children.length > 0 ? { done, total: children.length } : null}
              />
            </span>
          }
          open={inputOpen}
          onToggle={() => {
            setInputOpen((open) => !open);
          }}
          controls={inputId}
          addLabel="サブタスクを追加"
          readOnly={readOnly}
        />
      )}
      {!readOnly && inputOpen && (
        <form id={inputId} onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <SubtaskAddInput value={title} onChange={setTitle} onBlur={add} />
          {title.trim() !== '' && (
            <button
              type="submit"
              // 押す前に欄から出て二重に追加しないよう、フォーカスを移さない
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              className="min-h-9 shrink-0 rounded-md bg-ai-fill px-3 text-xs font-medium text-on-ai-fill hover:bg-ai-fill-hover"
            >
              追加
            </button>
          )}
        </form>
      )}
      {children.length > 0 && (
        <ul aria-labelledby={headingId} className="divide-y divide-line/60 border-y border-line/60">
          {children.map((child) => {
            const childDone = isTaskDone(child, statuses);
            const name = displayTitle(child);
            return (
              // 右クリックで、このサブタスクの操作（削除など）を出す
              <TaskContextMenu key={child.id} task={child}>
                <li className="flex items-center gap-2.5 py-1.5">
                  <input
                    type="checkbox"
                    checked={childDone}
                    onChange={() => {
                      toggle(child);
                    }}
                    aria-label={childDone ? `「${name}」を未完了に戻す` : `「${name}」を完了にする`}
                    className="size-4 shrink-0 cursor-pointer accent-ai"
                  />
                  {/* 1 回押しただけでは移動しない（右クリックや選び間違いで画面が変わらないように）。
                      移動はダブルクリックか、右の矢印ボタンで */}
                  <span
                    title="ダブルクリックで詳細へ・右クリックで削除など"
                    onDoubleClick={() => {
                      openTask(child.id);
                    }}
                    className={cx(
                      'min-w-0 flex-1 cursor-default truncate text-sm select-none',
                      childDone ? 'text-ink-muted line-through' : 'text-ink',
                    )}
                  >
                    {name}
                  </span>
                  <ProgressBadge
                    progress={(() => {
                      const grandchildren = allTasks.filter((t) => t.parentId === child.id);
                      if (grandchildren.length === 0) return null;
                      return {
                        done: grandchildren.filter((t) => isTaskDone(t, statuses)).length,
                        total: grandchildren.length,
                      };
                    })()}
                  />
                  <button
                    type="button"
                    aria-label={`「${name}」へ移動`}
                    data-task-opener={child.id}
                    title="このサブタスクの詳細へ移動（右クリックで削除など）"
                    onClick={() => {
                      openTask(child.id);
                    }}
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-paper-sunken hover:text-ink"
                  >
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </button>
                </li>
              </TaskContextMenu>
            );
          })}
        </ul>
      )}
    </section>
  );
}
