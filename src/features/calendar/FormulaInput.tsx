import * as Popover from '@radix-ui/react-popover';
import { Fragment, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { INVALID_FORMULA } from '../../domain/dateRule';
import {
  applyCandidate,
  callAt,
  suggestFormula,
  type FormulaCandidate,
} from '../../domain/formulaSuggest';
import { cx } from '../../lib/cx';

/**
 * 式に使う記号と、調べている日の D。
 * <> <= >= は、< > = を続けて押せば書けるので置かない（2026-12-22 の依頼）
 */
const SYMBOLS: readonly { text: string; label: string }[] = [
  { text: 'D', label: '調べている日' },
  { text: '=', label: '等しい' },
  { text: '<', label: 'より小さい' },
  { text: '>', label: 'より大きい' },
  { text: '+', label: '足す' },
  { text: '-', label: '引く' },
  { text: '*', label: 'かける' },
  { text: '/', label: '割る' },
  { text: '(', label: 'かっこを開く' },
  { text: ')', label: 'かっこを閉じる' },
  { text: ',', label: '引数の区切り' },
];

/**
 * 式の入力欄（2026-12-22 の依頼）。
 * - 関数を途中まで書くと候補を出す。↑↓ で選び、Tab（Enter でも）で決める。Esc で候補だけを閉じる
 * - 関数のかっこの中では、その関数の書き方を出し、いま書いている引数を太字にする
 * - 上の記号のボタンは、カーソルの位置に入れる
 * - 無効な式のまま確定（Enter・保存）したときだけ、欄をシェイクして知らせる（2026-12-24 の依頼）
 */
export function FormulaInput({
  id,
  value,
  invalid,
  onChange,
}: {
  id: string;
  value: string;
  /** 式が無効か（空は含めない） */
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const listId = useId();
  const callId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  /** 最後に分かっている選択の範囲。まだ欄にさわっていなければ null（末尾に入れる） */
  const selection = useRef<{ start: number; end: number } | null>(null);
  /** 文字を入れたあとに置くカーソルの位置 */
  const pendingCaret = useRef<number | null>(null);
  /** 補助を出すカーソルの位置（欄の外にいる・Esc で閉じたときは null） */
  const [caret, setCaret] = useState<number | null>(null);
  /** 関数の候補を出すか。文字を打ったときだけ出し、カーソルを動かしただけでは出さない */
  const [suggesting, setSuggesting] = useState(false);
  const [active, setActive] = useState(0);
  const [focusedSymbol, setFocusedSymbol] = useState(0);
  const [shaking, setShaking] = useState(false);

  const suggestion = caret !== null && suggesting ? suggestFormula(value, caret) : null;
  const items = suggestion?.items ?? [];
  const open = items.length > 0;
  const call = caret === null ? null : callAt(value, caret);
  const optionId = (index: number) => `${listId}-${String(index)}`;

  // 値が変わって描き直したあとに、カーソルを入れた文字の後ろへ置く
  useLayoutEffect(() => {
    const position = pendingCaret.current;
    if (position === null) return;
    pendingCaret.current = null;
    inputRef.current?.setSelectionRange(position, position);
  }, [value]);

  // 無効な間は、フォームの保存が通らないようにする（確定したときに、下の onInvalid が呼ばれる）
  useLayoutEffect(() => {
    inputRef.current?.setCustomValidity(invalid ? INVALID_FORMULA : '');
  }, [invalid]);

  function replace(text: string, position: number) {
    selection.current = { start: position, end: position };
    inputRef.current?.focus();
    setSuggesting(false);
    setCaret(position);
    if (text === value) {
      inputRef.current?.setSelectionRange(position, position);
      return;
    }
    pendingCaret.current = position;
    onChange(text);
  }

  function choose(item: FormulaCandidate) {
    if (suggestion === null) return;
    const next = applyCandidate(value, suggestion, item);
    replace(next.text, next.caret);
  }

  function insertSymbol(text: string) {
    const { start, end } = selection.current ?? { start: value.length, end: value.length };
    replace(value.slice(0, start) + text + value.slice(end), start + text.length);
  }

  function move(index: number) {
    setActive(index);
    document.getElementById(optionId(index))?.scrollIntoView({ block: 'nearest' });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 変換中のキーと、Ctrl＋Enter（保存）・Shift＋Tab（前の欄へ）などは、そのまま通す
    if (event.nativeEvent.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const item = items[active];
    if (open && event.key === 'ArrowDown') {
      event.preventDefault();
      move((active + 1) % items.length);
    } else if (open && event.key === 'ArrowUp') {
      event.preventDefault();
      move((active - 1 + items.length) % items.length);
    } else if (item && event.key === 'Tab') {
      event.preventDefault();
      choose(item);
    } else if (item && event.key === 'Enter' && !value.endsWith(item.insert)) {
      // もう書き終わっている D などのときは、Enter をふつうの保存として通す
      event.preventDefault();
      choose(item);
    } else if (event.key === 'Enter' && !event.currentTarget.checkValidity()) {
      // フォームの外（タスクの編集）や、タイトルが空で保存を押せないときも知らせる
      event.preventDefault();
    }
  }

  function handleSymbolKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const last = SYMBOLS.length - 1;
    const targets: Partial<Record<string, number>> = {
      ArrowRight: focusedSymbol === last ? 0 : focusedSymbol + 1,
      ArrowLeft: focusedSymbol === 0 ? last : focusedSymbol - 1,
      Home: 0,
      End: last,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setFocusedSymbol(next);
    event.currentTarget.querySelectorAll('button')[next]?.focus();
  }

  return (
    <div className="space-y-1.5">
      {/* Tab で 1 つずつ止まらないよう、まとめて 1 か所にし、中は ←→ で動く */}
      <div
        role="toolbar"
        aria-label="式の記号"
        onKeyDown={handleSymbolKeyDown}
        className="flex flex-wrap gap-1"
      >
        {SYMBOLS.map((symbol, index) => (
          <button
            key={symbol.text}
            type="button"
            tabIndex={index === focusedSymbol ? 0 : -1}
            aria-label={`${symbol.text} ${symbol.label}`}
            title={symbol.label}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onFocus={() => {
              setFocusedSymbol(index);
            }}
            onClick={() => {
              insertSymbol(symbol.text);
            }}
            className="inline-flex size-8 items-center justify-center rounded-md bg-paper-raised font-mono text-sm text-ink ring-1 ring-line hover:bg-paper-sunken"
          >
            {symbol.text}
          </button>
        ))}
      </div>

      <Popover.Root
        open={open || call !== null}
        onOpenChange={(next) => {
          if (!next) setCaret(null);
        }}
      >
        <Popover.Anchor asChild>
          <input
            ref={inputRef}
            id={id}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={open ? optionId(active) : undefined}
            aria-describedby={call ? callId : undefined}
            value={value}
            placeholder="例：=MOD(DAY(D),10)=5"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => {
              const { value: text, selectionStart, selectionEnd } = event.target;
              const start = selectionStart ?? text.length;
              selection.current = { start, end: selectionEnd ?? start };
              setActive(0);
              setCaret(start);
              setSuggesting(true);
              onChange(text);
            }}
            onSelect={(event) => {
              const { selectionStart, selectionEnd, value: text } = event.currentTarget;
              const start = selectionStart ?? text.length;
              const end = selectionEnd ?? start;
              // 打たずにカーソルを動かしたら、候補は閉じ、引数の表示はその位置に合わせる
              if (selection.current?.start !== start || selection.current.end !== end) {
                setSuggesting(false);
                setCaret(start);
              }
              selection.current = { start, end };
            }}
            onKeyDown={handleKeyDown}
            data-formula=""
            onInvalid={(event) => {
              // ブラウザの吹き出しは出さず、欄に戻してシェイクする
              event.preventDefault();
              event.currentTarget.focus();
              setShaking(true);
            }}
            onAnimationEnd={() => {
              setShaking(false);
            }}
            onBlur={() => {
              setCaret(null);
            }}
            className={cx(
              'min-h-9 w-full rounded-md border border-line bg-paper-raised px-3 font-mono text-sm text-ink',
              shaking && 'animate-shake',
            )}
          />
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            role="group"
            aria-label="式の入力の補助"
            align="start"
            sideOffset={4}
            collisionPadding={12}
            // 候補を出しても閉じても、入力欄から動かさない
            onOpenAutoFocus={(event) => {
              event.preventDefault();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
            }}
            // 欄の中を押してカーソルを動かしても閉じない（欄から離れたときは onBlur で閉じる）
            onInteractOutside={(event) => {
              event.preventDefault();
            }}
            style={{ maxHeight: 'min(16rem, var(--radix-popover-content-available-height))' }}
            className="z-50 w-(--radix-popover-trigger-width) min-w-64 overflow-y-auto rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line focus:outline-none"
          >
            {call && (
              <div
                id={callId}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                className={cx('px-2 py-1.5 text-ink', open && 'mb-1 border-b border-line')}
              >
                <span className="block font-mono text-sm">
                  {`${call.name}(`}
                  {call.params.map((param, index) => (
                    <Fragment key={param}>
                      {index > 0 && ', '}
                      {index === call.active ? (
                        <strong className="font-bold">{param}</strong>
                      ) : (
                        <span className="text-ink-muted">{param}</span>
                      )}
                    </Fragment>
                  ))}
                  )
                </span>
                <span className="block text-xs">{call.description}</span>
              </div>
            )}
            {open && (
              <div id={listId} role="listbox" aria-label="関数の候補">
                {items.map((item, index) => (
                  <div
                    key={item.name}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    // 押しても入力欄からフォーカスを外さない
                    onMouseDown={(event) => {
                      event.preventDefault();
                    }}
                    onClick={() => {
                      choose(item);
                    }}
                    className={cx(
                      'cursor-pointer rounded-md px-2 py-1.5 text-ink',
                      index === active ? 'bg-ai-soft' : 'hover:bg-paper-sunken',
                    )}
                  >
                    <span className="block font-mono text-sm">{item.syntax}</span>
                    <span className="block text-xs">{item.description}</span>
                  </div>
                ))}
              </div>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
