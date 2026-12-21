import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  closestCenter,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { ColorBadge } from '../../../components/ColorBadge';
import { ArrowUpIcon as ArrowUp } from '../../../components/icons';
import {
  groupTasksByStatus,
  planCardMove,
  type BoardColumn as Column,
  type CardMoveResult,
} from '../../../domain/board';
import type { StatusDef, Tag, Task } from '../../../domain/types';
import { sortByOrder } from '../../../domain/order';
import { cx } from '../../../lib/cx';
import { useNow } from '../../../state/clock';
import { useRepositories } from '../../../state/repositoriesContext';
import { useTaskPanel } from '../../../state/taskPanel';
import { saveTaskPatch } from '../../tasks/taskActions';
import { BoardCard, CardOverlay } from './BoardCard';

const COLUMN_PREFIX = 'column:';
/** 「完了にする」の受け皿（完了を隠す画面で、完了の列の代わりに上に出す） */
const NO_SUBTASKS: readonly Task[] = [];

interface TaskBoardViewProps {
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  label: string;
  /** ビューで並び替えをしているか（していれば、列の中の順番は変えられない） */
  sorted?: boolean;
  /** 完了の列を出さない（完了したタスクを隠す画面。完了はカードのチェックボックスで） */
  hideDone?: boolean;
}

interface DropTarget {
  statusId: string;
  index: number;
}

/** ドロップ先（カードの上ならその位置、列の空いた所なら列の末尾） */
function locate(columns: readonly Column[], id: UniqueIdentifier): DropTarget | null {
  const key = String(id);
  if (key.startsWith(COLUMN_PREFIX)) {
    const statusId = key.slice(COLUMN_PREFIX.length);
    const column = columns.find((c) => c.status.id === statusId);
    return column ? { statusId, index: column.tasks.length } : null;
  }
  for (const column of columns) {
    const index = column.tasks.findIndex((t) => t.id === key);
    if (index !== -1) return { statusId: column.status.id, index };
  }
  return null;
}

/**
 * カードを落とす先の決め方（2026-12-21 の依頼：列の中ならどこに落としても入るように）。
 * 指している列を先に決め、その列のカードの中でいちばん近いものの位置に入れる。
 * 列の見出しの上なら先頭、最後のカードより下なら末尾。列の外では、いちばん近い角で決める
 */
const dropTarget: CollisionDetection = (args) => {
  const column = pointerWithin(args).find((c) => String(c.id).startsWith(COLUMN_PREFIX));
  const pointer = args.pointerCoordinates;
  if (!column || !pointer) return closestCorners(args);
  const statusId = String(column.id).slice(COLUMN_PREFIX.length);
  const cards = args.droppableContainers.filter((c) => {
    const data = c.data.current as { type?: string; statusId?: string } | undefined;
    return data?.type === 'card' && data.statusId === statusId;
  });
  if (cards.length === 0) return [column];
  const bottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0));
  if (pointer.y > bottom) return [column];
  return closestCenter({ ...args, droppableContainers: cards });
};

