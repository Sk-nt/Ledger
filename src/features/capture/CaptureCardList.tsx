import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { DateOnly, ID, Task } from '../../domain/types';
import { isTextEntryTarget } from '../../lib/keyboard';
import { blockKeyboardContextMenu } from '../../lib/keyboardContextMenu';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteTasksWithUndo } from '../tasks/taskActions';
import { organizeActions } from './captureActions';
import { CaptureCard } from './CaptureCard';
import { CaptureContextMenu, type CaptureMenuTarget } from './CaptureContextMenu';
import { CaptureEditDialog } from './CaptureEditDialog';

/**
 * Inbox のカードの一覧。クリック（Ctrl・Shift で複数）で選び、Delete キーでまとめてゴミ箱へ入れる。
 * 右クリックでは、マウスの位置に整理する面を出す（2026-12-24 の依頼）
 */
export function CaptureCardList({
  tasks,
  today,
  request,
  onRequestDone,
  onKeep,
  onHide,
  onDone,
}: {
  tasks: readonly Task[];
  today: DateOnly;
  /** ほかの画面から頼まれた、編集の窓を開くカード。同じカードをもう一度頼まれたときは key が変わる */
  request: { id: ID; key: string } | null;
  /** 頼まれた窓を閉じた */
  onRequestDone: () => void;
  onKeep: (id: ID) => void;
  onHide: (id: ID) => void;
  onDone: () => void;
}) {
  const repositories = useRepositories();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<ID>>(new Set());
  // Shift＋クリックで範囲を選ぶときの起点（最後にクリックしたカード）
  const anchorRef = useRef<ID | null>(null);
  const [editingId, setEditingId] = useState<ID | null>(request?.id ?? null);
  const requestKey = request?.key ?? null;
  const [previousKey, setPreviousKey] = useState(requestKey);
  const [menu, setMenu] = useState<CaptureMenuTarget | null>(null);
  // 指で操作する画面では、長押しがスクロールや選択と重なるので使わない（タスクの右クリックと同じ）
  const coarse = useMediaQuery('(pointer: coarse)');
  // 一覧から消えたカードは、選んでいないものとして扱う
  const selected = tasks.filter((task) => selectedIds.has(task.id));
  const editing = tasks.find((task) => task.id === editingId);
  if (requestKey !== previousKey) {
    setPreviousKey(requestKey);
    // ほかのカードの窓が開いているときは、書きかけを消さないよう、閉じてから開く（下の onClose）
    if (request !== null && editing === undefined) setEditingId(request.id);
  }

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

  /** 選んだ中の 1 枚を右クリックしたら選んだものすべて、それ以外は押したカードだけを選んで操作する */
  function openMenu(event: MouseEvent, task: Task) {
    // 「…」の面の中を右クリックしたときも、部品の親子をたどってここへ届くので、カードの上だけに絞る
    if (!(event.target instanceof Node && event.currentTarget.contains(event.target))) return;
    if (coarse || blockKeyboardContextMenu(event)) return;
    event.preventDefault();
    const inSelection = selectedIds.has(task.id);
    if (!inSelection) {
      anchorRef.current = task.id;
      setSelectedIds(new Set([task.id]));
    }
    const rect = DOMRect.fromRect({ x: event.clientX, y: event.clientY });
    setMenu({
      point: { getBoundingClientRect: () => rect },
      task,
      tasks: inSelection ? selected : [task],
    });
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
      // カードの外を押したら、選択を外す（右クリックで出した面の中は、カードの続きとして扱う）
      if (
        event.target instanceof Element &&
        event.target.closest('[data-capture-card], [data-capture-menu]')
      ) {
        return;
      }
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
              onContextMenu={(event) => {
                openMenu(event, task);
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
      {menu !== null && (
        <CaptureContextMenu
          target={menu}
          today={today}
          actions={organizeActions(repositories, menu.tasks, { onKeep, onHide })}
          onEdit={() => {
            setEditingId(menu.task.id);
          }}
          onClose={() => {
            setMenu(null);
          }}
          onDone={onDone}
        />
      )}
      <CaptureEditDialog
        task={editing}
        today={today}
        onKeep={onKeep}
        onClose={() => {
          if (request !== null && request.id !== editingId) {
            setEditingId(request.id);
            return;
          }
          setEditingId(null);
          if (request !== null) onRequestDone();
        }}
      />
    </>
  );
}
