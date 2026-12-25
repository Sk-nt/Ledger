import { useCallback } from 'react';
import { eventColor } from '../domain/calendarLists';
import { taskColor } from '../domain/taskColor';
import type { CalendarEvent, CalendarList, ColorValue, Project, Task } from '../domain/types';
import { useCalendarLists, useProjects } from './liveData';

const NO_PROJECTS: readonly Project[] = [];
const NO_LISTS: readonly CalendarList[] = [];

/** タスクの色を決める関数（選んだ色か、プロジェクトの色） */
export function useTaskColor(): (task: Task) => ColorValue {
  const live = useProjects();
  const projects = live.status === 'ready' ? live.data : NO_PROJECTS;
  return useCallback((task: Task) => taskColor(task, projects), [projects]);
}

/** 予定の色を決める関数（選んだ色か、カレンダーのリストの色） */
export function useEventColor(): (event: CalendarEvent) => ColorValue {
  const live = useCalendarLists();
  const lists = live.status === 'ready' ? live.data : NO_LISTS;
  return useCallback((event: CalendarEvent) => eventColor(event, lists), [lists]);
}
