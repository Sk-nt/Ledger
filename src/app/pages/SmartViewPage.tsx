import {
  CheckCircleIcon as CheckCircle,
  ConfettiIcon as PartyPopper,
} from '../../components/icons';
import type { ReactNode } from 'react';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState } from '../../components/ui/States';
import { EMPTY_QUERY } from '../../domain/query';
import { SMART_VIEW_LABELS, SMART_VIEW_SELECTORS, type SmartViewId } from '../../domain/smartViews';
import { AddTaskButton } from '../../features/tasks/AddTaskButton';
import { DeleteDoneTasksButton } from '../../features/tasks/DeleteDoneTasksButton';
import { useDoneTasks } from '../../features/tasks/useDoneTasks';
import { TaskLayoutSwitcher } from '../../features/views/ViewControls';
import { TaskCollection } from '../../features/views/TaskCollection';
import type { ViewSettings } from '../../features/views/viewSettings';
import { useDisplayPrefs } from '../../state/displayPrefs';
import { PageContainer } from './PageContainer';

const DESCRIPTIONS: Record<SmartViewId, string> = {
  overdue: '期日を過ぎた、まだ終わっていないタスク',
  done: '完了したタスク（最近完了したものから）',
};

const EMPTY: Record<SmartViewId, { icon: ReactNode; title: string; description: string }> = {
  overdue: {
    icon: <PartyPopper />,
    title: '期限切れのタスクはありません',
    description: 'すべて期日までに片付いています。',
  },
  done: {
    icon: <CheckCircle />,
    title: '完了したタスクはまだありません',
    description: 'タスクを完了にすると、ここに並びます。',
  },
};

/** 「期限切れ」などのスマートビュー。表示形式は「すべてのタスク」と共通 */
export function SmartViewPage({ view }: { view: SmartViewId }) {
  const prefs = useDisplayPrefs();
  const label = SMART_VIEW_LABELS[view];
  const empty = EMPTY[view];
  const { tasks: done } = useDoneTasks();

  const settings: ViewSettings = {
    layout: prefs.layout ?? 'board',
    query: EMPTY_QUERY,
  };

  return (
    <PageContainer fill>
      <PageHeader
        title={label}
        description={DESCRIPTIONS[view]}
        actions={
          <>
            {/* 完了したタスクをすべて削除（2026-12-21 の依頼） */}
            {view === 'done' && <DeleteDoneTasksButton tasks={done} />}
            <TaskLayoutSwitcher />
            <AddTaskButton round />
          </>
        }
      />
      <TaskCollection
        settings={settings}
        label={label}
        select={SMART_VIEW_SELECTORS[view]}
        // 「完了」はステータスの列（未着手など）が要らないので、ボードではカードを並べるだけにする
        boardAsCards={view === 'done'}
        emptyState={
          <EmptyState icon={empty.icon} title={empty.title} description={empty.description} />
        }
      />
    </PageContainer>
  );
}
