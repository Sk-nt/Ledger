import type { KeyboardEvent, MouseEvent } from 'react';
import { cx } from '../lib/cx';

/** タスクの期日と同じ見た目（予定の日付もこれにそろえる。2026-12-21 の依頼） */
export const DATE_PICKER_CLASS =
  'min-h-8 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink hover:border-ink/40 focus:border-ai disabled:opacity-40';

/** カレンダーを開く（開けないブラウザ・場面では何もしない） */
function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // 古いブラウザや、ユーザーの操作でない呼び出しでは開けない
  }
}

/**
 * 日付の欄（2026-12-21 の依頼）。文字では入力させず、カレンダーから選ぶだけにする。
 * - 押す・Enter・Space・↓ でカレンダーを開く
 * - Delete・Backspace で空にする（required でなければ）
 * - 空のときは「年/月/日」などの既定の文字ではなく「----/--/--」と見せる
 */
export function DatePickerInput({
  value,
  onChange,
  id,
  label,
  required = false,
  disabled = false,
  min,
  className,
}: {
  /** 'yyyy-MM-dd'。空なら '' */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  /** 見える label がないときの名前 */
  label?: string;
  required?: boolean;
  disabled?: boolean;
  /** 選べるいちばん前の日 */
  min?: string;
  className?: string;
}) {
  const empty = value === '';

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Tab（フォーカスの移動）と Esc（小窓を閉じる）はそのまま
    if (event.key === 'Tab' || event.key === 'Escape') return;
    event.preventDefault();
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      openPicker(event.currentTarget);
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && !required) {
      onChange('');
    }
  }

  function handleClick(event: MouseEvent<HTMLInputElement>) {
    openPicker(event.currentTarget);
  }

  return (
    <span className="relative inline-flex">
      <input
        id={id}
        type="date"
        aria-label={label}
        required={required}
        disabled={disabled}
        min={min}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        onPaste={(event) => {
          event.preventDefault();
        }}
        className={cx(
          DATE_PICKER_CLASS,
          'cursor-pointer',
          // 空のときは、ブラウザの「yyyy/mm/dd」の文字を透明にして隠し、「----/--/--」を重ねる
          // （中の文字の部分だけを消す書き方は効かないことがあったので、欄の文字の色ごと消す。2026-12-21）
          empty && 'text-transparent',
          className,
        )}
      />
      {empty && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-sm text-ink-muted tabular-nums"
        >
          ----/--/--
        </span>
      )}
    </span>
  );
}
