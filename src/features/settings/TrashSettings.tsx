import { format } from 'date-fns';
import {
  ArrowCounterClockwiseIcon as RotateCcw,
  TrashIcon as Trash2,
} from '../../components/icons';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ErrorState, LoadingState } from '../../components/ui/States';
import type { Repositories } from '../../data/repositories';
import { eventTitle } from '../../domain/events';
import { noteTitle } from '../../domain/notes';
import { shortDateLabel } from '../../domain/recurrence';
import { TRASH_RETENTION_DAYS, daysUntilPurge, groupTrash } from '../../domain/trash';
import type { CalendarEvent, Note, Task, Timestamp } from '../../domain/types';
import { useNow } from '../../state/clock';
import {
  useDeletedEvents,
  useDeletedNotes,
  useDeletedTasks,
  useNotes,
} from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { takeSnapshotBefore } from '../../state/snapshots';
import { showToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';

/** ゴミ箱の 1 行（タスク・ノート・予定で共通） */
interface TrashRow {
  id: string;
  title: string;
  /** 題名の右に添える文字（一緒に入っているものの数・予定の日付など） */
  details: string[];
  deletedAt: Timestamp;
  /** 「完全に削除」の確認の文 */
  purgeText: string;
  restore: () => Promise<unknown>;
  purge: () => Promise<unknown>;
}

function taskRows(deleted: readonly Task[], { tasks }: Repositories): TrashRow[] {
  return groupTrash(deleted).map(({ task, descendantIds }) => {
    const title = task.title === '' ? '無題' : task.title;
    const subtasks = descendantIds.length;
    return {
      id: task.id,
      title,
      details: subtasks > 0 ? [`サブタスク ${String(subtasks)} 件を含む`] : [],
      deletedAt: task.deletedAt ?? '',
      purgeText: `「${title}」${subtasks > 0 ? `とサブタスク ${String(subtasks)} 件` : ''}を完全に削除します。`,
      restore: () => tasks.restore([task.id, ...descendantIds]),
      purge: () => tasks.purge([task.id]),
    };
  });
}

/**
 * ゴミ箱のノート。親のノートと一緒に入ったページは親の行に含め、
 * ページだけを消したものは「○○ のページ」として 1 行にする
 */
function noteRows(
  deleted: readonly Note[],
  live: readonly Note[],
  { notes }: Repositories,
): TrashRow[] {
  const byId = new Map([...live, ...deleted].map((note) => [note.id, note]));
  const rows: TrashRow[] = [];
  for (const note of deleted) {
    const parent = note.parentId == null ? undefined : byId.get(note.parentId);
    // 親と一緒に入ったページは、親の行に入れる
    if (parent && parent.deletedAt === note.deletedAt) continue;
    const pages = deleted.filter(
      (page) => page.parentId === note.id && page.deletedAt === note.deletedAt,
    ).length;
    const title = noteTitle(note);
    rows.push({
      id: note.id,
      title,
      details: [
        ...(parent ? [`「${noteTitle(parent)}」のページ`] : []),
        ...(pages > 0 ? [`ページ ${String(pages)} 件を含む`] : []),
      ],
      deletedAt: note.deletedAt ?? '',
      purgeText: `ノート「${title}」${pages > 0 ? `とページ ${String(pages)} 件` : ''}を、写真・PDF ごと完全に削除します。`,
      restore: () => notes.restoreDeleted([note.id]),
      purge: () => notes.purge([note.id]),
    });
  }
  return rows;
}

function eventRows(deleted: readonly CalendarEvent[], { events }: Repositories): TrashRow[] {
  return deleted.map((event) => {
    const title = eventTitle(event);
    const repeats = event.recurrence !== null || event.dateRule != null;
    return {
      id: event.id,
      title,
      details: [
        `${shortDateLabel(event.startDate)}${event.allDay ? '' : ` ${event.startTime}`}${repeats ? ' から繰り返し' : ''}`,
      ],
      deletedAt: event.deletedAt ?? '',
      purgeText: `予定「${title}」を${repeats ? '、すべての回ごと' : ''}完全に削除します。`,
      restore: () => events.restore([event.id]),
      purge: () => events.purge([event.id]),
    };
  });
}

function TrashList({
  name,
  rows,
  onPurge,
}: {
  name: string;
  rows: readonly TrashRow[];
  onPurge: (row: TrashRow) => void;
}) {
  const now = useNow();

  function restore(row: TrashRow) {
    row
      .restore()
      .then(() => {
        showToast({ message: `「${row.title}」を元に戻しました` });
      })
      .catch((error: unknown) => {
        reportActionError(error, '元に戻せませんでした。もう一度お試しください');
      });
  }

  if (rows.length === 0) return null;
  return (
    <section className="mt-5">
      <h3 className="mb-1 text-xs font-semibold text-ink">{name}</h3>
      <ul aria-label={`ゴミ箱の${name}`} className="divide-y divide-line border-y border-line">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <div className="min-w-40 flex-1">
              <p className="text-sm text-ink">
                {row.title}
                {row.details.map((detail) => (
                  <span key={detail} className="ml-2 text-xs text-ink-muted">
                    {detail}
                  </span>
                ))}
              </p>
              <p className="text-xs text-ink-muted">
                {format(new Date(row.deletedAt), 'M月d日 H:mm')} に削除・あと{' '}
                {String(daysUntilPurge(row.deletedAt, now))} 日で完全に削除
              </p>
            </div>
            <Button
              variant="ghost"
              aria-label={`「${row.title}」を元に戻す`}
              onClick={() => {
                restore(row);
              }}
            >
              <RotateCcw aria-hidden="true" className="size-4" />
              元に戻す
            </Button>
            <Button
              variant="ghost"
              className="hover:text-red-700"
              aria-label={`「${row.title}」を完全に削除`}
              onClick={() => {
                onPurge(row);
              }}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              完全に削除
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 「タスク 3 件とノート 1 件」。0 件のものは書かない */
function countText(counts: readonly (readonly [string, number])[]): string {
  return counts
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name} ${String(count)} 件`)
    .join('と');
}

/** ゴミ箱の一覧。元に戻すか、完全に削除できる */
export function TrashSettings() {
  const repositories = useRepositories();
  const tasks = useDeletedTasks();
  const notes = useDeletedNotes();
  const events = useDeletedEvents();
  // ページだけを消したときの、親のノートの名前に使う
  const liveNotes = useNotes();
  const [purging, setPurging] = useState<TrashRow | null>(null);
  const [emptying, setEmptying] = useState(false);

  if (tasks.status === 'error' || notes.status === 'error' || events.status === 'error') {
    return <ErrorState title="ゴミ箱を読み込めませんでした" />;
  }
  if (tasks.status === 'loading' || notes.status === 'loading' || events.status === 'loading') {
    return <LoadingState />;
  }

  const lists = [
    { name: 'タスク', rows: taskRows(tasks.data, repositories) },
    {
      name: 'ノート',
      rows: noteRows(
        notes.data,
        liveNotes.status === 'ready' ? liveNotes.data : [],
        repositories,
      ),
    },
    { name: '予定', rows: eventRows(events.data, repositories) },
  ];
  const empty = lists.every(({ rows }) => rows.length === 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-muted">
          削除したタスク・ノート・予定は {String(TRASH_RETENTION_DAYS)}{' '}
          日間ここに残り、その後自動で完全に削除されます。
        </p>
        {!empty && (
          <Button
            variant="ghost"
            className="hover:text-red-700"
            onClick={() => {
              setEmptying(true);
            }}
          >
            <Trash2 aria-hidden="true" className="size-4" />
            ゴミ箱を空にする
          </Button>
        )}
      </div>
      {empty && <p className="text-sm text-ink-muted">ゴミ箱は空です。</p>}
      {lists.map(({ name, rows }) => (
        <TrashList key={name} name={name} rows={rows} onPurge={setPurging} />
      ))}
      <ConfirmDialog
        open={purging !== null}
        onOpenChange={(open) => {
          if (!open) setPurging(null);
        }}
        title="完全に削除"
        description={purging ? `${purging.purgeText}この操作は元に戻せません。` : ''}
        confirmLabel="完全に削除する"
        danger
        onConfirm={async () => {
          if (!purging) return;
          await purging.purge();
          showToast({ message: `「${purging.title}」を完全に削除しました` });
        }}
      />
      <ConfirmDialog
        open={emptying}
        onOpenChange={setEmptying}
        title="ゴミ箱を空にする"
        description={`ゴミ箱の${countText([
          ['タスク', tasks.data.length],
          ['ノート', notes.data.length],
          ['予定', events.data.length],
        ])}をすべて完全に削除します。この操作は元に戻せません。`}
        confirmLabel="空にする"
        danger
        onConfirm={async () => {
          await takeSnapshotBefore(repositories, 'beforeDelete');
          const purged = countText([
            ['タスク', await repositories.tasks.purge(tasks.data.map((task) => task.id))],
            ['ノート', await repositories.notes.purge(notes.data.map((note) => note.id))],
            ['予定', await repositories.events.purge(events.data.map((event) => event.id))],
          ]);
          showToast({ message: `${purged}を完全に削除しました` });
        }}
      />
    </div>
  );
}
