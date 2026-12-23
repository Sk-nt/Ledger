import * as ContextMenu from '@radix-ui/react-context-menu';
import {
  CheckCircleIcon as CheckCircle,
  WarningOctagonIcon as AlertCircle,
  ListBulletsIcon as ListBullets,
  ListDashesIcon as ListTodo,
  PlusIcon as Plus,
  PencilSimpleIcon as Pencil,
  TrashIcon as Trash2,
} from '../../components/icons';
import { useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useClosingPanel } from '../../components/ui/useClosingPanel';
import { activeProjects, countOpenTasksByProject, nextProjectColor } from '../../domain/projects';
import type { Project } from '../../domain/types';
import { cx } from '../../lib/cx';
import { SMART_VIEW_LABELS, countSmartView, type SmartViewId } from '../../domain/smartViews';
import { useNow, useToday } from '../../state/clock';
import { openNewEvent } from '../../state/eventDialog';
import { useProjects, useStatuses, useTasks } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { showToast } from '../../state/toastStore';
import { ProjectDialog } from '../projects/ProjectDialog';
import { openQuickAdd } from '../../state/quickAddStore';
import { NoteLinks } from '../notes/NoteSidebar';
import { ActivityRail } from './ActivityRail';
import { CalendarListPanel } from './CalendarListPanel';
import { areaOf } from './area';
import { useSidePanelOpen } from '../../state/sidePanel';
import { SettingsLinks } from './SettingsLinks';
import { SidebarLink, type SidebarProps } from './SidebarLink';
import { ProjectIcon } from '../projects/ProjectIcon';

/** サイドバーに出すスマートビュー（「今日」「今週」はカレンダーの 1 日・週で見る） */
const SIDEBAR_SMART_VIEWS: readonly SmartViewId[] = ['done', 'overdue'];

const SMART_VIEW_ICONS: Partial<Record<SmartViewId, ReactNode>> = {
  overdue: <AlertCircle />,
  done: <CheckCircle />,
};

/** すべてのタスク */
function AllTasksLink({ onNavigate }: SidebarProps) {
  return (
    <li>
      <SidebarLink to="/" end icon={<ListTodo />} onNavigate={onNavigate}>
        すべてのタスク
      </SidebarLink>
    </li>
  );
}

/** 「完了」「期限切れ」。期限切れには件数を添える（完了は増える一方なので数えない） */
function SmartViewLinks({ onNavigate }: SidebarProps) {
  const tasks = useTasks();
  const statuses = useStatuses();
  const now = useNow();
  const counts = useMemo(() => {
    if (tasks.status !== 'ready' || statuses.status !== 'ready') return null;
    const ctx = { statuses: statuses.data, tags: [], projects: [], now };
    return new Map(SIDEBAR_SMART_VIEWS.map((id) => [id, countSmartView(id, tasks.data, ctx)]));
  }, [tasks, statuses, now]);

  return (
    <>
      {SIDEBAR_SMART_VIEWS.map((id) => (
        <li key={id}>
          <SidebarLink
            to={`/${id}`}
            icon={SMART_VIEW_ICONS[id]}
            onNavigate={onNavigate}
            count={id === 'done' ? undefined : counts?.get(id)}
            // 期限切れの件数だけ赤で出す
            alert={id === 'overdue'}
          >
            {SMART_VIEW_LABELS[id]}
          </SidebarLink>
        </li>
      ))}
    </>
  );
}

/** サイドバーに出すプロジェクトの印：Lucide のアイコンか絵文字のどちらか 1 つ（2026-12-21 の依頼） */
function ProjectMark({ project }: { project: Project }) {
  return <ProjectIcon project={project} />;
}

