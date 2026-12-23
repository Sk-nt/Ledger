import type { KeyboardEvent, ReactNode } from 'react';
import { cx } from '../lib/cx';
import { CalendarBlankIcon as CalendarIcon, ClockIcon } from './icons';

/** タスクの期日と同じ見た目（予定の日付・時刻もこれにそろえる。2026-12-21 の依頼） */
export const DATE_PICKER_CLASS =
  'min-h-8 rounded-md border border-ink/20 bg-paper-raised px-2 text-sm text-ink hover:border-ink/40 focus:border-ai disabled:opacity-40';

/** ピッカーを開く（開けないブラウザ・場面では何もしない） */
function openPicker(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    // 古いブラウザや、ユーザーの操作でない呼び出しでは開けない
  }
}

interface PickerProps {
  /** 日付は 'yyyy-MM-dd'、時刻は 'HH:mm'。空なら '' */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  /** 見える label がないときの名前 */
  label?: string;
  required?: boolean;
  disabled?: boolean;
  /** 選べるいちばん前の日（日付だけ） */
  min?: string;
  className?: string;
  /** 日付の文字の代わりに見せる中身。渡すと枠の見た目も付けないので、className で付ける */
  face?: ReactNode;
}

/**
 * 日付・時刻の欄の共通の作り（2026-12-21 の依頼）。
 * 枠ごと 1 つのボタンのように見せ、どこを押してもカレンダー（時刻の一覧）から選ぶ。文字では入力させない。
 * 中身は本物の input（読み上げ・キーボード・テストのため）を、見た目の枠の上に透明に重ねている。
 * 押したときに年・月・日の一部が青く選ばれて見えるのは、透明な input の中なので見えない
 */
function PickerInput({
  type,
  icon,
  shown,
  value,
  onChange,
  id,
  label,
  required = false,
  disabled = false,
  min,
  className,
  face,
}: PickerProps & { type: 'date' | 'time'; icon: ReactNode; shown: string }) {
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

  return (
    <span
      className={cx(
        face === undefined && DATE_PICKER_CLASS,
        'relative inline-flex items-center gap-1.5 focus-within:border-ai focus-within:ring-1 focus-within:ring-ai',
        disabled ? 'opacity-40' : 'cursor-pointer',
        className,
      )}
    >
      {face === undefined ? (
        <>
          <span aria-hidden="true" className={cx('tabular-nums', value === '' && 'text-ink-muted')}>
            {shown}
          </span>
          <span aria-hidden="true" className="text-ink-muted">
            {icon}
          </span>
        </>
      ) : (
        <span aria-hidden="true">{face}</span>
      )}
      <input
        id={id}
        type={type}
        aria-label={label}
        required={required}
        disabled={disabled}
        min={min}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onClick={(event) => {
          // ブラウザ自身のアイコンの動き（開く・閉じる）と重ならないよう、開くのはこちらだけにする
          event.preventDefault();
          openPicker(event.currentTarget);
        }}
        onPaste={(event) => {
          event.preventDefault();
        }}
        // 枠全体に透明に重ねる（どこを押してもこの input に届く）。フォーカスの枠は外側の枠に出す
        // ブラウザ自身のカレンダー・時計のアイコンは消し、アイコンの所を押しても同じく開く（2026-12-21）
        className="absolute inset-0 size-full cursor-pointer opacity-0 focus:outline-none disabled:cursor-default [&::-webkit-calendar-picker-indicator]:hidden"
      />
    </span>
  );
}

/** 日付の欄：カレンダーから選ぶだけ。空なら「----/--/--」 */
export function DatePickerInput(props: PickerProps) {
  return (
    <PickerInput
      {...props}
      type="date"
      icon={<CalendarIcon className="size-4" />}
      shown={props.value === '' ? '----/--/--' : props.value.replaceAll('-', '/')}
    />
  );
}

/** 時刻の欄：時刻の一覧から選ぶだけ。空なら「--:--」 */
export function TimePickerInput(props: Omit<PickerProps, 'min'>) {
  return (
    <PickerInput
      {...props}
      type="time"
      icon={<ClockIcon className="size-4" />}
      shown={props.value === '' ? '--:--' : props.value}
    />
  );
}