function BoardColumnView({
  column,
  tags,
  statuses,
  now,
  subtasksOf,
  onOpen,
}: {
  column: Column;
  tags: readonly Tag[];
  statuses: readonly StatusDef[];
  now: Date;
  subtasksOf: ReadonlyMap<string, readonly Task[]>;
  onOpen: (id: string, mode?: 'view' | 'edit') => void;
}) {
  const { setNodeRef, over } = useDroppable({
    id: `${COLUMN_PREFIX}${column.status.id}`,
    data: { type: 'column' },
  });
  // 列そのものか、列の中のカードを指していれば、列全体を青く見せる
  const overData = over?.data.current as { statusId?: string } | undefined;
  const isOver =
    over !== null &&
    (String(over.id) === `${COLUMN_PREFIX}${column.status.id}` ||
      overData?.statusId === column.status.id);
  const { status, tasks } = column;
  // 列の中をスクロールして、先頭のカードが見えなくなったら「先頭へ」を出す
  const listRef = useRef<HTMLUListElement | null>(null);
  const [scrolled, setScrolled] = useState(false);

  function backToTop() {
    const list = listRef.current;
    if (!list) return;
    // ボタンは消えるので、フォーカスは先頭のカードへ移す
    list.querySelector<HTMLElement>('[role="button"], button')?.focus({ preventScroll: true });
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  return (
    <section
      // 見出しも含めた列全体で受け取る
      ref={setNodeRef}
      aria-label={`${status.name}（${String(tasks.length)}件）`}
      // PC では画面の下まで（ボードの残りの高さ）、それより狭い画面では画面の 7 割までの高さにして、
      // カードが多いときは列の中でスクロールする
      className={cx(
        'relative flex max-h-[70dvh] min-w-0 flex-col rounded-xl border p-2 transition-colors lg:max-h-none lg:min-h-0',
        isOver ? 'border-ai bg-ai-soft/70' : 'border-line bg-paper-raised',
      )}
    >
      <header className="flex items-center gap-2 px-1.5 pt-1 pb-2.5">
        <ColorBadge color={status.color}>{status.name}</ColorBadge>
        <span className="text-xs text-ink-muted tabular-nums">{tasks.length}</span>
      </header>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul
          ref={listRef}
          aria-label={status.name}
          onScroll={(event) => {
            setScrolled(event.currentTarget.scrollTop > 0);
          }}
          className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain rounded-lg p-1"
        >
          {tasks.map((task) => (
            <BoardCard
              key={task.id}
              task={task}
              statuses={statuses}
              tags={tags}
              now={now}
              subtasks={subtasksOf.get(task.id) ?? NO_SUBTASKS}
              onOpen={onOpen}
            />
          ))}
          {tasks.length === 0 && (
            <li className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-line px-3 py-6 text-xs text-ink-muted">
              ここにカードを移動できます
            </li>
          )}
        </ul>
      </SortableContext>
      {scrolled && (
        <button
          type="button"
          onClick={backToTop}
          aria-label={`「${status.name}」の先頭へ戻る`}
          title="先頭へ戻る"
          className="absolute top-12 left-1/2 z-10 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-line bg-paper-raised text-ink shadow-md hover:bg-paper-sunken"
        >
          <ArrowUp aria-hidden="true" className="size-4" />
        </button>
      )}
    </section>
  );
}

/** ステータスごとの列にカードを並べるボード。ドラッグで別の列や順番へ動かせる */
export function TaskBoardView({
  tasks,
  statuses,
  tags,
  label,
  sorted = false,
  hideDone = false,
}: TaskBoardViewProps) {
  const repositories = useRepositories();
  const now = useNow();
  const { openTask } = useTaskPanel();
  const [activeId, setActiveId] = useState<string | null>(null);
  // 保存が終わるまで、動かした結果を先に画面へ反映する（元の位置に一瞬戻らないように）。
  // 新しいデータが届くと tasks が変わるので、自動的に使われなくなる。
  const [pending, setPending] = useState<{
    base: readonly Task[];
    id: string;
    move: NonNullable<CardMoveResult>;
  } | null>(null);

  const shownTasks = useMemo(
    () =>
      pending?.base === tasks
        ? tasks.map((t) => (t.id === pending.id ? { ...t, ...pending.move } : t))
        : tasks,
    [tasks, pending],
  );
  // サブタスクは別のカードにせず、親のカードの中にまとめる（親がこのボードにないときだけ、カードとして出す）
  const { cards, subtasksOf } = useMemo(() => {
    const shownIds = new Set(shownTasks.map((t) => t.id));
    const children = new Map<string, Task[]>();
    const top: Task[] = [];
    for (const task of shownTasks) {
      if (task.parentId !== null && shownIds.has(task.parentId)) {
        const list = children.get(task.parentId) ?? [];
        list.push(task);
        children.set(task.parentId, list);
      } else {
        top.push(task);
      }
    }
    for (const [id, list] of children) children.set(id, sortByOrder(list));
    return { cards: top, subtasksOf: children };
  }, [shownTasks]);
  const columns = useMemo(
    () =>
      groupTasksByStatus(
        cards,
        hideDone ? statuses.filter((status) => status.category !== 'done') : statuses,
        sorted,
      ),
    [cards, statuses, sorted, hideDone],
  );

  const sensors = useSensors(
    // マウスは少し動かしてからドラッグを始める（クリックと区別するため）
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // 指は長押しで持ち上げる（ふつうに触って動かしたときは画面をスクロールできるように）
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // キーボードでカードを持ち上げて動かす操作はなくした（2026-12-21 の依頼）。別の列へは右クリックのメニューから
  );

  const titleOf = (id: UniqueIdentifier) => {
    const task = tasks.find((t) => t.id === String(id));
    return task === undefined || task.title === '' ? '無題' : task.title;
  };
  const placeOf = (id: UniqueIdentifier) => {
    const target = locate(columns, id);
    const column = columns.find((c) => c.status.id === target?.statusId);
    if (!target || !column) return '';
    return `「${column.status.name}」の ${String(target.index + 1)} 番目`;
  };

  const announcements: Announcements = {
    onDragStart: ({ active }) => `「${titleOf(active.id)}」を持ち上げました。`,
    onDragOver: ({ active, over }) =>
      over ? `「${titleOf(active.id)}」を${placeOf(over.id)}へ動かしています。` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `「${titleOf(active.id)}」を${placeOf(over.id)}に置きました。`
        : `「${titleOf(active.id)}」を元の場所に戻しました。`,
    onDragCancel: ({ active }) =>
      `移動を取り消し、「${titleOf(active.id)}」を元の場所に戻しました。`,
  };

  function handleDragStart({ active }: DragStartEvent) {
    setActiveId(String(active.id));
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    if (!over) return;
    const target = locate(columns, over.id);
    if (!target) return;
    const id = String(active.id);
    const move = planCardMove(columns, id, target.statusId, target.index, !sorted);
    if (!move) return;
    setPending({ base: tasks, id, move });
    saveTaskPatch(repositories, id, move, '移動できませんでした。もう一度お試しください');
  }

  const activeTask = activeId === null ? undefined : shownTasks.find((t) => t.id === activeId);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={dropTarget}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveId(null);
      }}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: 'Enter キーで詳細を開きます。',
        },
      }}
    >
      {/* 横にスクロールしなくても全部の列が見えるよう、画面幅に合わせて並べる。
          スマホは縦に積み、タブレットは 2 列、PC はステータスの数だけ横に並べる */}
      <div
        role="region"
        aria-label={label}
        style={{ '--board-columns': String(columns.length) } as CSSProperties}
        className="grid grid-cols-1 items-start gap-3 lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] lg:items-stretch sm:grid-cols-2 lg:grid-cols-[repeat(var(--board-columns),minmax(0,1fr))]"
      >
        {columns.map((column) => (
          <BoardColumnView
            key={column.status.id}
            column={column}
            tags={tags}
            statuses={statuses}
            now={now}
            subtasksOf={subtasksOf}
            onOpen={openTask}
          />
        ))}
      </div>
      <DragOverlay>
        {activeTask ? (
          <CardOverlay task={activeTask} statuses={statuses} tags={tags} now={now} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
