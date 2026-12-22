import type { StatusDef, Tag, Task } from '../../../domain/types';
import { useTaskPanel } from '../../../state/taskPanel';
import { StaticTaskCard } from './BoardCard';

/**
 * タスクをカードにして、ステータスの列に分けずに並べる（「完了」の画面のボード）。
 * 並び順は受け取った順（完了は、最近完了したものから）
 */
export function TaskCardGrid({
  tasks,
  statuses,
  tags,
  label,
}: {
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  label: string;
}) {
  const { openTask } = useTaskPanel();
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] content-start gap-3 pt-1 pb-4"
    >
      {tasks.map((task) => (
        <StaticTaskCard
          key={task.id}
          task={task}
          statuses={statuses}
          tags={tags}
          onOpen={openTask}
        />
      ))}
    </ul>
  );
}
