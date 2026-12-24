import * as Popover from '@radix-ui/react-popover';
import {
  Fragment,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { EllipsisVerticalIcon as EllipsisVertical } from '../../../components/icons';
import { cx } from '../../../lib/cx';
import { useMediaQuery } from '../../../state/media';
import { Separator } from './ToolbarParts';
import { TOOL_BUTTON_CLASS, TOOL_POPOVER_CLASS } from './toolbarClass';

export interface ToolbarItem {
  key: string;
  node: ReactNode;
  /** 前に区切りの線を入れる */
  separated?: boolean;
  /** 幅（px）。省くとボタン 1 つ分 */
  width?: number;
}

/** ボタン 1 つ（size-8）・すき間（gap-1）・区切りの線の幅 */
const BUTTON_PX = 32;
const GAP_PX = 4;
const SEPARATOR_PX = 9;

/** 1 行に入る数。入りきらなければ、縦の三点リーダーの分を空ける */
function countFitting(items: readonly ToolbarItem[], width: number): number {
  const sizes = items.map(
    (item, index) =>
      (item.width ?? BUTTON_PX) +
      GAP_PX +
      (item.separated && index > 0 ? SEPARATOR_PX + GAP_PX : 0),
  );
  const room = width + GAP_PX;
  if (sizes.reduce((sum, size) => sum + size, 0) <= room) return items.length;
  let used = BUTTON_PX + GAP_PX;
  let count = 0;
  for (const size of sizes) {
    used += size;
    if (used > room) break;
    count += 1;
  }
  return count;
}

/**
 * 書式のボタンの並び。狭い画面では 1 行に収め、入らないものは縦の三点リーダーの中に置く
 * （2026-12-24 の依頼）。広い画面では、これまでどおり折り返してすべて出す
 */
export function OverflowToolbar({
  label,
  items,
  pinned,
  onReturnFocus,
}: {
  label: string;
  items: readonly ToolbarItem[];
  /** いつも右端に出しておくボタン（狭くても三点リーダーに入れない） */
  pinned: ReactNode;
  /** 三点リーダーの欄を閉じて、行き場がなくなったフォーカスを戻す */
  onReturnFocus: () => void;
}) {
  const narrow = !useMediaQuery('(min-width: 768px)');
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const measure = useEffectEvent((element: HTMLElement) => {
    setWidth(element.offsetWidth);
  });
  // はじめの幅は、画面に描く前に測る
  useLayoutEffect(() => {
    if (ref.current) measure(ref.current);
  }, []);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      measure(element);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  const count = narrow ? countFitting(items, width) : items.length;
  const hidden = items.slice(count);
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="flex shrink-0 items-start gap-1 border-b border-line px-2 py-1.5"
    >
      <div
        ref={ref}
        className={cx('flex min-w-0 flex-1 items-center gap-1', !narrow && 'flex-wrap')}
      >
        {items.slice(0, count).map((item, index) => (
          <Fragment key={item.key}>
            {item.separated && index > 0 && <Separator />}
            {item.node}
          </Fragment>
        ))}
        {hidden.length > 0 && (
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                aria-label="ほかの書式"
                title="ほかの書式"
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                className={cx(TOOL_BUTTON_CLASS, 'ml-auto shrink-0')}
              >
                <EllipsisVertical aria-hidden="true" className="size-4" />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={6}
                collisionPadding={8}
                aria-label="ほかの書式"
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  // 小窓や検索の欄へ移ったときは、フォーカスを奪わない
                  if (document.activeElement === document.body) onReturnFocus();
                }}
                className={cx(TOOL_POPOVER_CLASS, 'flex max-w-60 flex-wrap items-center gap-1 p-2')}
              >
                {hidden.map((item) => (
                  <Fragment key={item.key}>{item.node}</Fragment>
                ))}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">{pinned}</div>
    </div>
  );
}
