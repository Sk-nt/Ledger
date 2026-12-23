import type { ReactNode } from 'react';

import { cx } from '../../lib/cx';

/**
 * 画面の余白と最大幅をそろえる（上の余白は控えめにし、横幅は広く使う）。
 * fill にすると画面の高さぴったりにし、大枠はスクロールさせない（タスクの画面。一覧の中だけがスクロールする）
 * wide にすると、大きな画面で横の余白を減らして、さらに広く使う（Inbox のカード）
 */
export function PageContainer({
  children,
  fill = false,
  wide = false,
}: {
  children: ReactNode;
  fill?: boolean;
  wide?: boolean;
}) {
  return (
    <div
      className={cx(
        'mx-auto w-full px-5 py-4 sm:px-8 md:py-6',
        wide ? 'max-w-[100rem]' : 'max-w-7xl',
        fill && 'flex h-full flex-col',
      )}
    >
      {children}
    </div>
  );
}
