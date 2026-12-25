import type { ColorToken, ColorValue, Project, Task } from './types';

/** 自動で割り当てる色（グレー・ブラウン・ブラックは使わない） */
const AUTO_COLORS: readonly ColorToken[] = [
  'blue',
  'green',
  'purple',
  'pink',
  'orange',
  'cyan',
  'yellow',
  'red',
];

/** 色を持つもの（タスク・予定）の、色に関わるところ */
export type Colored = Pick<Task, 'id' | 'color' | 'colorFollows'>;

/**
 * そのタスク・予定だけの色。置き場所（プロジェクト・カレンダーのリスト）の色に合わせるものは null。
 * 2026-12-25 より前に作った色なしのものは、前と同じ ID ごとの色のままにする（「今ある色をそろえる」を押すまで変えない）
 */
export function ownColor(item: Colored): ColorValue | null {
  return item.color ?? (item.colorFollows === true ? null : autoColorOf(item.id));
}

/** プロジェクトの色（プロジェクトなし・見つからないときはグレー） */
export function projectColor(
  projectId: Task['projectId'],
  projects: readonly Pick<Project, 'id' | 'color'>[],
): ColorToken {
  return projects.find((project) => project.id === projectId)?.color ?? 'gray';
}

/** タスクの色。選んだ色があればその色、なければプロジェクトの色（2026-12-25） */
export function taskColor(
  task: Colored & Pick<Task, 'projectId'>,
  projects: readonly Pick<Project, 'id' | 'color'>[],
): ColorValue {
  return ownColor(task) ?? projectColor(task.projectId, projects);
}

/** ID から決まる色（2026-12-25 より前に作った、色なしのタスク・予定だけに使う） */
export function autoColorOf(id: string): ColorToken {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return AUTO_COLORS[hash % AUTO_COLORS.length] ?? 'blue';
}
