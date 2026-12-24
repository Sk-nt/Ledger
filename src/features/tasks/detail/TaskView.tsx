import { format } from 'date-fns';
import { Suspense } from 'react';
import { DetailRow, DetailViewHeader } from '../../../components/ui/DetailView';
import { Button } from '../../../components/ui/Button';
import { MAIN_LIST_ID, taskListId } from '../../../domain/calendarLists';
import { describeRecurrence } from '../../../domain/recurrence';
import type { StatusDef, Tag, Task } from '../../../domain/types';
import { dateTimeLabel } from '../../../lib/dateLabel';
import { preloadable } from '../../../lib/preloadable';
import { useCalendarLists, useProjects } from '../../../state/liveData';
import { RelatedNotes } from './RelatedNotes';
import { SubtaskSection } from './SubtaskSection';
import { describeDateRule } from '../../../domain/dateRule';
import { remindersSummary } from '../../../domain/reminders';
import { useReminderPrefs } from '../../../state/reminderPrefs';

// メモの整形は分けて読み込む。この画面を読み込んだら続けて読んでおき、開いたときに待たせない（2026-12-24）
const { Component: MarkdownPreview, preload: preloadMarkdown } = preloadable(() =>
  import('./MarkdownPreview').then((m) => m.default),
);
preloadMarkdown();

function formatTimestamp(value: string): string {
  return format(new Date(value), 'yyyy年M月d日 HH:mm');
}

/**
 * タスクを見るだけの中身（2026-12-18 の依頼）。入っている項目だけを出し、メモの URL は押すと開く。
 * サブタスクは完了のチェックだけできる（追加・名前の変更は編集で）。右上の鉛筆で編集に切り替える
 */
export function TaskView({
  task,
  allTasks,
  statuses,
  tags,
  onEdit,
  onRemove,
}: {
  task: Task;
  allTasks: readonly Task[];
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  onEdit: () => void;
  onRemove: () => void;
}) {
  const projects = useProjects();
  const lists = useCalendarLists();
  const prefs = useReminderPrefs();
  const status = statuses.find((item) => item.id === task.statusId);
  const project =
    task.projectId === null || projects.status !== 'ready'
      ? undefined
      : projects.data.find((item) => item.id === task.projectId);
  const listId = taskListId(task);
  const list =
    listId === MAIN_LIST_ID || lists.status !== 'ready'
      ? undefined
      : lists.data.find((item) => item.id === listId);
  const taskTags = task.tagIds
    .map((id) => tags.find((tag) => tag.id === id))
    .filter((tag): tag is Tag => tag !== undefined);
  const hasRelated = allTasks.some((t) => t.parentId === task.id) || task.parentId !== null;

  return (
    <div className="flex min-h-0 flex-col">
      <DetailViewHeader
        title={task.title.trim() === '' ? '無題' : task.title}
        editLabel="タスクを編集"
        onEdit={onEdit}
      />
      <div className="-mx-1 min-h-0 flex-1 space-y-6 overflow-y-auto px-1 pb-1">
        <section aria-label="タスクの内容">
          <dl className="divide-y divide-line/60">
            {status && <DetailRow label="ステータス">{status.name}</DetailRow>}
            {task.startDate !== null && (
              <DetailRow label="開始日">{dateTimeLabel(task.startDate, task.startTime)}</DetailRow>
            )}
            {task.dueDate !== null && (
              <DetailRow label="期日">{dateTimeLabel(task.dueDate, task.dueTime)}</DetailRow>
            )}
            {task.dateRule != null ? (
              <DetailRow label="繰り返し">{describeDateRule(task.dateRule)}</DetailRow>
            ) : (
              task.recurrence !== null && (
                <DetailRow label="繰り返し">{describeRecurrence(task.recurrence)}</DetailRow>
              )
            )}
            {task.dueDate !== null && task.reminders != null && task.reminders.length > 0 && (
              <DetailRow label="リマインド">
                {remindersSummary(task.reminders, task.dueTime === null, prefs)}
              </DetailRow>
            )}
            {list && <DetailRow label="カレンダーリスト">{list.name}</DetailRow>}
            {project && <DetailRow label="プロジェクト">{project.name}</DetailRow>}
            {taskTags.length > 0 && (
              <DetailRow label="タグ">{taskTags.map((tag) => tag.name).join('、')}</DetailRow>
            )}
          </dl>
        </section>

        {task.body.trim() !== '' && (
          <section aria-labelledby="task-view-memo" className="space-y-2">
            <h2 id="task-view-memo" className="text-sm font-medium text-ink">
              メモ
            </h2>
            {/* Markdown のリンクと、文の中の URL は、押すと別のタブで開く */}
            <div className="markdown rounded-md px-1 py-1">
              <Suspense fallback={<p className="text-sm text-ink-muted">読み込み中…</p>}>
                <MarkdownPreview source={task.body} />
              </Suspense>
            </div>
          </section>
        )}

        {hasRelated && (
          <SubtaskSection task={task} allTasks={allTasks} statuses={statuses} readOnly />
        )}
        <RelatedNotes task={task} readOnly />
      </div>
      {/* 作成・更新の日時は大事さが低いので、下の「削除」と同じ欄の中央に小さく出す（2026-12-18 の依頼） */}
      <div className="mt-3 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-line pt-3">
        <Button variant="ghost" className="justify-self-start text-red-700" onClick={onRemove}>
          削除
        </Button>
        <dl className="grid grid-cols-[auto_auto] gap-x-2 text-xs text-ink-muted">
          <dt>作成</dt>
          <dd>{formatTimestamp(task.createdAt)}</dd>
          <dt>更新</dt>
          <dd>{formatTimestamp(task.updatedAt)}</dd>
          {task.completedAt !== null && (
            <>
              <dt>完了</dt>
              <dd>{formatTimestamp(task.completedAt)}</dd>
            </>
          )}
        </dl>
        <span />
      </div>
    </div>
  );
}
