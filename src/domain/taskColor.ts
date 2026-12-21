import type { ColorToken, ColorValue, Task } from './types';

/** 自動で割り当てる帯の色（グレー・ブラウン・ブラックは使わない） */
export const AUTO_TASK_COLORS: readonly ColorToken[] = [
  'blue',
  'green',
  'purple',
  'pink',
  'orange',
  'cyan',
  'yellow',
  'red',
];

/**
 * タスクの帯の色。利用者が選んでいればその色、選んでいなければ（null）タスクごとに決まった色。
 * 自動の色は ID から決めるので、タスクごとにばらばらで、表示のたびに変わらない
 */
export function taskColor(task: Pick<Task, 'id' | 'color'>): ColorValue {
  return task.color ?? autoColorOf(task.id);
}

/**
 * 新しく作るタスク・予定の色を、作る画面を開いた時点で決める（2026-12-21 の依頼：追加の時点で色を見せる）。
 * 自動の色の中からばらばらに選ぶ
 */
export function pickAutoColor(): ColorToken {
  return AUTO_TASK_COLORS[Math.floor(Math.random() * AUTO_TASK_COLORS.length)] ?? 'blue';
}

/** ID から決まる自動の色（タスク・予定で共通。表示のたびに変わらない） */
export function autoColorOf(id: string): ColorToken {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return AUTO_TASK_COLORS[hash % AUTO_TASK_COLORS.length] ?? 'blue';
}
