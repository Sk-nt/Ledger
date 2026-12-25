import type { DraggableSyntheticListeners } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ReactNode } from 'react';
import type { ID } from '../../domain/types';
import { cx } from '../../lib/cx';

/**
 * 右のパネルのページ 1 件。つかんで上下に動かすと並び替えられる（2026-12-25 の依頼）。
 * つかむ所（渡した listeners を付ける所）は中のリンクだけにする。
 * 外側に付けると、右クリックのメニューの上でマウスを動かしてもドラッグが始まる
 */
export function SortablePage({
  id,
  children,
}: {
  id: ID;
  children: (listeners: DraggableSyntheticListeners) => ReactNode;
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      // 横には動かさない
      style={{
        transform: CSS.Translate.toString(transform === null ? null : { ...transform, x: 0 }),
        transition,
      }}
      className={cx(isDragging && 'relative z-10 rounded-md bg-paper shadow-lg')}
    >
      {children(listeners)}
    </li>
  );
}
