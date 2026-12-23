import type { ClipboardEvent, KeyboardEvent, RefObject } from 'react';
import { captureEntry, splitCaptureLines, type CaptureEntry } from '../../domain/capture';
import { captureDraftStore, EMPTY_DRAFT, useCaptureDraft } from '../../state/captureDraft';
import { useMediaQuery } from '../../state/media';

/** 指で操作する端末（Shift＋Enter を押せないので、メモの Enter は改行にする） */
const TOUCH_QUERY = '(pointer: coarse)';

/** Inbox の入力欄（タイトルとメモ）。Enter でカードにする */
export function CaptureForm({
  titleRef,
  onAdd,
}: {
  titleRef: RefObject<HTMLInputElement | null>;
  /** 保存し、保存できなかったものを返す */
  onAdd: (entries: readonly CaptureEntry[]) => Promise<CaptureEntry[]>;
}) {
  const draft = useCaptureDraft();
  const { setDraft } = captureDraftStore.getState();
  const touch = useMediaQuery(TOUCH_QUERY);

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
    titleRef.current?.focus();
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
    // タイトルに複数行を貼ったら、1 行を 1 枚のカードにする
    event.preventDefault();
    const input = event.currentTarget;
    const start = input.selectionStart ?? draft.title.length;
    const end = input.selectionEnd ?? draft.title.length;
    const lines = splitCaptureLines(draft.title.slice(0, start) + text + draft.title.slice(end));
    setDraft({ ...draft, title: '' });
    void add(lines.map((line) => captureEntry(line)).filter((entry) => entry !== null));
  }

  return (
    // 入力中の強調は、欄ではなく外側の枠に付ける（枠が二重に見えないように）
    <div className="rounded-xl bg-paper-raised px-4 py-2 ring-1 ring-line has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ai">
      <input
        ref={titleRef}
        aria-label="タイトル"
        placeholder="思いついたことを書いて Enter"
        autoComplete="off"
        enterKeyHint="done"
        value={draft.title}
        onChange={(event) => {
          setDraft({ ...draft, title: event.target.value });
        }}
        onKeyDown={handleEnter}
        onPaste={handlePaste}
        className="block min-h-10 w-full bg-transparent text-base text-ink placeholder:text-ink-muted focus-visible:outline-hidden"
      />
      <textarea
        aria-label="メモ"
        placeholder={touch ? 'メモ' : 'メモ（改行は Shift＋Enter）'}
        rows={1}
        value={draft.memo}
        onChange={(event) => {
          setDraft({ ...draft, memo: event.target.value });
        }}
        onKeyDown={(event) => {
          if (event.shiftKey || touch) return;
          handleEnter(event);
        }}
        className="block max-h-60 w-full resize-none field-sizing-content bg-transparent py-2 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus-visible:outline-hidden"
      />
    </div>
  );
}
