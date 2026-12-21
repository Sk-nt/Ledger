import type { Project } from '../../domain/types';
import { COLOR_STYLES } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { lucideIconOf } from './projectIcons';

/**
 * プロジェクトの印（2026-12-21 の依頼）：Lucide のアイコン（プロジェクトの色で描く）か絵文字のどちらか 1 つだけ。
 * 色の丸と絵文字を並べるのはやめた。飾りなので読み上げない（名前は横の文字で読む）
 */
export function ProjectIcon({
  project,
  className,
}: {
  project: Pick<Project, 'icon' | 'color'>;
  className?: string;
}) {
  const lucide = lucideIconOf(project.icon);
  if (lucide === null) {
    return (
      <span
        aria-hidden="true"
        className={cx(
          'inline-flex size-4 shrink-0 items-center justify-center text-sm leading-none',
          className,
        )}
      >
        {project.icon}
      </span>
    );
  }
  const { Icon } = lucide;
  return (
    <Icon
      aria-hidden="true"
      size="1em"
      strokeWidth={1.75}
      className={cx('size-4 shrink-0', COLOR_STYLES[project.color].text, className)}
    />
  );
}
