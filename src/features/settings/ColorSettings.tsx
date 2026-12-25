import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import type { SavedColor } from '../../data/repositories';
import { ownColor, type Colored } from '../../domain/taskColor';
import {
  useDeletedEvents,
  useDeletedTasks,
  useEvents,
  useTasks,
  useUndecidedTasks,
} from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { takeSnapshotBefore } from '../../state/snapshots';
import { showUndoToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';

/**
 * 今ある予定とタスクの色を、リストとプロジェクトの色にそろえる（2026-12-25）。
 * 前の自動の色は、選んだ色と同じ形で保存していて見分けられないので、押したときだけまとめて変える
 */
export function ColorSettings() {
  const repositories = useRepositories();
  // そろえるのは、Inbox とゴミ箱の中のものも含めたすべて
  const all = [useTasks(), useUndecidedTasks(), useDeletedTasks(), useEvents(), useDeletedEvents()];
  // そろえた直後だけ、同じ場所のボタンで元に戻せる（画面を離れたあとは、自動の控えから）
  const [before, setBefore] = useState<SavedColor[] | null>(null);
  const [busy, setBusy] = useState(false);
  const left = all
    .flatMap((live): readonly Colored[] => (live.status === 'ready' ? live.data : []))
    .filter((item) => ownColor(item) !== null).length;

  async function restore(colors: readonly SavedColor[]) {
    await repositories.colors.restore(colors);
    setBefore(null);
  }

  async function run(action: () => Promise<void>, failure: string) {
    setBusy(true);
    try {
      await action();
    } catch (error: unknown) {
      reportActionError(error, failure);
    }
    setBusy(false);
  }

  async function follow() {
    await takeSnapshotBefore(repositories, 'beforeColors');
    const colors = await repositories.colors.followAll();
    setBefore(colors);
    showUndoToast('予定とタスクの色をそろえました', () => restore(colors));
  }

  return (
    <section aria-labelledby="item-colors-heading" className="space-y-3">
      <h3 id="item-colors-heading" className="text-sm font-medium text-ink">
        予定とタスクの色
      </h3>
      <p className="text-sm text-ink-muted">
        予定はカレンダーリストの色、タスクはプロジェクトの色になります（プロジェクトなしは灰色）。1
        件ずつ選んだ色があれば、その色が先です。
      </p>
      {before !== null ? (
        <div className="space-y-2">
          <p role="status" className="text-sm text-ink">
            色をそろえました。そろえる前のデータは、自動の控えに残っています。
          </p>
          <Button
            disabled={busy}
            onClick={() => {
              void run(() => restore(before), '元に戻せませんでした。もう一度お試しください');
            }}
          >
            元に戻す
          </Button>
        </div>
      ) : left > 0 ? (
        <div className="space-y-2">
          <Button
            disabled={busy}
            onClick={() => {
              void run(follow, '色をそろえられませんでした。もう一度お試しください');
            }}
          >
            今ある色をそろえる
          </Button>
          <p className="text-xs text-ink-muted">
            {`今ある予定とタスク ${String(left)} 件の色を、リストとプロジェクトの色にそろえます。前に自分で選んだ色も変わります。そろえたあとに選んだ色は、そのまま残ります。`}
          </p>
        </div>
      ) : (
        <p className="text-sm text-ink">今ある予定とタスクは、どれもこの色です。</p>
      )}
    </section>
  );
}
