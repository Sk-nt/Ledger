import {
  ArchiveIcon as Archive,
  BoxArrowUpIcon as ArchiveRestore,
  ArrowSquareOutIcon as ExternalLink,
} from '../../components/icons';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button';
import { ErrorState, LoadingState } from '../../components/ui/States';
import type { ProjectPatch } from '../../data/repositories';
import { sortByOrder } from '../../domain/order';
import { useProjects, useTasks } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { reportActionError } from '../tasks/taskActions';
import { ColorSelect, NameField } from './SettingsFields';
import { ProjectIcon } from '../projects/ProjectIcon';

/** プロジェクトの一覧。アーカイブしたプロジェクトもここから戻せる */
export function ProjectSettings() {
  const repositories = useRepositories();
  const projects = useProjects();
  const tasks = useTasks();

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    if (tasks.status !== 'ready') return map;
    for (const task of tasks.data) {
      if (task.projectId !== null) map.set(task.projectId, (map.get(task.projectId) ?? 0) + 1);
    }
    return map;
  }, [tasks]);

  if (projects.status === 'loading') return <LoadingState />;
  if (projects.status === 'error') return <ErrorState title="プロジェクトを読み込めませんでした" />;

  if (projects.data.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        プロジェクトはまだありません。サイドバーの「プロジェクト」の ＋ から追加できます。
      </p>
    );
  }

  // 使っているものを先に、アーカイブしたものを後ろに
  const list = sortByOrder(projects.data).sort((a, b) => Number(a.archived) - Number(b.archived));

  function save(id: string, patch: ProjectPatch) {
    return repositories.projects.update(id, patch).catch((error: unknown) => {
      reportActionError(error, 'プロジェクトを変更できませんでした。もう一度お試しください');
    });
  }

  return (
    <ul aria-label="プロジェクト" className="divide-y divide-line border-y border-line">
      {list.map((project) => (
        <li key={project.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
          <span className="flex w-5 justify-center">
            <ProjectIcon project={project} />
          </span>
          <span className="min-w-32 flex-1">
            <NameField
              key={project.name}
              value={project.name}
              label={`プロジェクト「${project.name}」の名前`}
              onSave={(name) => repositories.projects.update(project.id, { name })}
            />
          </span>
          {project.archived && (
            <span className="rounded bg-paper-sunken px-1.5 py-0.5 text-xs text-ink-muted">
              アーカイブ
            </span>
          )}
          <ColorSelect
            value={project.color}
            label={`プロジェクト「${project.name}」の色`}
            onChange={(color) => {
              void save(project.id, { color });
            }}
          />
          <span className="w-14 text-right text-xs text-ink-muted">
            {String(counts.get(project.id) ?? 0)} 件
          </span>
          <Button
            variant="ghost"
            className="px-2"
            aria-label={
              project.archived
                ? `プロジェクト「${project.name}」をアーカイブから戻す`
                : `プロジェクト「${project.name}」をアーカイブ`
            }
            onClick={() => {
              void save(project.id, { archived: !project.archived });
            }}
          >
            {project.archived ? (
              <ArchiveRestore aria-hidden="true" className="size-4" />
            ) : (
              <Archive aria-hidden="true" className="size-4" />
            )}
          </Button>
          <Link
            to={`/projects/${project.id}`}
            aria-label={`プロジェクト「${project.name}」を開く`}
            className="inline-flex min-h-9 items-center rounded-md px-2 text-ink-muted hover:bg-paper-sunken hover:text-ink"
          >
            <ExternalLink aria-hidden="true" className="size-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
