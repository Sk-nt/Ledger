import { format } from 'date-fns';
import { useState } from 'react';
import { ArrowCounterClockwiseIcon as RotateCcw } from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ErrorState, LoadingState } from '../../components/ui/States';
import { DomainError } from '../../domain/errors';
import { shortDateLabel } from '../../domain/recurrence';
import type { SnapshotInfo, SnapshotReason } from '../../domain/snapshots';
import { toDateOnly } from '../../lib/date';
import { useSnapshots } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { showUndoToast } from '../../state/toastStore';
import { ReplaceWarning } from './ReplaceWarning';

const REASON_LABELS: Record<SnapshotReason, string> = {
  daily: '毎日の控え',
  beforeImport: 'バックアップを読み込む前',
  beforeRestore: '控えに戻す前',
  beforeDelete: 'まとめて削除する前',
  beforeColors: '色をそろえる前',
  syncDevice: '同期を始める前の、この端末のデータ',
  syncCloud: '同期を始める前の、クラウドのデータ',
};

function takenAtLabel({ takenAt }: SnapshotInfo): string {
  const date = new Date(takenAt);
  return `${shortDateLabel(toDateOnly(date))} ${format(date, 'H:mm')}`;
}

function countsLabel({ counts }: SnapshotInfo): string {
  return `タスク ${String(counts.tasks)} 件・ノート ${String(counts.notes)} 件・予定 ${String(counts.events)} 件`;
}

/** 自動の控えの一覧。選んだ時点のデータに戻せる（2026-12-25） */
export function SnapshotList() {
  const repositories = useRepositories();
  const snapshots = useSnapshots();
  const [restoring, setRestoring] = useState<SnapshotInfo | null>(null);

  async function restore(info: SnapshotInfo) {
    // 先に中身を取り出す（今の控えを取ると、古い控えが押し出されることがあるため）
    const { data, lostFiles } = await repositories.snapshots.load(info.id);
    try {
      await repositories.snapshots.take('beforeRestore');
    } catch (error: unknown) {
      console.error(error);
      throw new DomainError(
        'validation',
        '今のデータの控えを取れなかったので、戻しませんでした。空き容量を確かめてください',
      );
    }
    const previous = await repositories.backup.exportAll();
    await repositories.backup.replaceAll(data);
    const lost = lostFiles > 0 ? `（写真・PDF ${String(lostFiles)} 件は残っていませんでした）` : '';
    showUndoToast(`${takenAtLabel(info)} の時点に戻しました${lost}`, async () => {
      await repositories.backup.replaceAll(previous);
    });
  }

  if (snapshots.status === 'loading') return <LoadingState />;
  if (snapshots.status === 'error') return <ErrorState title="控えを読み込めませんでした" />;

  return (
    <>
      {snapshots.data.length === 0 ? (
        <p className="text-sm text-ink-muted">控えはまだありません。</p>
      ) : (
        <ul aria-label="自動の控え" className="divide-y divide-line border-y border-line">
          {snapshots.data.map((info) => (
            <li key={info.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <div className="min-w-40 flex-1">
                <p className="text-sm text-ink">
                  {takenAtLabel(info)}
                  <span className="ml-2 text-xs text-ink-muted">{REASON_LABELS[info.reason]}</span>
                </p>
                <p className="text-xs text-ink-muted">{countsLabel(info)}</p>
              </div>
              <Button
                variant="ghost"
                aria-label={`${takenAtLabel(info)} の時点に戻す`}
                onClick={() => {
                  setRestoring(info);
                }}
              >
                <RotateCcw aria-hidden="true" className="size-4" />
                この時点に戻す
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={restoring !== null}
        onOpenChange={(open) => {
          if (!open) setRestoring(null);
        }}
        title="この時点に戻す"
        description={
          restoring ? (
            <div className="space-y-2">
              <p>
                {takenAtLabel(restoring)} のデータです（{countsLabel(restoring)}）。
              </p>
              <ReplaceWarning />
            </div>
          ) : null
        }
        confirmLabel="この時点に戻す"
        danger
        onConfirm={async () => {
          if (restoring) await restore(restoring);
        }}
      />
    </>
  );
}
