import { sortByOrder } from './order';
import { isTaskDone } from './task';
import { COLOR_TOKENS, type ColorToken, type Project, type StatusDef, type Task } from './types';

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });

/** Lucide のアイコンを指す Project.icon の頭（2026-12-21） */
export const LUCIDE_ICON_PREFIX = 'lucide:';

/**
 * アイコンの入力を整える：前後の空白を除き、最初の 1 文字（絵文字 1 つ）だけ残す。空なら ''。
 * Lucide のアイコン（lucide:キー）はそのまま残す（前は 1 文字に縮めて「l」になっていた）
 */
export function normalizeProjectIcon(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith(LUCIDE_ICON_PREFIX)) return trimmed;
  for (const { segment } of segmenter.segment(trimmed)) return segment;
  return '';
}

/** 文字だけで出す所（見出し・選択肢・検索・まとめ方）の名前。絵文字なら前に付け、色の丸・Lucide は付けない */
export function projectLabel(project: Pick<Project, 'icon' | 'name'>): string {
  if (project.icon === '' || project.icon.startsWith(LUCIDE_ICON_PREFIX)) return project.name;
  return `${project.icon} ${project.name}`;
}

/** アーカイブしていないプロジェクトを並び順に */
export function activeProjects(projects: readonly Project[]): Project[] {
  return sortByOrder(projects.filter((project) => !project.archived));
}

/** 新しいプロジェクトの色：まだ使われていない色（グレー以外）を順に選ぶ */
export function nextProjectColor(projects: readonly Project[]): ColorToken {
  const candidates = COLOR_TOKENS.filter((color) => color !== 'gray' && color !== 'black');
  const used = new Set(projects.map((project) => project.color));
  return (
    candidates.find((color) => !used.has(color)) ??
    candidates[projects.length % candidates.length] ??
    'gray'
  );
}

/** プロジェクトごとの未完了タスクの数 */
export function countOpenTasksByProject(
  tasks: readonly Task[],
  statuses: readonly StatusDef[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (task.projectId === null || isTaskDone(task, statuses)) continue;
    counts.set(task.projectId, (counts.get(task.projectId) ?? 0) + 1);
  }
  return counts;
}

/** そのプロジェクトのタスクだけにする（null ならすべて） */
export function tasksInProject(tasks: readonly Task[], projectId: string | null): readonly Task[] {
  return projectId === null ? tasks : tasks.filter((task) => task.projectId === projectId);
}
