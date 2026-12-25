import { useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { TextAlignLeftIcon as MemoIcon } from '../../components/icons';
import { captureEntry, splitCaptureLines, type CaptureEntry } from '../../domain/capture';
import { cx } from '../../lib/cx';
import { captureDraftStore, EMPTY_DRAFT, useCaptureDraft } from '../../state/captureDraft';
import { useMediaQuery } from '../../state/media';

/** 指で操作する端末（Shift＋Enter を押せないので、メモの Enter は改行にする） */
const TOUCH_QUERY = '(pointer: coarse)';

/**
 * Inbox の入力欄。Enter で書き込む。メモは、右端のボタンかタイトルでの Tab で開く（2026-12-25 の依頼）
 */
export function CaptureForm({
  titleRef,
  onAdd,
  onStart,
}: {
  titleRef: RefObject<HTMLInputElement | null>;
  /** 保存し、保存できなかったものを返す */
  onAdd: (entries: readonly CaptureEntry[]) => Promise<CaptureEntry[]>;
  /** 次のものを書き始めた（前に書いたものの返事を消す） */
  onStart: () => void;
}) {
  const draft = useCaptureDraft();
  const { setDraft } = captureDraftStore.getState();
  const touch = useMediaQuery(TOUCH_QUERY);
  const [memoOpen, setMemoOpen] = useState(false);
  const memoRef = useRef<HTMLTextAreaElement>(null);
  const memoButtonRef = useRef<HTMLButtonElement>(null);
  const memoText = draft.memo.trim();
  // 閉じていても、書いてあることが分かるようにする
  const hasMemo = memoText !== '' && !memoOpen;

  function openMemo() {
    onStart();
    // 欄を出してから、すぐ続きを書けるように末尾へ入る
    flushSync(() => {
      setMemoOpen(true);
    });
    const memo = memoRef.current;
    memo?.focus();
    memo?.setSelectionRange(memo.value.length, memo.value.length);
  }

  function closeMemo() {
    setMemoOpen(false);
    titleRef.current?.focus();
  }

  async function add(entries: readonly CaptureEntry[]) {
    const failed = await onAdd(entries);
    const [first] = failed;
    if (first === undefined) return;
    // 書いたものをなくさない：保存できなかったものは入力欄へ戻す（書き始めていれば、メモの後ろに足す）
    const current = captureDraftStore.getState().draft;
    if (failed.length === 1 && current.title === '' && current.memo === '') {
      setDraft({ title: first.title, memo: first.body });
      return;
    }
    const lost = failed.flatMap((entry) => [entry.title, entry.body]);
    setDraft({
      title: current.title,
      memo: [current.memo, ...lost].filter((text) => text !== '').join('\n'),
    });
  }

  function submit() {
    const entry = captureEntry(draft.title, draft.memo);
    if (entry === null) return;
    // 続けて書けるよう、保存を待たずに欄を空けてタイトルへ戻る
    setDraft(EMPTY_DRAFT);
    closeMemo();
    void add([entry]);
  }

  function handleEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData('text/plain');
    if (!/[\r\n]/.test(text.trim())) return;
    // タイトルに複数行を貼ったら、1 行を 1 件にする
    event.preventDefault();
    const input = event.currentTarget;
    const start = input.selectionStart ?? draft.title.length;
    const end = input.selectionEnd ?? draft.title.length;
    const lines = splitCaptureLines(draft.title.slice(0, start) + text + draft.title.slice(end));
    setDraft({ ...draft, title: '' });
    void add(lines.map((line) => captureEntry(line)).filter((entry) => entry !== null));
  }

  return (
    // 入力中は、青い枠ではなく影でさりげなく示す（2026-12-23 の依頼）
    <div className="relative rounded-xl bg-paper-raised px-4 py-2 ring-1 ring-line transition-shadow focus-within:shadow-lg">
      <input
        ref={titleRef}
        aria-label="タイトル"
        placeholder="タイトル"
        autoComplete="off"
        enterKeyHint="done"
        value={draft.title}
        onChange={(event) => {
          onStart();
          setDraft({ ...draft, title: event.target.value });
        }}
        onKeyDown={(event) => {
          const tab = event.key === 'Tab' && !event.shiftKey && !event.nativeEvent.isComposing;
          // 何も書いていないときの Tab は、ふつうに次の場所へ進む（キーボードだけでも一覧へ行けるように）
          if (tab && !memoOpen && draft.title !== '') {
            event.preventDefault();
            openMemo();
            return;
          }
          handleEnter(event);
        }}
        onPaste={handlePaste}
        className="block min-h-10 w-full bg-transparent pr-24 text-base text-ink placeholder:text-ink-muted focus-visible:outline-hidden"
      />
      {memoOpen && (
        <textarea
          ref={memoRef}
          aria-label="メモ"
          placeholder="メモ"
          rows={1}
          value={draft.memo}
          onChange={(event) => {
            setDraft({ ...draft, memo: event.target.value });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              closeMemo();
              return;
            }
            if (event.shiftKey || touch) return;
            handleEnter(event);
          }}
          onBlur={(event) => {
            // 何も書かずに離れたら畳む（ほかの窓へ移っただけのときと、下のボタンへ移ったときは除く）
            if (memoText !== '' || !document.hasFocus()) return;
            if (event.relatedTarget !== memoButtonRef.current) setMemoOpen(false);
          }}
          className="block max-h-60 w-full resize-none field-sizing-content bg-transparent py-2 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus-visible:outline-hidden"
        />
      )}
      <button
        ref={memoButtonRef}
        type="button"
        aria-expanded={memoOpen}
        onMouseDown={(event) => {
          // 押しただけで欄から離れて畳まれ、続くクリックで開き直さないようにする
          event.preventDefault();
        }}
        title={hasMemo ? memoText : memoOpen ? 'メモを畳む' : 'メモを書く（タイトルのあとに Tab）'}
        onClick={memoOpen ? closeMemo : openMemo}
        className={cx(
          'absolute top-3 right-2.5 inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 text-xs hover:bg-paper-sunken hover:text-ink',
          hasMemo ? 'bg-ai-soft font-semibold text-ink' : 'text-ink-muted',
        )}
      >
        <MemoIcon aria-hidden="true" className="size-4" />
        {hasMemo ? 'メモあり' : 'メモ'}
      </button>
    </div>
  );
}
