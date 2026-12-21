import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { cx } from '../../../lib/cx';
import type { Task } from '../../../domain/types';
import { useRepositories } from '../../../state/repositoriesContext';
import { reportActionError } from '../taskActions';

/** 入力が止まってから保存するまでの時間 */
const SAVE_DELAY_MS = 600;

type Mode = 'edit' | 'preview';

/** Markdown の表示は、プレビューを初めて出すときに読み込む */
const MarkdownPreview = lazy(() => import('./MarkdownPreview'));

/** タスクのメモ。入力は自動で保存する。fill のときは残りの高さいっぱいに広げる */
export function MarkdownField({
  task,
  fill = false,
  onChange,
}: {
  task: Task;
  fill?: boolean;
  /** 下書きの編集：入力のたびに渡す（保存はしない） */
  onChange?: (body: string) => void;
}) {
  const repositories = useRepositories();
  return (
    <MarkdownEditor
      initial={task.body}
      fill={fill}
      onInput={onChange}
      onSave={(body) =>
        onChange ? Promise.resolve() : repositories.tasks.update(task.id, { body })
      }
    />
  );
}

/**
 * Markdown の入力欄。「編集」と「プレビュー」を切り替える。入力が止まったら onSave で保存する。
 * 別のものを編集するときは key を変えて作り直すこと（initial は最初の 1 回だけ使う）
 */
export function MarkdownEditor({
  initial,
  onSave,
  heading = 'メモ',
  minHeightClass = 'min-h-48',
  fill = false,
  onInput,
}: {
  initial: string;
  onSave: (body: string) => Promise<unknown>;
  /** 入力のたびに（保存を待たずに）呼ぶ */
  onInput?: (body: string) => void;
  heading?: string;
  minHeightClass?: string;
  /** 親の残りの高さいっぱいに広げ、長いときは中だけをスクロールする */
  fill?: boolean;
}) {
  const labelId = useId();
  const [mode, setMode] = useState<Mode>(initial === '' ? 'edit' : 'preview');
  const [draft, setDraft] = useState(initial);
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  // 保存の関数は描画のたびに変わりうるので、最新のものを覚えておいて使う
  const saveRef = useRef(onSave);
  useEffect(() => {
    saveRef.current = onSave;
  });

  const flush = useCallback(() => {
    window.clearTimeout(timerRef.current);
    const body = pendingRef.current;
    if (body === null) return;
    pendingRef.current = null;
    saveRef.current(body).catch((error: unknown) => {
      reportActionError(error, `${heading}を保存できませんでした。もう一度お試しください`);
    });
  }, [heading]);

  // パネルを閉じたときも、まだ保存していない入力を保存する
  useEffect(() => flush, [flush]);

  function handleChange(value: string) {
    setDraft(value);
    onInput?.(value);
    pendingRef.current = value;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, SAVE_DELAY_MS);
  }

  function switchMode(next: Mode) {
    flush();
    setMode(next);
  }

  const tabClass = (active: boolean) =>
    cx(
      'rounded px-2.5 py-1 text-xs transition-colors',
      active
        ? 'bg-paper-raised text-ink shadow-sm ring-1 ring-line'
        : 'text-ink-muted hover:text-ink',
    );

  return (
    <section
      aria-labelledby={labelId}
      className={fill ? 'flex min-h-0 flex-1 flex-col gap-2' : 'space-y-2'}
    >
      <div className="flex items-center justify-between">
        <h3 id={labelId} className="text-sm font-medium text-ink">
          {heading}
        </h3>
        <div
          role="group"
          aria-label={`${heading}の表示`}
          className="flex gap-1 rounded-md bg-paper-sunken p-0.5"
        >
          <button
            type="button"
            aria-pressed={mode === 'edit'}
            onClick={() => {
              switchMode('edit');
            }}
            className={tabClass(mode === 'edit')}
          >
            編集
          </button>
          <button
            type="button"
            aria-pressed={mode === 'preview'}
            onClick={() => {
              switchMode('preview');
            }}
            className={tabClass(mode === 'preview')}
          >
            プレビュー
          </button>
        </div>
      </div>

      {mode === 'edit' ? (
        <>
          <textarea
            value={draft}
            onChange={(event) => {
              handleChange(event.target.value);
            }}
            onBlur={flush}
            aria-label={heading}
            placeholder={
              'Markdown で書けます。例：\n- [ ] 見積もりを確認\n**太字**、[リンク](https://example.com)'
            }
            className={cx(
              'w-full rounded-md border border-line bg-paper-raised px-3 py-2.5 font-mono text-sm leading-relaxed text-ink placeholder:text-ink-muted/60',
              fill
                ? 'min-h-0 flex-1 resize-none'
                : cx('field-sizing-content resize-y', minHeightClass),
            )}
          />
          <p className="text-xs text-ink-muted">入力した内容は自動で保存されます。</p>
        </>
      ) : draft.trim() === '' ? (
        <p className="rounded-md border border-dashed border-line px-3 py-6 text-center text-sm text-ink-muted">
          {`${heading}はまだありません。「編集」から書けます。`}
        </p>
      ) : (
        <div
          className={cx('markdown rounded-md px-1 py-1', fill && 'min-h-0 flex-1 overflow-y-auto')}
        >
          <Suspense fallback={<p className="text-sm text-ink-muted">読み込み中…</p>}>
            <MarkdownPreview source={draft} />
          </Suspense>
        </div>
      )}
    </section>
  );
}
