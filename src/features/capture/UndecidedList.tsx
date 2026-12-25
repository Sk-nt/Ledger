import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { RotateCwClockIcon as Later } from '../../components/icons';
import { splitUndecided } from '../../domain/capture';
import type { DateOnly, ID, Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { isTextEntryTarget } from '../../lib/keyboard';
import { blockKeyboardContextMenu } from '../../lib/keyboardContextMenu';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteTasksWithUndo } from '../tasks/taskActions';
import { organizeActions } from './captureActions';
import { CaptureContextMenu, type CaptureMenuTarget } from './CaptureContextMenu';
import { CaptureEditDialog } from './CaptureEditDialog';
import { Glow } from './Glow';
import { InboxSection } from './InboxSection';
import { SmallButton } from './SmallButton';
import { AskingRow, WaitingRow } from './UndecidedRow';

/** 1 件ずつのカード。欄の幅に合わせて 1〜2 列で伸び縮みする（2026-12-25 の依頼） */
const CARDS_CLASS = 'grid grid-cols-1 gap-3 @min-[710px]:grid-cols-2';

/** はじめに見せる件数（古いものから）。狭い画面では、下に続く「今日」が遠くならないように減らす */
function useLimit(): number {
  const wide = useMediaQuery('(min-width: 1000px)');
  const middle = useMediaQuery('(min-width: 640px)');
  if (wide) return 6;
  return middle ? 4 : 3;
}

/**
 * Inbox（まだ決めていないもの）と、あとで聞くもの（2026-12-25 の依頼）。クリック（Ctrl・Shift で複数）で選び、
 * Delete キーでまとめてゴミ箱へ入れる。右クリックでは、マウスの位置に整理する面を出す
 */
