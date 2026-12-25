import { taskSpan } from './calendar';
import { withoutDoneTasks } from './completion';
import type { DateOnly, StatusDef, Task, TimeOfDay } from './types';

/** 1 日の分の数 */
export const DAY_MINUTES = 24 * 60;

/** 'HH:mm' を 0 時からの分に */
export function toMinutes(time: TimeOfDay): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** 0 時からの分を 'HH:mm' に（24:00 は 23:59 にそろえる） */
export function fromMinutes(minutes: number): TimeOfDay {
  const clamped = Math.min(Math.max(0, Math.round(minutes)), DAY_MINUTES - 1);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 予定の長さの既定（分） */
export const DEFAULT_EVENT_MINUTES = 30;

/** 開始時刻から、既定の長さだけあとの終了時刻（日はまたがず 23:59 まで） */
export function defaultEndTime(startTime: TimeOfDay): TimeOfDay {
  return fromMinutes(toMinutes(startTime) + DEFAULT_EVENT_MINUTES);
}

/**
 * 開始時刻を変えたときの終了時刻。長さを保つ（日はまたがず 23:59 まで）。
 * 元の終わりが始まり以前なら、既定の長さにする
 */
export function movedEndTime(
  startTime: TimeOfDay,
  endTime: TimeOfDay,
  nextStart: TimeOfDay,
): TimeOfDay {
  const length = toMinutes(endTime) - toMinutes(startTime);
  return length > 0 ? fromMinutes(toMinutes(nextStart) + length) : defaultEndTime(nextStart);
}

/** 分を step 分きざみに丸める */
export function snapMinutes(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step;
}

/** カレンダーに出すタスク：期日か開始日があり、まだ完了していないもの */
export function agendaTasks(tasks: readonly Task[], statuses: readonly StatusDef[]): Task[] {
  return withoutDoneTasks(tasks, statuses).filter((task) => taskSpan(task) !== null);
}

/**
 * 時刻の決まったタスク（期日に時刻があり、開始日が期日と同じかないもの）は、その日のその時刻に置く。
 * それ以外は日付だけのタスクとして、終日の欄（月表示では日付のマス）に置く
 */
export function taskTime(task: Task): { date: DateOnly; time: TimeOfDay } | null {
  if (task.dueDate === null || task.dueTime === null) return null;
  if (task.startDate !== null && task.startDate < task.dueDate) return null;
  return { date: task.dueDate, time: task.dueTime };
}

/** その日に重なる、日付だけのタスク */
export function tasksOnDay(tasks: readonly Task[], date: DateOnly): Task[] {
  return tasks.filter((task) => {
    if (taskTime(task) !== null) return false;
    const span = taskSpan(task);
    return span !== null && span.start <= date && date <= span.end;
  });
}

/** 時刻の欄に置くもの（始まり・終わりは 0 時からの分） */
export interface TimedItem {
  key: string;
  start: number;
  end: number;
}

/** 重なった予定を横に並べる位置。lane 番目の列（0 から）で、全部で lanes 列 */
export interface TimedLayout {
  key: string;
  lane: number;
  lanes: number;
}

/**
 * 重なる予定を左から順に空いている列へ置く。つながって重なっているまとまりごとに、列の数をそろえる。
 * 短すぎる予定も見えるよう、長さは minLength 分として重なりを判定する
 */
export function layoutTimed(items: readonly TimedItem[], minLength = 20): TimedLayout[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const result: TimedLayout[] = [];
  let group: { key: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -1;
  const flush = () => {
    for (const item of group) result.push({ ...item, lanes: laneEnds.length });
    group = [];
    laneEnds = [];
  };
  for (const item of sorted) {
    const end = Math.max(item.end, item.start + minLength);
    if (item.start >= groupEnd) flush();
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= item.start);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    group.push({ key: item.key, lane });
    groupEnd = Math.max(groupEnd, end);
  }
  flush();
  return result;
}
