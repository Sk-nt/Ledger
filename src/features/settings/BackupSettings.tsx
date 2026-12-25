import { format } from 'date-fns';
import { DownloadSimpleIcon as Download, UploadSimpleIcon as Upload } from '../../components/icons';
import { useRef, useState, type ChangeEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import {
  backupFileName,
  createBackupFile,
  parseBackup,
  serializeBackup,
  type BackupFile,
} from '../../data/backup/backup';
import { shortDateLabel } from '../../domain/recurrence';
import { DAILY_SNAPSHOTS, OPERATION_SNAPSHOTS } from '../../domain/snapshots';
import { toDateOnly } from '../../lib/date';
import { downloadTextFile } from '../../lib/download';
import { useRepositories } from '../../state/repositoriesContext';
import { takeSnapshotBefore } from '../../state/snapshots';
import { showToast, showUndoToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';
import { ReplaceWarning } from './ReplaceWarning';
import { SnapshotList } from './SnapshotList';

/** 前に書き出した日時（この端末だけ） */
const LAST_EXPORT_KEY = 'ledger:last-export';

function describeContents(backup: BackupFile): string {
  const { tasks, statuses, tags, projects, notes, noteFolders, events } = backup.data;
  const trashed = tasks.filter((task) => task.deletedAt !== null).length;
  const trashNote = trashed > 0 ? `（うちゴミ箱 ${String(trashed)} 件）` : '';
  return `タスク ${String(tasks.length)} 件${trashNote}、ステータス ${String(statuses.length)} 件、タグ ${String(tags.length)} 件、プロジェクト ${String(projects.length)} 件、ノート ${String(notes.length)} 件、フォルダ ${String(noteFolders.length)} 件、予定 ${String(events.length)} 件`;
}

/** 全データを JSON ファイルに書き出す・JSON ファイルから読み込んで置き換える */
export function BackupSettings() {
  const repositories = useRepositories();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ backup: BackupFile; fixes: string[] } | null>(null);
  const [lastExport, setLastExport] = useState(() => localStorage.getItem(LAST_EXPORT_KEY));

  function exportBackup() {
    repositories.backup
      .exportAll()
      .then((data) => {
        const now = new Date();
        downloadTextFile(backupFileName(now), serializeBackup(createBackupFile(data, now)));
        localStorage.setItem(LAST_EXPORT_KEY, now.toISOString());
        setLastExport(now.toISOString());
        showToast({
          message: `バックアップを書き出しました（タスク ${String(data.tasks.length)} 件）`,
        });
      })
      .catch((caught: unknown) => {
        reportActionError(caught, '書き出せませんでした。もう一度お試しください');
      });
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // 同じファイルを選び直しても change が起きるように、選択を空にしておく
    input.value = '';
    if (!file) return;
    setError(null);
    const result = parseBackup(await file.text());
    if (result.ok) {
      setPending({ backup: result.backup, fixes: result.fixes });
    } else {
      setError(`「${file.name}」を読み込めませんでした。${result.error}`);
    }
  }

  async function importBackup(backup: BackupFile) {
    await takeSnapshotBefore(repositories, 'beforeImport');
    // すぐに「元に戻す」が押せるように、置き換える前のデータを持っておく
    const previous = await repositories.backup.exportAll();
    await repositories.backup.replaceAll(backup.data);
    showUndoToast('バックアップを読み込みました', async () => {
      await repositories.backup.replaceAll(previous);
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-muted">
        タスク・ノート・予定など、すべてのデータを 1 つの JSON
        ファイルにまとめます。下の「自動の控え」はこのパソコンの中にあるので、故障に備えて、ときどき書き出しておくと安心です。
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={exportBackup}>
          <Download aria-hidden="true" className="size-4" />
          JSON に書き出す
        </Button>
        <Button
          onClick={() => {
            fileInput.current?.click();
          }}
        >
          <Upload aria-hidden="true" className="size-4" />
          JSON から読み込む
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="バックアップファイルを選ぶ"
          className="hidden"
          onChange={(event) => {
            void readFile(event);
          }}
        />
      </div>
      <p className="text-xs text-ink-muted">
        {lastExport === null
          ? 'まだ書き出していません。'
          : `前に書き出した日：${shortDateLabel(toDateOnly(new Date(lastExport)))}`}
      </p>
      {error !== null && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        title="バックアップを読み込む"
        description={
          pending ? (
            <div className="space-y-2">
              <p>
                {format(new Date(pending.backup.exportedAt), 'yyyy年M月d日 H:mm')}{' '}
                に書き出したデータです。
              </p>
              <p>{describeContents(pending.backup)}</p>
              {pending.fixes.length > 0 && (
                <>
                  <p>つながりの食い違いがあったので、次のように直して読み込みます。</p>
                  <ul className="list-disc pl-5">
                    {pending.fixes.map((fix) => (
                      <li key={fix}>{fix}</li>
                    ))}
                  </ul>
                </>
              )}
              <ReplaceWarning />
            </div>
          ) : null
        }
        confirmLabel="置き換えて読み込む"
        danger
        onConfirm={async () => {
          if (pending) await importBackup(pending.backup);
        }}
      />
      <section className="space-y-2 pt-5">
        <h3 className="text-xs font-semibold text-ink">自動の控え</h3>
        <p className="text-xs text-ink-muted">
          1 日 1 回と、データが大きく入れ替わる操作の前に、自動で控えを取ります。毎日の控えは{' '}
          {String(DAILY_SNAPSHOTS)} 日分、操作の前の控えは新しいものから{' '}
          {String(OPERATION_SNAPSHOTS)} つ残ります。
        </p>
        <SnapshotList />
      </section>
    </div>
  );
}
