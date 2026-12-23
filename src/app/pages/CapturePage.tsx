import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '../../components/PageHeader';
import { Button } from '../../components/ui/Button';
import { ErrorState, LoadingState } from '../../components/ui/States';
import { splitCaptureLines } from '../../domain/capture';
import { sortByOrder } from '../../domain/order';
import type { ID } from '../../domain/types';
import { captureLines } from '../../features/capture/captureActions';
import { CaptureRow } from '../../features/capture/CaptureRow';
import { DecideCard } from '../../features/capture/DecideCard';
import { captureDraftStore, useCaptureDraft } from '../../state/captureDraft';
import { useToday } from '../../state/clock';
import { useTasks, useUndecidedTasks } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { PageContainer } from './PageContainer';

/** 全部決め終わったとき */
function AllDecided({ onBack }: { onBack: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <section className="rounded-xl bg-paper-raised p-8 text-center ring-1 ring-line">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-ink focus:outline-none"
      >
        頭の中が空になりました
      </h2>
      <p className="mt-2 text-sm text-ink-muted">書いたことは、Ledger が覚えています。</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" onClick={onBack}>
          続けて書き出す
        </Button>
        <Link
          to="/"
          className="inline-flex min-h-9 items-center rounded-md px-3 text-sm text-ink underline underline-offset-2 hover:bg-paper-sunken"
        >
          すべてのタスクを見る
        </Link>
      </div>
    </section>
  );
}

/**
 * 書き出しの画面（2026-12-23 の依頼）：頭の中にあることを 1 行ずつ全部書き、
 * 書き終わってから、日付のないものだけを 1 件ずつ「いつやりますか？」と聞く
 */
export function CapturePage() {
  const repositories = useRepositories();
  const today = useToday();
  const undecided = useUndecidedTasks();
  const tasks = useTasks();
  const draft = useCaptureDraft();
  const { setDraft } = captureDraftStore.getState();
  const [deciding, setDeciding] = useState(false);
  // 日付を読み取った行はすぐふつうのタスクになるので、この画面を開いている間だけ一覧に残す
  const [datedIds, setDatedIds] = useState<ReadonlySet<ID>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);

  const ready = undecided.status === 'ready' && tasks.status === 'ready';
  useEffect(() => {
    if (ready && !deciding) inputRef.current?.focus();
  }, [ready, deciding]);

  const keep = (ids: readonly ID[]) => {
    if (ids.length > 0) setDatedIds((current) => new Set([...current, ...ids]));
  };

  async function add(text: string) {
    const lines = splitCaptureLines(text);
    // 続けて打てるよう、保存を待たずに欄を空ける
    setDraft('');
    if (lines.length === 0) return;
    const { datedIds: ids, failed } = await captureLines(repositories, lines, today);
    keep(ids);
    if (failed.length > 0) {
      setDraft([captureDraftStore.getState().draft, ...failed].filter((s) => s !== '').join(' '));
    }
  }

  if (undecided.status === 'error' || tasks.status === 'error') {
    return (
      <PageContainer>
        <ErrorState title="書き出したものを読み込めませんでした" />
      </PageContainer>
    );
  }
  if (undecided.status !== 'ready' || tasks.status !== 'ready') return <LoadingState />;

  // 2 つの一覧は別々に届くので、期日を付け外しした直後に同じものが 2 行出ないよう ID でまとめる
  const byId = new Map(
    [...tasks.data.filter((task) => datedIds.has(task.id)), ...undecided.data].map((task) => [
      task.id,
      task,
    ]),
  );
  const rows = sortByOrder([...byId.values()]);
  const [next] = undecided.data;
  const back = () => {
    setDeciding(false);
  };

  return (
    <PageContainer>
      <div className="mx-auto max-w-xl">
        <PageHeader
          title="書き出し"
          description={deciding ? '1 件ずつ決めます' : '頭の中にあることを、全部どうぞ'}
        />
        {deciding ? (
          next === undefined ? (
            <AllDecided onBack={back} />
          ) : (
            <DecideCard
              task={next}
              remaining={undecided.data.length}
              today={today}
              onBack={back}
            />
          )
        ) : (
          <>
            <div className="divide-y divide-line rounded-xl bg-paper-raised ring-1 ring-line">
              {rows.length > 0 && (
                <ul aria-label="書き出したもの" className="divide-y divide-line">
                  {rows.map((task) => (
                    <CaptureRow
                      key={task.id}
                      task={task}
                      today={today}
                      onDated={(dated) => {
                        keep([dated.id]);
                      }}
                      onDone={() => {
                        inputRef.current?.focus();
                      }}
                    />
                  ))}
                </ul>
              )}
              <input
                ref={inputRef}
                aria-label="書き出すこと"
                placeholder="思いついたことを書いて Enter"
                autoComplete="off"
                enterKeyHint="enter"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  void add(draft);
                }}
                onPaste={(event) => {
                  const text = event.clipboardData.getData('text/plain');
                  if (!/[\r\n]/.test(text.trim())) return;
                  // 複数行を貼ったら、1 行を 1 件にする
                  event.preventDefault();
                  const input = event.currentTarget;
                  const start = input.selectionStart ?? draft.length;
                  const end = input.selectionEnd ?? draft.length;
                  void add(draft.slice(0, start) + text + draft.slice(end));
                }}
                className="block min-h-12 w-full rounded-xl bg-transparent px-3 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ai"
              />
            </div>
            {(rows.length > 0 || draft.trim() !== '') && (
              <div className="mt-4 flex items-center justify-between gap-3">
                <p className="text-sm text-ink-muted">{rows.length} 件</p>
                <Button
                  variant="primary"
                  onClick={() => {
                    // 書きかけの 1 行も入れてから、決める画面へ進む
                    void add(draft).then(() => {
                      setDeciding(true);
                    });
                  }}
                >
                  全部出した
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}
