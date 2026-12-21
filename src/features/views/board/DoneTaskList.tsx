import { format } from 'date-fns';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRightIcon as ArrowRight,
  CaretDownIcon as ChevronDown,
  CaretRightIcon as ChevronRight,
} from '../../../components/icons';
import { SMART_VIEW_SELECTORS } from '../../../domain/smartViews';
import { cx } from '../../../lib/cx';
import { useNow } from '../../../state/clock';
import { useProjects, useStatuses, useTags, useTasks } from '../../../state/liveData';
import { useTaskPanel } from '../../../state/taskPanel';
import { openTaskOnClick } from '../../tasks/taskClick';
import type { StatusDef, Task } from '../../../domain/types';
import { TaskContextMenu } from '../../tasks/TaskContextMenu';
import { DeleteDoneTasksButton } from '../../tasks/DeleteDoneTasksButton';
import { DoneCheckbox } from './BoardCard';
import { preventDoubleClickSelection } from '../../../lib/preventDoubleClickSelection';

function DoneRow({
  task,
  statuses,
  onOpen,
}: {
  task: Task;
  statuses: readonly StatusDef[];
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
}) {
  const title = task.title === '' ? '無題' : task.title;
  return (
    <TaskContextMenu task={task}>
      <li className={cx('flex items-center rounded-md', 'hover:bg-paper-sunken')}>
        <span className="flex w-9 shrink-0 justify-center">
          <DoneCheckbox task={task} statuses={statuses} />
        </span>
        <button
          type="button"
          data-task-opener={task.id}
          // ボードのカードと同じ：1 回押すと見るだけの表示、ダブルクリックで編集
          onClick={(event) => {
            openTaskOnClick(event, task.id, onOpen);
          }}
          onMouseDownCapture={preventDoubleClickSelection}
          className="flex min-h-9 min-w-0 flex-1 items-center gap-3 pr-2 text-left text-sm"
        >
          <span className="min-w-0 flex-1 truncate text-ink-muted line-through">{title}</span>
          {task.completedAt !== null && (
            <span className="shrink-0 text-xs text-ink-muted tabular-nums">
              {format(new Date(task.completedAt), 'M/d')}
              <span className="sr-only">に完了</span>
            </span>
          )}
        </button>
      </li>
    </TaskContextMenu>
  );
}

/**
 * 「すべてのタスク」の下 3 分の 1 に出す、完了したタスクの簡単な一覧（最近完了したものから）。
 * 多いときはこの中だけをスクロールする。くわしくは「完了」の画面で見る。
 * はじめは折りたたんでおき（見出しだけ）、そのぶんボードを広く使う。見出しを押すと開く
 */
export function DoneTaskList() {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const tasks = useTasks();
  const statuses = useStatuses();
  const tags = useTags();
  const projects = useProjects();
  const now = useNow();
  const { openTask } = useTaskPanel();

  const ready =
    tasks.status === 'ready' &&
    statuses.status === 'ready' &&
    tags.status === 'ready' &&
    projects.status === 'ready';
  // ready のときだけ中身がある（型を絞るため、ここで取り出しておく）
  const statusList = statuses.status === 'ready' ? statuses.data : [];
  const done = ready
    ? SMART_VIEW_SELECTORS.done(tasks.data, {
        statuses: statuses.data,
        tags: tags.data,
        projects: projects.data,
        now,
      }).tasks
    : [];

  return (
    // 開いているときは下 3 分の 1、閉じているときは見出しの高さだけ
    <div className={cx('flex flex-col pb-1', open ? 'min-h-40 flex-1' : 'shrink-0')}>
      <section
        aria-labelledby="done-task-list-heading"
        className="flex min-h-0 flex-1 flex-col rounded-lg border border-line bg-paper-raised"
      >
        <div
          className={cx(
            'flex shrink-0 items-center justify-between py-1 pr-3 pl-1',
            open && 'border-b border-line',
          )}
        >
          <h2 id="done-task-list-heading" className="text-sm font-semibold text-ink">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => {
                setOpen((value) => !value);
              }}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 hover:bg-paper-sunken"
            >
              {open ? (
                <ChevronDown aria-hidden="true" className="size-4 text-ink-muted" />
              ) : (
                <ChevronRight aria-hidden="true" className="size-4 text-ink-muted" />
              )}
              完了したタスク
              <span className="text-xs font-normal text-ink-muted tabular-nums">
                {`${String(done.length)} 件`}
              </span>
            </button>
          </h2>
          <span className="flex items-center gap-1">
            {/* 完了したタスクをすべて削除（2026-12-21 の依頼。確かめてからゴミ箱へ） */}
            <DeleteDoneTasksButton compact />
            {/* 「完了」の画面へ。見た目は矢印のボタン（読み上げでは行き先を言う） */}
            <Link
              to="/done"
              aria-label="「完了」の画面で見る"
              title="「完了」の画面で見る"
              className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink"
            >
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </span>
        </div>
        <div id={listId} hidden={!open} className="flex min-h-0 flex-1 flex-col">
          {ready && done.length > 0 ? (
            <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
              {done.map((task) => (
                <DoneRow key={task.id} task={task} statuses={statusList} onOpen={openTask} />
              ))}
            </ul>
          ) : (
            <p className="px-3 py-3 text-sm text-ink-muted">
              {ready ? '完了したものはまだありません。' : '読み込んでいます…'}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
