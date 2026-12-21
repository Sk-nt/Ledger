import * as ContextMenu from '@radix-ui/react-context-menu';
import { addDays } from 'date-fns';
import {
  CalendarCheckIcon as CalendarCheck,
  ClockIcon as CalendarClock,
  CalendarPlusIcon as CalendarPlus,
  CalendarXIcon as CalendarX,
  CheckCircleIcon as CheckCircle2,
  CircleIcon as Circle,
  SidebarSimpleIcon as PanelRightOpen,
  TrashIcon as Trash2,
} from '../../components/icons';
import type { ReactElement, ReactNode } from 'react';
import { isTaskDone } from '../../domain/task';
import type { Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { parseDateOnly, toDateOnly } from '../../lib/date';
import { useToday } from '../../state/clock';
import { useStatuses } from '../../state/liveData';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { useTaskPanel } from '../../state/taskPanel';
import { deleteTaskWithUndo, postponeTask, saveTaskPatch, setTaskDone } from './taskActions';
import {
  blockKeyboardContextMenu,
  blockKeyboardContextMenuKey,
} from '../../lib/keyboardContextMenu';

const itemClass =
  'flex min-h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm text-ink outline-none select-none data-[disabled]:cursor-default data-[disabled]:opacity-40 data-[highlighted]:bg-paper-sunken';

function Item({
  icon,
  children,
  danger = false,
  disabled = false,
  onSelect,
}: {
  icon: ReactNode;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <ContextMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cx(itemClass, danger && 'text-red-700')}
    >
      <span aria-hidden="true" className="flex size-4 shrink-0 items-center [&>svg]:size-4">
        {icon}
      </span>
      {children}
    </ContextMenu.Item>
  );
}

/** メニューの中身。開いたときだけ作る（行ごとにデータを読み込まないため） */
function MenuItems({ task }: { task: Task }) {
  const repositories = useRepositories();
  const statuses = useStatuses();
  const { openTask } = useTaskPanel();
  // 期日の操作に要るのは日付だけ（時刻が進むたびに描き直さない）
  const today = useToday();
  const tomorrow = toDateOnly(addDays(parseDateOnly(today), 1));
  const done = statuses.status === 'ready' && isTaskDone(task, statuses.data);

  function toggleDone() {
    if (statuses.status !== 'ready') return;
    setTaskDone(repositories, task, statuses.data, !done);
  }

  function setDue(dueDate: string | null) {
    saveTaskPatch(
      repositories,
      task.id,
      dueDate === null ? { dueDate: null, dueTime: null } : { dueDate },
      '期日を変えられませんでした。もう一度お試しください',
    );
  }

  return (
    <>
      <Item
        icon={<PanelRightOpen />}
        onSelect={() => {
          openTask(task.id);
        }}
      >
        詳細を開く
      </Item>
      <Item
        icon={done ? <Circle /> : <CheckCircle2 />}
        disabled={statuses.status !== 'ready'}
        onSelect={toggleDone}
      >
        {done ? '未完了に戻す' : '完了にする'}
      </Item>
      {/* サブタスクには期日の操作を出さない（親の段取りの一部として扱う） */}
      {task.parentId === null && (
        <>
          <ContextMenu.Separator className="my-1 h-px bg-line" />
          <ContextMenu.Label className="px-2 py-1 text-xs text-ink-muted">期日</ContextMenu.Label>
          <Item
            icon={<CalendarCheck />}
            disabled={task.dueDate === today}
            onSelect={() => {
              setDue(today);
            }}
          >
            今日にする
          </Item>
          <Item
            icon={<CalendarClock />}
            disabled={task.dueDate === tomorrow}
            onSelect={() => {
              setDue(tomorrow);
            }}
          >
            明日にする
          </Item>
          <Item
            icon={<CalendarPlus />}
            onSelect={() => {
              postponeTask(repositories, task, parseDateOnly(today));
            }}
          >
            1 日延ばす（+1）
          </Item>
          <Item
            icon={<CalendarX />}
            disabled={task.dueDate === null}
            onSelect={() => {
              setDue(null);
            }}
          >
            期日をなくす
          </Item>
        </>
      )}
      <ContextMenu.Separator className="my-1 h-px bg-line" />
      <Item
        icon={<Trash2 />}
        danger
        onSelect={() => {
          void deleteTaskWithUndo(repositories, task);
        }}
      >
        削除
      </Item>
    </>
  );
}

/**
 * タスクの右クリックメニュー（詳細・完了・期日・削除）。
 * キーボードでは、タスクを選んでもメニューは開かない（右クリックだけ。2026-12-21）。
 * タッチ操作の画面では、長押しがドラッグと重なるので使わない
 */
export function TaskContextMenu({ task, children }: { task: Task; children: ReactElement }) {
  const coarse = useMediaQuery('(pointer: coarse)');
  const title = task.title === '' ? '無題' : task.title;
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        asChild
        disabled={coarse}
        // カレンダーの日のマスの右クリックメニューは開かず、タスクのメニューだけを開く
        onContextMenu={(e) => {
          e.stopPropagation();
          // キーボード（Shift＋F10・メニューキー）では開かない（2026-12-21 の依頼）。右クリックだけで開く
          blockKeyboardContextMenu(e);
        }}
        onKeyDown={blockKeyboardContextMenuKey}
      >
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          aria-label={`「${title}」の操作`}
          collisionPadding={8}
          // メニューは画面の別の場所に描くが、React の上ではカレンダーなどの中にある。押した操作が
          // カレンダー（空いた所のドラッグ・マスのクリックで予定を作る）へ伝わらないようにする
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
          }}
          // 詳細パネル（z-50）の中で開いても、パネルの下に隠れないようにする
          className="z-[60] min-w-48 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line"
        >
          <MenuItems task={task} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
