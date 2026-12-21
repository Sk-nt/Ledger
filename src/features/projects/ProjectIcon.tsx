import type { Project } from '../../domain/types';
import { COLOR_STYLES } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { projectMarkOf } from './projectIcons';

/**
 * プロジェクトの印（2026-12-21 の依頼）：色の丸・Lucide のアイコン・絵文字のどれか 1 つだけ。
 * 飾りなので読み上げない（名前は横の文字で読む）
 */
export function ProjectIcon({
  project,
  className,
}: {
  project: Pick<Project, 'icon' | 'color'>;
  className?: string;
}) {
  const mark = projectMarkOf(project.icon);
  if (mark.kind === 'lucide') {
    const { Icon } = mark.item;
    return (
      <Icon
        aria-hidden="true"
        size="1em"
        strokeWidth={1.75}
        className={cx('size-4 shrink-0', className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex size-4 shrink-0 items-center justify-center text-sm leading-none',
        className,
      )}
    >
      {mark.kind === 'emoji' ? (
        mark.text
      ) : (
        <span className={cx('size-2.5 rounded-full', COLOR_STYLES[project.color].dot)} />
      )}
    </span>
  );
}
