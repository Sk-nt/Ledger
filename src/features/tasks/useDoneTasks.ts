import { useMemo } from 'react';
import { SMART_VIEW_SELECTORS } from '../../domain/smartViews';
import type { Task } from '../../domain/types';
import { useProjects, useStatuses, useTags, useTasks } from '../../state/liveData';

/**
 * 完了したタスク（最近完了したものから）。「完了したタスク」の一覧・「完了」の画面・
 * まとめて削除のボタンで同じものを使う（2026-12-21）。
 * 完了かどうかは時刻で変わらないので、データが変わったときだけ数え直す
 */
export function useDoneTasks(): { ready: boolean; tasks: readonly Task[] } {
  const tasks = useTasks();
  const statuses = useStatuses();
  const tags = useTags();
  const projects = useProjects();
  return useMemo(() => {
    if (
      tasks.status !== 'ready' ||
      statuses.status !== 'ready' ||
      tags.status !== 'ready' ||
      projects.status !== 'ready'
    ) {
      return { ready: false, tasks: [] };
    }
    const done = SMART_VIEW_SELECTORS.done(tasks.data, {
      statuses: statuses.data,
      tags: tags.data,
      projects: projects.data,
      now: new Date(),
    }).tasks;
    return { ready: true, tasks: done };
  }, [tasks, statuses, tags, projects]);
}
