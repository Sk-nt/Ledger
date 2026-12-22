import { useState } from 'react';
import { TrashIcon as Trash } from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { TRASH_RETENTION_DAYS } from '../../domain/trash';
import type { Task } from '../../domain/types';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteDoneTasksWithUndo } from './taskActions';

/**
 * 完了したタスクをすべて削除するボタン（2026-12-21 の依頼）。確かめてからゴミ箱に入れる。
 * 対象は「完了したタスク」の一覧・「完了」の画面と同じタスク（useDoneTasks。完了したものがないときは押せない）。
 * compact は「すべてのタスク」の下の一覧の見出しに置く、アイコンだけの形
 */
export function DeleteDoneTasksButton({
  tasks: done,
  compact = false,
}: {
  tasks: readonly Task[];
  compact?: boolean;
}) {
  const repositories = useRepositories();
  const [open, setOpen] = useState(false);
  // 「完了したタスク」の一覧の開け閉めのボタンと名前が重ならないように、「完了したもの」と言う
  const label = '完了したものをすべて削除';

  return (
    <>
      {compact ? (
        <button
          type="button"
          aria-label={label}
          title={label}
          disabled={done.length === 0}
          onClick={() => {
            setOpen(true);
          }}
          className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-red-700 disabled:pointer-events-none disabled:opacity-40"
        >
          <Trash aria-hidden="true" className="size-4" />
        </button>
      ) : (
        <Button
          variant="ghost"
          disabled={done.length === 0}
          onClick={() => {
            setOpen(true);
          }}
          className="text-red-700"
        >
          <Trash aria-hidden="true" className="size-4" />
          すべて削除
          <span className="sr-only">（完了したタスク）</span>
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={`完了したタスク ${String(done.length)} 件を、サブタスクと一緒にゴミ箱に移します。${String(TRASH_RETENTION_DAYS)} 日間は設定の「ゴミ箱」から元に戻せます。`}
        confirmLabel="削除する"
        danger
        onConfirm={() => deleteDoneTasksWithUndo(repositories, done)}
      />
    </>
  );
}
