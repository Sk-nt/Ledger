import type { ComponentPropsWithRef } from 'react';
import { cx } from '../../lib/cx';

/** Inbox の行の中の小さなボタンの見た目（日付を選ぶ欄も、これにそろえる） */
export const SMALL_BUTTON_CLASS =
  'inline-flex min-h-7 shrink-0 items-center justify-center gap-1 rounded-lg border border-line bg-paper-raised text-xs whitespace-nowrap text-ink hover:border-ink-muted hover:bg-paper-sunken';

/**
 * plain は枠なし（添え物の操作）、square はアイコンだけの正方形。
 * 押すと行が消えて次の行が上がってくるので、続けて 2 回押したときの 2 回目は、次の行に当てない
 */
export function SmallButton({
  plain = false,
  square = false,
  className,
  onClick,
  ...props
}: ComponentPropsWithRef<'button'> & { plain?: boolean; square?: boolean }) {
  return (
    <button
      type="button"
      className={cx(
        plain
          ? 'inline-flex min-h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-xs text-ink-muted hover:bg-line hover:text-ink'
          : cx(SMALL_BUTTON_CLASS, square ? 'w-7' : 'px-2'),
        className,
      )}
      onClick={(event) => {
        if (event.detail <= 1) onClick?.(event);
      }}
      {...props}
    />
  );
}