export function UndecidedList({
  tasks,
  today,
  request,
  onRequestDone,
  onDone,
}: {
  /** まだ決めていないもの（あとで聞くものも含む。書いた順） */
  tasks: readonly Task[];
  today: DateOnly;
  /** ほかの画面から頼まれた、編集の窓を開くもの。同じものをもう一度頼まれたときは key が変わる */
  request: { id: ID; key: string } | null;
  /** 頼まれた窓を閉じた */
  onRequestDone: () => void;
  /** 操作が終わって、入力欄へ戻るとき */
  onDone: () => void;
}) {
  const repositories = useRepositories();
  const limit = useLimit();
  const [showAll, setShowAll] = useState(false);
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [decidingId, setDecidingId] = useState<ID | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<ID>>(new Set());
  // Shift＋クリックで範囲を選ぶときの起点（最後にクリックしたもの）
  const anchorRef = useRef<ID | null>(null);
  const [editingId, setEditingId] = useState<ID | null>(request?.id ?? null);
  const requestKey = request?.key ?? null;
  const [previousKey, setPreviousKey] = useState(requestKey);
  const [menu, setMenu] = useState<CaptureMenuTarget | null>(null);
  // 指で操作する画面では、長押しがスクロールや選択と重なるので使わない（タスクの右クリックと同じ）
  const coarse = useMediaQuery('(pointer: coarse)');

  const { asking, waiting } = splitUndecided(tasks, today);
  const shown = showAll ? asking : asking.slice(0, limit);
  const rest = asking.length - limit;
  const rows = waitingOpen ? [...shown, ...waiting] : shown;
  // 見えなくなったものは、選んでいないものとして扱う
  const selected = rows.filter((task) => selectedIds.has(task.id));
  const editing = tasks.find((task) => task.id === editingId);
  if (requestKey !== previousKey) {
    setPreviousKey(requestKey);
    // ほかの窓が開いているときは、書きかけを消さないよう、閉じてから開く（下の onClose）
    if (request !== null && editing === undefined) setEditingId(request.id);
  }

  /** Ctrl（Mac は ⌘）＋クリックで 1 件ずつ足し外し、Shift＋クリックで範囲を選ぶ（ノートの一覧と同じ） */
  function select(event: MouseEvent, id: ID) {
    if (event.ctrlKey || event.metaKey) {
      anchorRef.current = id;
      const next = new Set(selectedIds);
      if (!next.delete(id)) next.add(id);
      setSelectedIds(next);
      return;
    }
    const ids = rows.map((task) => task.id);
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

  /** 選んだ中の 1 件を右クリックしたら選んだものすべて、それ以外は押したものだけを選んで操作する */
  function openMenu(event: MouseEvent, task: Task) {
    // 「…」の面の中を右クリックしたときも、部品の親子をたどってここへ届くので、行の上だけに絞る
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
      // 文字を入力しているとき・窓が開いているときは、選んだり消したりしない
      if (event.target instanceof HTMLElement && isTextEntryTarget(event.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() !== 'a' || event.shiftKey || rows.length === 0) return;
        event.preventDefault();
        setSelectedIds(new Set(rows.map((task) => task.id)));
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
      // 行の外を押したら、選択を外す（右クリックや「…」で出した面の中は、行の続きとして扱う）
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

  const rowProps = (task: Task) => ({
    task,
    today,
    selected: selectedIds.has(task.id),
    onSelect: (event: MouseEvent) => {
      select(event, task.id);
    },
    onContextMenu: (event: MouseEvent) => {
      openMenu(event, task);
    },
    onEdit: () => {
      setEditingId(task.id);
    },
    onDone,
  });

  return (
    // min-w-0：長い題名があっても、列を画面より広げない。
    // relative：読み上げ専用の文字（下の sr-only）が、スクロールする枠の外にはみ出して余白を作らないようにする
    <div className="@container relative min-w-0">
      <InboxSection title="Inbox" note={`${String(asking.length)} 件`}>
        {asking.length === 0 ? (
          <p className="rounded-xl bg-paper-raised px-4 py-3.5 text-sm text-ink-muted ring-1 ring-line">
            ありません。
          </p>
        ) : (
          <ul aria-label="Inbox" className={CARDS_CLASS}>
            {shown.map((task, index) => (
              // 次に決めるもの（いちばん古い 1 件）だけは、触らなくてもボタンを出しておく
              <AskingRow
                key={task.id}
                {...rowProps(task)}
                lead={index === 0 && selected.length === 0}
              />
            ))}
          </ul>
        )}
        {rest > 0 && (
          <div className="mt-3">
            <SmallButton
              data-capture-more
              aria-expanded={showAll}
              onClick={() => {
                setShowAll(!showAll);
              }}
              className="relative isolate"
            >
              <Glow className="inset-0 rounded-[7px]" />
              {showAll ? `${String(limit)} 件だけにする` : `ほか ${String(rest)} 件を見る`}
            </SmallButton>
          </div>
        )}
      </InboxSection>
      {waiting.length > 0 && (
        <div className="mt-3">
          <SmallButton
            plain
            aria-expanded={waitingOpen}
            onClick={() => {
              setDecidingId(null);
              setWaitingOpen(!waitingOpen);
            }}
          >
            <Later aria-hidden="true" className="size-4" />
            {`あとで聞く ${String(waiting.length)} 件`}
          </SmallButton>
          {waitingOpen && (
            <ul aria-label="あとで聞くもの" className={cx(CARDS_CLASS, 'mt-1')}>
              {waiting.map((task) => (
                <WaitingRow
                  key={task.id}
                  {...rowProps(task)}
                  onDone={() => {
                    setDecidingId(null);
                    onDone();
                  }}
                  deciding={decidingId === task.id}
                  onToggleDeciding={() => {
                    setDecidingId(decidingId === task.id ? null : task.id);
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {selected.length > 1 ? `${String(selected.length)} 件選択中` : ''}
      </p>
      {menu !== null && (
        <CaptureContextMenu
          target={menu}
          today={today}
          actions={organizeActions(repositories, menu.tasks, today)}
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
        onDone={onDone}
        onClose={() => {
          if (request !== null && request.id !== editingId) {
            setEditingId(request.id);
            return;
          }
          setEditingId(null);
          if (request !== null) onRequestDone();
        }}
      />
    </div>
  );
}
