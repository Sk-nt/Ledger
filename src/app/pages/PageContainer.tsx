import type { ReactNode } from 'react';

import { cx } from '../../lib/cx';

/**
 * 画面の余白と最大幅をそろえる（上の余白は控えめにし、横幅は広く使う）。
 * fill にすると画面の高さぴったりにし、大枠はスクロールさせない（タスクの画面。一覧の中だけがスクロールする）
 */
export function PageContainer({
  children,
  fill = false,
}: {
  children: ReactNode;
  fill?: boolean;
}) {
  return (
    <div
      className={cx(
        'mx-auto w-full max-w-7xl px-5 py-4 sm:px-8 md:py-6',
        fill && 'flex h-full flex-col',
      )}
    >
      {children}
    </div>
  );
}
