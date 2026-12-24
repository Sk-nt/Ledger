import type { ReactNode } from 'react';
import { cx } from '../../../lib/cx';
import { TOOL_BUTTON_CLASS } from './toolbarClass';

export function Separator() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />;
}

/** 書式の付け外しのボタン（付いているかを aria-pressed で伝える） */
export function MarkButton({
  label,
  shortcut,
  pressed,
  onPress,
  children,
}: {
  label: string;
  shortcut?: string;
  pressed: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut === undefined ? label : `${label}（${shortcut}）`}
      // 押しても本文の選択範囲が外れないよう、フォーカスを移さない
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onPress}
      className={cx(TOOL_BUTTON_CLASS, pressed && 'bg-ai-soft text-ai')}
    >
      {children}
    </button>
  );
}

/** 押すと 1 回だけ働くボタン */
export function ActionButton({
  label,
  title = label,
  disabled = false,
  onPress,
  children,
}: {
  label: string;
  title?: string;
  disabled?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      disabled={disabled}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onPress}
      className={TOOL_BUTTON_CLASS}
    >
      {children}
    </button>
  );
}
