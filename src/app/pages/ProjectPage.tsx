import {
  ArchiveIcon as Archive,
  BoxArrowUpIcon as ArchiveRestore,
  PencilSimpleIcon as Pencil,
  MagnifyingGlassMinusIcon as SearchX,
  TrashIcon as Trash2,
} from '../../components/icons';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { PageHeader } from '../../components/PageHeader';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { EMPTY_QUERY, type TaskQuery } from '../../domain/query';
import type { Project } from '../../domain/types';
import { ProjectDialog } from '../../features/projects/ProjectDialog';
import { AddTaskButton } from '../../features/tasks/AddTaskButton';
import { TaskLayoutSwitcher } from '../../features/views/ViewControls';
import { reportActionError } from '../../features/tasks/taskActions';
import { TaskCollection } from '../../features/views/TaskCollection';
import { ViewToolbar } from '../../features/views/ViewToolbar';
import type { ViewSettings } from '../../features/views/viewSettings';
import { useDisplayPrefs } from '../../state/displayPrefs';
import { useProjects, useTasks } from '../../state/liveData';
import { useQuickAddProject } from '../../state/quickAddStore';
import { useRepositories } from '../../state/repositoriesContext';
import { showToast, showUndoToast } from '../../state/toastStore';
import { PageContainer } from './PageContainer';
import { projectLabel } from '../../features/projects/projectIcons';

type DialogKind = 'edit' | 'delete' | null;

/** プロジェクトのページ。表示形式は「すべてのタスク」と共通、絞り込みはこのページだけ */
function ProjectEditor({ project }: { project: Project }) {
  const repositories = useRepositories();
  const navigate = useNavigate();
  const prefs = useDisplayPrefs();
  const tasks = useTasks();
  const [query, setQuery] = useState<TaskQuery>(EMPTY_QUERY);
  const [dialog, setDialog] = useState<DialogKind>(null);
  useQuickAddProject(project.id);

  const title = projectLabel(project);
  const settings: ViewSettings = {
    layout: prefs.layout ?? 'board',
    query,
  };
  const taskCount =
    tasks.status === 'ready' ? tasks.data.filter((t) => t.projectId === project.id).length : 0;

  function update(next: ViewSettings) {
    if (next.layout !== settings.layout) prefs.setLayout(next.layout);
    setQuery(next.query);
  }

  function setArchived(archived: boolean) {
    repositories.projects
      .update(project.id, { archived })
      .then(() => {
        if (archived) {
          showUndoToast(`プロジェクト「${project.name}」をアーカイブしました`, async () => {
            await repositories.projects.update(project.id, { archived: false });
          });
        } else {
          showToast({ message: `プロジェクト「${project.name}」をアーカイブから戻しました` });
        }
      })
      .catch((error: unknown) => {
        reportActionError(error, 'プロジェクトを変更できませんでした。もう一度お試しください');
      });
  }

  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <PageContainer fill>
      <PageHeader
        title={title}
        description={
          project.archived
            ? 'アーカイブしたプロジェクトです。サイドバーには表示されません。'
            : undefined
        }
        actions={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setDialog('edit');
              }}
            >
              <Pencil aria-hidden="true" className="size-4" />
              編集
            </Button>
            {project.archived ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setArchived(false);
                }}
              >
                <ArchiveRestore aria-hidden="true" className="size-4" />
                アーカイブから戻す
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => {
                  setArchived(true);
                }}
              >
                <Archive aria-hidden="true" className="size-4" />
                アーカイブ
              </Button>
            )}
            <Button
              variant="ghost"
              className="hover:text-red-700"
              onClick={() => {
                setDialog('delete');
              }}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              削除
            </Button>
            <TaskLayoutSwitcher />
            <AddTaskButton round />
          </>
        }
      />
      <ViewToolbar settings={settings} onChange={update} />
      <TaskCollection settings={settings} label={project.name} projectId={project.id} hideDone />

      <ProjectDialog
        open={dialog === 'edit'}
        onOpenChange={close}
        title="プロジェクトを編集"
        initial={{ name: project.name, icon: project.icon, color: project.color }}
        submitLabel="保存する"
        onSubmit={async (input) => {
          await repositories.projects.update(project.id, input);
          setDialog(null);
        }}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={close}
        title={`プロジェクト「${project.name}」を削除`}
        description={
          taskCount > 0
            ? `${String(taskCount)} 件のタスクは残り、プロジェクトの指定だけが外れます。この操作は元に戻せません。`
            : 'このプロジェクトのタスクはありません。この操作は元に戻せません。'
        }
        confirmLabel="削除する"
        danger
        onConfirm={async () => {
          await repositories.projects.remove(project.id);
          showToast({ message: `プロジェクト「${project.name}」を削除しました` });
          void navigate('/');
        }}
      />
    </PageContainer>
  );
}

export function ProjectPage() {
  const { projectId } = useParams();
  const projects = useProjects();

  if (projects.status === 'loading') return <LoadingState />;
  if (projects.status === 'error') {
    return (
      <PageContainer>
        <ErrorState title="プロジェクトを読み込めませんでした" />
      </PageContainer>
    );
  }
  const project = projects.data.find((p) => p.id === projectId);
  if (!project) {
    return (
      <PageContainer>
        <EmptyState
          icon={<SearchX />}
          title="プロジェクトが見つかりません"
          description="削除されたか、URL が間違っているかもしれません。"
          action={
            <Link to="/" className="text-sm text-ai underline underline-offset-2">
              すべてのタスクへ
            </Link>
          }
        />
      </PageContainer>
    );
  }
  return <ProjectEditor key={project.id} project={project} />;
}
