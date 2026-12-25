import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ErrorState, LoadingState } from '../../components/ui/States';
import type { CaptureEntry } from '../../domain/capture';
import { sortByOrder } from '../../domain/order';
import type { ID } from '../../domain/types';
import { captureEntries } from '../../features/capture/captureActions';
import { CaptureCardList } from '../../features/capture/CaptureCardList';
import { CaptureForm } from '../../features/capture/CaptureForm';
import { useToday } from '../../state/clock';
import { useTasks, useUndecidedTasks } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { PageContainer } from './PageContainer';

/**
 * Inbox の画面（2026-12-23 の依頼）：中央の上に見出しと入力欄、その下に書き出したものをカードで並べる。
 * カードは 1 枚ずつ、右上の「…」から整理する
 */
export function CapturePage() {
  const repositories = useRepositories();
  const today = useToday();
  const undecided = useUndecidedTasks();
  const tasks = useTasks();
  // 日付を読み取ったものはすぐふつうのタスクになるので、この画面を開いている間だけ一覧に残す
  const [datedIds, setDatedIds] = useState<ReadonlySet<ID>>(new Set());
  const titleRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  // 検索から選んで来たときは、そのカードの編集の窓を開く（2026-12-25）
  const editId = (location.state as { editId?: ID } | null)?.editId;
  const request = editId === undefined ? null : { id: editId, key: location.key };

  const ready = undecided.status === 'ready' && tasks.status === 'ready';
  const focusTitle = useEffectEvent(() => {
    if (request === null) titleRef.current?.focus();
  });
  useEffect(() => {
    if (ready) focusTitle();
  }, [ready]);

  const keep = (ids: readonly ID[]) => {
    if (ids.length > 0) setDatedIds((current) => new Set([...current, ...ids]));
  };

  async function add(entries: readonly CaptureEntry[]): Promise<CaptureEntry[]> {
    const { datedIds: ids, failed } = await captureEntries(repositories, entries, today);
    keep(ids);
    return failed;
  }

  if (undecided.status === 'error' || tasks.status === 'error') {
    return (
      <PageContainer>
        <ErrorState title="書き出したものを読み込めませんでした" />
      </PageContainer>
    );
  }
  if (undecided.status !== 'ready' || tasks.status !== 'ready') return <LoadingState />;

  // 2 つの一覧は別々に届くので、期日を付け外しした直後に同じものが 2 枚出ないよう ID でまとめる
  const byId = new Map(
    [...tasks.data.filter((task) => datedIds.has(task.id)), ...undecided.data].map((task) => [
      task.id,
      task,
    ]),
  );
  // 書いたものがすぐ入力欄の下に見えるよう、新しいものから並べる
  const shown = sortByOrder([...byId.values()]).reverse();

  return (
    <PageContainer wide>
      <header className="pt-6 pb-5 text-center">
        <h1 className="text-2xl font-semibold tracking-wide text-ink">Inbox</h1>
        <p className="mt-1 text-sm text-ink-muted">思いついたことを書き出す</p>
      </header>
      <div className="mx-auto max-w-xl">
        <CaptureForm titleRef={titleRef} onAdd={add} />
      </div>
      <CaptureCardList
        tasks={shown}
        today={today}
        request={request}
        onRequestDone={() => {
          // 読み込み直したときに、また窓が開かないようにする
          void navigate('/inbox', { replace: true, state: null });
        }}
        onKeep={(id) => {
          keep([id]);
        }}
        onHide={(id) => {
          setDatedIds((current) => new Set([...current].filter((other) => other !== id)));
        }}
        onDone={() => {
          titleRef.current?.focus();
        }}
      />
    </PageContainer>
  );
}
