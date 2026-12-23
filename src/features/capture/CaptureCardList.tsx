import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { DateOnly, ID, Task } from '../../domain/types';
import { isTextEntryTarget } from '../../lib/keyboard';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteTasksWithUndo } from '../tasks/taskActions';
import { CaptureCard } from './CaptureCard';
import { CaptureEditDialog } from './CaptureEditDialog';

/** Inbox のカードの一覧。クリック（Ctrl・Shift で複数）で選び、Delete キーでまとめてゴミ箱へ入れる */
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
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<ID>>(new Set());
  // Shift＋クリックで範囲を選ぶときの起点（最後にクリックしたカード）
  const anchorRef = useRef<ID | null>(null);
  const [editingId, setEditingId] = useState<ID | null>(null);
  // 一覧から消えたカードは、選んでいないものとして扱う
  const selected = tasks.filter((task) => selectedIds.has(task.id));
  const editing = tasks.find((task) => task.id === editingId);

  /** Ctrl（Mac は ⌘）＋クリックで 1 枚ずつ足し外し、Shift＋クリックで範囲を選ぶ（ノートの一覧と同じ） */
  function select(event: MouseEvent, id: ID) {
    if (event.ctrlKey || event.metaKey) {
      anchorRef.current = id;
      const next = new Set(selectedIds);
      if (!next.delete(id)) next.add(id);
      setSelectedIds(next);
      return;
    }
    const ids = tasks.map((task) => task.id);
    const from = anchorRef.current === null ? -1 : ids.indexOf(anchorRef.current);
    if (event.shiftKey && from >= 0) {
      const to = ids.indexOf(id);
      const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
      setSelectedIds(new Set([...selectedIds, ...range]));
      return;
    }
    anchorRef.current = id;
    setSelectedIds(new Set([id]));
  }

  useEffect(() => {
    function clear() {
      anchorRef.current = null;
      setSelectedIds(new Set());
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      // 文字を入力しているとき・窓が開いているときは、カードを選んだり消したりしない
      if (event.target instanceof HTMLElement && isTextEntryTarget(event.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() !== 'a' || event.shiftKey || tasks.length === 0) return;
        event.preventDefault();
        setSelectedIds(new Set(tasks.map((task) => task.id)));
        return;
      }
      if (selected.length === 0) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        clear();
        void deleteTasksWithUndo(repositories, selected);
        onDone();
      } else if (event.key === 'Escape') {
        clear();
      }
    }
    function handlePointerDown(event: PointerEvent) {
      // カードの外を押したら、選択を外す
      if (event.target instanceof Element && event.target.closest('[data-capture-card]')) return;
      clear();
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  });

  return (
    <>
      {tasks.length > 0 && (
        <ul
          aria-label="書き出したもの"
          // 4 列・3 段がまとめて見えるようにする。低い画面では、入力欄との間も詰める
          className="mt-24 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 [@media(max-height:820px)]:mt-12"
        >
          {tasks.map((task) => (
            <CaptureCard
              key={task.id}
              task={task}
              today={today}
              selected={selectedIds.has(task.id)}
              onSelect={(event) => {
                select(event, task.id);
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
      <p role="status" className="sr-only">
        {selected.length > 1 ? `${String(selected.length)} 件選択中` : ''}
      </p>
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