/** プロジェクトの一覧（アーカイブしたものは設定画面から） */
function ProjectLinks({ onNavigate }: SidebarProps) {
  const projects = useProjects();
  const tasks = useTasks();
  const statuses = useStatuses();
  const repositories = useRepositories();
  const navigate = useNavigate();
  const location = useLocation();
  const [creating, setCreating] = useState(false);
  // 右クリックメニューから削除しようとしているプロジェクト
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [editing, setEditing] = useState<Project | null>(null);
  const deletingTaskCount =
    deleting !== null && tasks.status === 'ready'
      ? tasks.data.filter((task) => task.projectId === deleting.id && task.deletedAt === null)
          .length
      : 0;

  const counts = useMemo(
    () =>
      tasks.status === 'ready' && statuses.status === 'ready'
        ? countOpenTasksByProject(tasks.data, statuses.data)
        : new Map<string, number>(),
    [tasks, statuses],
  );
  const all = projects.status === 'ready' ? projects.data : [];
  const list = activeProjects(all);

  return (
    <section aria-labelledby="sidebar-projects-heading">
      {/* 見出しはカレンダーの「リスト」と同じ大きさ（Tasks より小さい） */}
      <div className="mb-1.5 flex items-center justify-between pr-1">
        <h3 id="sidebar-projects-heading" className={SECTION_HEADING_CLASS}>
          プロジェクト
        </h3>
        <button
          type="button"
          aria-label="プロジェクトを追加"
          onClick={() => {
            setCreating(true);
          }}
          className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper hover:text-ink"
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
      {projects.status === 'error' ? (
        <p className="px-2.5 py-1.5 text-xs text-red-800">プロジェクトを読み込めませんでした</p>
      ) : list.length === 0 ? (
        <p className="px-2.5 py-1.5 text-xs leading-relaxed text-ink-muted">
          {projects.status === 'loading' ? '読み込み中…' : 'プロジェクトはまだありません'}
        </p>
      ) : (
        <ul className="space-y-0.5">
          {list.map((project) => (
            <ContextMenu.Root key={project.id}>
              {/* 右クリック（キーボードでは Shift＋F10）で、プロジェクトの操作を出す */}
              <ContextMenu.Trigger asChild>
                <li>
                  <SidebarLink
                    to={`/projects/${project.id}`}
                    icon={<ProjectMark project={project} />}
                    onNavigate={onNavigate}
                    count={counts.get(project.id) ?? 0}
                  >
                    {project.name}
                  </SidebarLink>
                </li>
              </ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Content
                  aria-label={`プロジェクト「${project.name}」の操作`}
                  collisionPadding={8}
                  className="z-40 min-w-44 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line"
                >
                  {/* 編集（名前・印）。2026-12-21 に消えていたのを戻した */}
                  <ContextMenu.Item
                    onSelect={() => {
                      setEditing(project);
                    }}
                    className="flex min-h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm text-ink outline-none select-none data-[highlighted]:bg-paper-sunken"
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    編集
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    onSelect={() => {
                      setDeleting(project);
                    }}
                    className="flex min-h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm text-red-700 outline-none select-none data-[highlighted]:bg-paper-sunken"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    削除
                  </ContextMenu.Item>
                </ContextMenu.Content>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`プロジェクト「${deleting?.name ?? ''}」を削除`}
        description={
          deletingTaskCount > 0
            ? `${String(deletingTaskCount)} 件のタスクは残り、プロジェクトの指定だけが外れます。この操作は元に戻せません。`
            : 'このプロジェクトのタスクはありません。この操作は元に戻せません。'
        }
        confirmLabel="削除する"
        danger
        onConfirm={async () => {
          if (deleting === null) return;
          const target = deleting;
          await repositories.projects.remove(target.id);
          setDeleting(null);
          showToast({ message: `プロジェクト「${target.name}」を削除しました` });
          // 開いていたプロジェクトを消したら「すべてのタスク」へ
          if (location.pathname === `/projects/${target.id}`) void navigate('/');
        }}
      />
      <ProjectDialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title="プロジェクトを編集"
        initial={
          editing === null
            ? { name: '', icon: '', color: 'gray' }
            : { name: editing.name, icon: editing.icon, color: editing.color }
        }
        submitLabel="保存する"
        onSubmit={async (input) => {
          if (editing === null) return;
          await repositories.projects.update(editing.id, input);
          setEditing(null);
        }}
      />
      <ProjectDialog
        open={creating}
        onOpenChange={setCreating}
        title="プロジェクトを追加"
        initial={{ name: '', icon: '', color: nextProjectColor(all) }}
        submitLabel="追加する"
        onSubmit={async (input) => {
          const project = await repositories.projects.create(input);
          setCreating(false);
          showToast({ message: `プロジェクト「${project.name}」を追加しました` });
          onNavigate?.();
          void navigate(`/projects/${project.id}`);
        }}
      />
    </section>
  );
}

/** 「Tasks」「Notes」「Calendar」「設定」の見出し（パネルでいちばん大きい） */
const AREA_HEADING_CLASS = 'px-2.5 text-base font-bold text-ink';
/** その中の区切り（「プロジェクト」「リスト」）の見出し。大きい見出しより小さく、文字は黒（2026-12-17 の依頼） */
const SECTION_HEADING_CLASS = 'px-2.5 text-xs font-semibold text-ink';

/** タスクの一覧（すべて・完了・期限切れ・プロジェクト） */
function TaskLinks({ onNavigate }: SidebarProps) {
  return (
    <section aria-labelledby="sidebar-tasks-heading" className="space-y-4">
      <div className="flex items-center justify-between pr-1">
        <h2 id="sidebar-tasks-heading" className={AREA_HEADING_CLASS}>
          Tasks
        </h2>
        <button
          type="button"
          aria-label="新しいタスク"
          title="新しいタスク（Q）"
          onClick={() => {
            onNavigate?.();
            openQuickAdd();
          }}
          className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper hover:text-ink"
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
      <ul className="space-y-0.5">
        <AllTasksLink onNavigate={onNavigate} />
        <SmartViewLinks onNavigate={onNavigate} />
      </ul>
      <ProjectLinks onNavigate={onNavigate} />
    </section>
  );
}

/** カレンダー：見出しの横に「予定を作成」（Tasks・Notes と同じ並び） */
function CalendarLinks({ onNavigate }: SidebarProps) {
  const today = useToday();
  return (
    <section aria-labelledby="sidebar-calendar-heading" className="space-y-4">
      <div className="flex items-center justify-between pr-1">
        <h2 id="sidebar-calendar-heading" className={AREA_HEADING_CLASS}>
          Calendar
        </h2>
        <button
          type="button"
          aria-label="予定を作成"
          title="予定を作成"
          onClick={() => {
            onNavigate?.();
            // 新しい予定ははじめ終日（2026-12-21 の依頼）
            openNewEvent({
              allDay: true,
              startDate: today,
              startTime: '09:00',
              endDate: today,
              endTime: '10:00',
            });
          }}
          className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper hover:text-ink"
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
      <ul className="space-y-0.5">
        <li>
          {/* 日・週・月・スケジュールを切り替えられるカレンダーの画面（2026-12-17 の依頼でまとめた） */}
          <SidebarLink to="/calendar" icon={<ListBullets />} onNavigate={onNavigate}>
            すべての予定
          </SidebarLink>
        </li>
      </ul>
      <CalendarListPanel headingClassName={SECTION_HEADING_CLASS} />
    </section>
  );
}

/**
 * サイドバーの中身（パソコンでは常に表示、スマホではドロワーの中に表示）。
 * 左端の細い列に「タスク」「ノート」「カレンダー」のアイコン（と下に ≡ のメニュー）、
 * その右に、いま開いている種類の一覧（サイドパネル）を出す。
 * パソコンではパネルははじめ閉じていて、アイコンで開け閉めする（drawer のときは常に出す）。
 * 設定の画面では、設定の区分の一覧を出す（開け閉めのアイコンがないので、パソコンでも常に出す。2026-12-17）
 */
export function Sidebar({ onNavigate, drawer = false }: SidebarProps & { drawer?: boolean }) {
  const area = areaOf(useLocation().pathname);
  const open = useSidePanelOpen();
  // Inbox の画面では、書くことに集中できるよう一覧を閉じておく（スマホのメニューの中では出す）
  const panelOpen = drawer || area === 'settings' || (open && area !== 'capture');
  // 閉じるときも動かすため、消えるアニメーションが終わるまでパネルを残す（2026-12-21 の依頼）
  const { shown, closing, onAnimationEnd } = useClosingPanel(panelOpen);
  return (
    <nav aria-label="メインメニュー" className="relative flex h-full">
      <ActivityRail area={area} drawer={drawer} onNavigate={onNavigate} />
      {shown && (
        <div
          // 閉じている途中は読み上げ・操作の対象から外す
          inert={closing}
          onAnimationEnd={onAnimationEnd}
          className={cx(
            'flex min-w-0 flex-col gap-6 overflow-y-auto border-l border-line px-3 py-5',
            // 開くときに左から少しすべり込む（スマホのドロワーは、ドロワー自体が動くので付けない）
            drawer
              ? 'flex-1'
              : closing
                ? // 消える動きを待たずに中身を広げるため、場所を取らずに重ねる（2026-12-23 の依頼）
                  'absolute inset-y-0 left-full z-30 w-60 animate-panel-out border-r bg-paper-sunken'
                : 'w-60 animate-panel-in',
          )}
        >
          {area === 'settings' ? (
            <SettingsLinks onNavigate={onNavigate} headingClassName={AREA_HEADING_CLASS} />
          ) : area === 'notes' ? (
            <NoteLinks onNavigate={onNavigate} headingClassName={AREA_HEADING_CLASS} />
          ) : area === 'calendar' ? (
            <CalendarLinks onNavigate={onNavigate} />
          ) : (
            <TaskLinks onNavigate={onNavigate} />
          )}
        </div>
      )}
    </nav>
  );
}
