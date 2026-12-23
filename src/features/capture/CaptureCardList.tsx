import { useEffect, useState } from 'react';
import type { DateOnly, ID, Task } from '../../domain/types';
import { isTextEntryTarget } from '../../lib/keyboard';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteTaskWithUndo } from '../tasks/taskActions';
import { CaptureCard } from './CaptureCard';
import { CaptureEditDialog } from './CaptureEditDialog';

/** Inbox のカードの一覧。クリックで 1 枚選び、Delete キーでゴミ箱へ入れる */
export function CaptureCardList({
  tasks,
  today,
  onKeep,
  onHide,
  onDone,
}: {
  tasks: readonly Task[];
  today: DateOnly;
  onKeep: (id: ID) => void;
  onHide: (id: ID) => void;
  onDone: () => void;
}) {
  const repositories = useRepositories();
  const [selectedId, setSelectedId] = useState<ID | null>(null);
  const [editingId, setEditingId] = useState<ID | null>(null);
  const selected = tasks.find((task) => task.id === selectedId);
  const editing = tasks.find((task) => task.id === editingId);

  useEffect(() => {
    if (selected === undefined) return;
    const target = selected;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // 文字を入力しているとき・窓が開いているときは、カードを消さない
      if (event.target instanceof HTMLElement && isTextEntryTarget(event.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        setSelectedId(null);
        void deleteTaskWithUndo(repositories, target);
        onDone();
      } else if (event.key === 'Escape') {
        setSelectedId(null);
      }
    }
    function handlePointerDown(event: PointerEvent) {
      // カードの外を押したら、選択を外す
      if (event.target instanceof Element && event.target.closest('[data-capture-card]')) return;
      setSelectedId(null);
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [selected, repositories, onDone]);

  return (
    <>
      {tasks.length > 0 && (
        <ul
          aria-label="書き出したもの"
          // 4 列・3 段がまとめて見えるようにする。低い画面では、入力欄との間も詰める
          className="mt-24 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4 [@media(max-height:820px)]:mt-12"
        >
          {tasks.map((task) => (
            <CaptureCard
              key={task.id}
              task={task}
              today={today}
              selected={task.id === selected?.id}
              onSelect={() => {
                setSelectedId(task.id);
              }}
              onEdit={() => {
                setEditingId(task.id);
              }}
              onKeep={onKeep}
              onHide={onHide}
              onDone={onDone}
            />
          ))}
        </ul>
      )}
      <CaptureEditDialog
        task={editing}
        today={today}
        onKeep={onKeep}
        onClose={() => {
          setEditingId(null);
        }}
      />
    </>
  );
}
