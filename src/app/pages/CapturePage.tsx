import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ErrorState, LoadingState } from '../../components/ui/States';
import { isWaiting, type CaptureEntry } from '../../domain/capture';
import type { ID } from '../../domain/types';
import { captureCardId, captureEntries } from '../../features/capture/captureActions';
import { CaptureForm } from '../../features/capture/CaptureForm';
import { CaptureResult } from '../../features/capture/CaptureResult';
import { showLanding } from '../../features/capture/flyToList';
import { TodayEventsCard } from '../../features/capture/TodayEventsCard';
import { TodayTodoCard } from '../../features/capture/TodayTodoCard';
import { UndecidedList } from '../../features/capture/UndecidedList';
import { useToday } from '../../state/clock';
import { useMediaQuery } from '../../state/media';
import { useStatuses, useTasks, useUndecidedTasks } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { PageContainer } from './PageContainer';

/** いま書いたもの。from は書いたときのタイトルの欄の位置（1 件ずつ書いたときだけ。札を飛ばすのに使う） */
interface Created {
  ids: readonly ID[];
  from: DOMRect | null;
}

const NOTHING: Created = { ids: [], from: null };

/**
 * Drop の画面（前の名前は Inbox。2026-12-25 の依頼）。アプリを開くと、最初にここが出る。
 * 上に書く欄、下の左 3 分の 2 に Inbox（まだ決めていないもの）、右 3 分の 1 に「今日やること」と「今日の予定」を並べる
 */
export function CapturePage() {
  const repositories = useRepositories();
  const today = useToday();
  const undecided = useUndecidedTasks();
  const tasks = useTasks();
  const statuses = useStatuses();
  // いま書いたもの（書く欄の下に、どこへ入れたかを出す）
  const [justCreated, setJustCreated] = useState(NOTHING);
  const titleRef = useRef<HTMLInputElement>(null);
  // 指で操作する画面では、書く欄へ自分からは入らない（画面のキーボードが出て、一覧が隠れてしまうため）
  const coarse = useMediaQuery('(pointer: coarse)');
  const navigate = useNavigate();
  const location = useLocation();
  // 検索から選んで来たときは、その編集の窓を開く（2026-12-25）
  const editId = (location.state as { editId?: ID } | null)?.editId;
  const request = editId === undefined ? null : { id: editId, key: location.key };

  const ready =
    undecided.status === 'ready' && tasks.status === 'ready' && statuses.status === 'ready';
  const focusTitle = useEffectEvent(() => {
    if (request === null && !coarse) titleRef.current?.focus();
  });
  useEffect(() => {
    if (ready) focusTitle();
  }, [ready]);

  // 期日を変えた直後は、2 つの一覧の両方に同じものがあることがあるので、ID でまとめる
  const created = new Map(
    [undecided, tasks]
      .flatMap((state) => (state.status === 'ready' ? state.data : []))
      .filter((task) => justCreated.ids.includes(task.id))
      .map((task) => [task.id, task]),
  );
  // 書いたものが一覧に出そろったら、入っていく動きを 1 回だけ見せる（2026-12-25 の依頼）
  const arrived = created.size === justCreated.ids.length ? justCreated.ids.join(' ') : '';
  const shownRef = useRef('');
  const showArrival = useEffectEvent(() => {
    if (shownRef.current === arrived) return;
    shownRef.current = arrived;
    const landings = new Map<HTMLElement, string>();
    for (const task of created.values()) {
      const landing =
        task.dueDate === null
          ? (document.getElementById(captureCardId(task.id)) ??
            document.querySelector<HTMLElement>('[data-capture-more]'))
          : document.querySelector<HTMLElement>(`main [data-task-opener="${task.id}"]`);
      if (landing) landings.set(landing, task.title);
    }
    for (const [landing, title] of landings) showLanding(landing, title, justCreated.from);
  });
  useLayoutEffect(() => {
    if (arrived !== '') showArrival();
  }, [arrived]);

  async function add(entries: readonly CaptureEntry[]): Promise<CaptureEntry[]> {
    const from = entries.length === 1 ? titleRef.current?.getBoundingClientRect() : undefined;
    const { createdIds, failed } = await captureEntries(repositories, entries, today);
    setJustCreated({ ids: createdIds, from: from ?? null });
    return failed;
  }

  function backToInput() {
    setJustCreated(NOTHING);
    if (!coarse) titleRef.current?.focus();
  }

  if (undecided.status === 'error' || tasks.status === 'error' || statuses.status === 'error') {
    return (
      <PageContainer>
        <ErrorState title="Drop を読み込めませんでした" />
      </PageContainer>
    );
  }
  if (undecided.status !== 'ready' || tasks.status !== 'ready' || statuses.status !== 'ready') {
    return <LoadingState />;
  }

  return (
    <PageContainer>
      <header className="pt-4 pb-5 text-center">
        <h1 className="text-2xl font-semibold tracking-wide text-ink">Drop</h1>
        <p className="mt-1 text-sm text-ink-muted">思いついたことを書き出す</p>
      </header>
      {/* メモが開いても、書いた直後の返事が出ても、下の一覧が動かないよう、1 行分をはじめから空けておく */}
      <div className="mx-auto min-h-27 max-w-xl space-y-1">
        <CaptureForm
          titleRef={titleRef}
          onAdd={add}
          onStart={() => {
            setJustCreated(NOTHING);
          }}
        />
        <CaptureResult
          tasks={[...created.values()]}
          askingCount={undecided.data.filter((task) => !isWaiting(task, today)).length}
          today={today}
          onCancel={backToInput}
        />
      </div>
      <div className="@container">
        <div className="grid items-start gap-6 @min-[880px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <UndecidedList
            tasks={undecided.data}
            today={today}
            request={request}
            onRequestDone={() => {
              // 読み込み直したときに、また窓が開かないようにする
              void navigate('/inbox', { replace: true, state: null });
            }}
            onDone={backToInput}
          />
          <div className="grid min-w-0 gap-5">
            <TodayTodoCard tasks={tasks.data} statuses={statuses.data} today={today} />
            <TodayEventsCard today={today} />
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
