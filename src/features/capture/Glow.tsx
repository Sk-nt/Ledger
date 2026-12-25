import { cx } from '../../lib/cx';

/** 書いたものが入った所を薄い青で示す面（ふだんは見えない。flyToList.ts が動かす）。親は relative isolate にする */
export function Glow({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      data-glow
      className={cx('pointer-events-none absolute -z-10 bg-ai-soft opacity-0', className)}
    />
  );
}
