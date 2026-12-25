import * as Popover from '@radix-ui/react-popover';
import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { DatePickerInput } from '../../components/DatePickerInput';
import {
  CalendarDotsIcon as Calendar,
  EllipsisIcon as Ellipsis,
  NoteIcon as Note,
  PencilLineIcon as Pencil,
  RotateCwClockIcon as Later,
  TrashIcon as Trash,
} from '../../components/icons';
import { addedLabel } from '../../domain/capture';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { blockKeyboardContextMenuKey } from '../../lib/keyboardContextMenu';
import { useRepositories } from '../../state/repositoriesContext';
import { Glow } from './Glow';
import { captureCardId, organizeActions, quickDates } from './captureActions';
import { SMALL_BUTTON_CLASS, SmallButton } from './SmallButton';

/** カードの「…」：編集・ノートにする・ゴミ箱（アイコンは右クリックの面と同じ） */
function MoreMenu({
  title,
  onEdit,
  onNote,
  onTrash,
  onDone,
}: {
  title: string;
  onEdit: () => void;
  onNote: () => void;
  onTrash: () => void;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  /** 閉じたあとのフォーカス：入力欄へ（行が消える）・そのまま（編集の窓を開く）・「…」へ（Esc） */
  const afterCloseRef = useRef<'input' | 'keep' | 'trigger'>('trigger');
  const items = [
    { label: '編集', Icon: Pencil, run: onEdit, after: 'keep' as const },
    { label: 'ノートにする', Icon: Note, run: onNote, after: 'input' as const },
    { label: 'ゴミ箱', Icon: Trash, run: onTrash, after: 'input' as const },
  ];
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        afterCloseRef.current = 'trigger';
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <SmallButton
          square
          aria-label={`「${title}」のほかの整理`}
          title="ほかの整理"
          className="data-[state=open]:bg-paper-sunken"
        >
          <Ellipsis aria-hidden="true" className="size-4" />
        </SmallButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          data-capture-menu
          aria-label={`「${title}」のほかの整理`}
          align="end"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            if (afterCloseRef.current === 'trigger') return;
            event.preventDefault();
            if (afterCloseRef.current === 'input') onDone();
          }}
          className="z-40 min-w-40 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line focus:outline-none"
        >
          {items.map(({ label, Icon, run, after }) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                afterCloseRef.current = after;
                setOpen(false);
                run();
              }}
              className="flex min-h-8 w-full items-center gap-2 rounded px-2 text-left text-sm text-ink hover:bg-paper-sunken"
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {label}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** 整理するボタンの並び：今日・明日・来週・日付を選ぶ・1 週間後に聞く・… */
function Picks({
  task,
  today,
  focusFirst,
  onEdit,
  onDone,
}: {
  task: Task;
  today: DateOnly;
  /** 出したときに、先頭のボタンへフォーカスを移す（「いま決める」を押したとき） */
  focusFirst: boolean;
  onEdit: () => void;
  onDone: () => void;
}) {
  const repositories = useRepositories();
  const actions = organizeActions(repositories, [task], today);
  return (
    <div className="relative z-10 flex basis-full flex-wrap gap-1">
      {quickDates(today).map(({ label, date }, index) => (
        <SmallButton
          key={label}
          autoFocus={focusFirst && index === 0}
          aria-label={`「${task.title}」を${label}にする`}
          title={shortDateLabel(date)}
          onClick={() => {
            actions.date(date);
            onDone();
          }}
        >
          {label}
        </SmallButton>
      ))}
      <DatePickerInput
        label={`「${task.title}」の日付を選ぶ`}
        value=""
        min={today}
        onChange={(value) => {
          if (value === '') return;
          actions.date(value);
          onDone();
        }}
        className={cx(SMALL_BUTTON_CLASS, 'w-7')}
        face={<Calendar className="size-4" />}
      />
      <SmallButton
        aria-label={`「${task.title}」は 1 週間後に聞く`}
        onClick={() => {
          actions.later();
          onDone();
        }}
      >
        <Later aria-hidden="true" className="size-4" />1 週間後に聞く
      </SmallButton>
      <MoreMenu
        title={task.title}
        onEdit={onEdit}
        onNote={actions.note}
        onTrash={actions.trash}
        onDone={onDone}
      />
    </div>
  );
}

interface RowProps {
  task: Task;
  today: DateOnly;
  selected: boolean;
  onSelect: (event: MouseEvent) => void;
  onContextMenu: (event: MouseEvent) => void;
  onEdit: () => void;
  /** 操作が終わって、入力欄へ戻るとき */
  onDone: () => void;
}

/** カードの枠と題名。題名のボタンを見えない面でカード全体に広げ、どこを押しても選べるようにする */
function RowFrame({
  task,
  selected,
  onSelect,
  onContextMenu,
  onEdit,
  below,
  children,
}: Omit<RowProps, 'today' | 'onDone'> & {
  /** 題名の下の 1 行 */
  below: ReactNode;
  children: ReactNode;
}) {
  return (
    <li
      data-capture-card
      onContextMenu={onContextMenu}
      onKeyDown={blockKeyboardContextMenuKey}
      className={cx(
        // 横に並んだカードは高さがそろうので、ボタンは下の端に寄せて並びをそろえる
        'group/card relative isolate flex min-w-0 flex-wrap content-between items-center gap-x-2 gap-y-2 rounded-xl px-4 py-2.5 ring-1 select-none',
        selected ? 'bg-ai-soft ring-ai' : 'bg-paper-raised ring-line',
      )}
    >
      <Glow className="inset-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          id={captureCardId(task.id)}
          data-card-title
          aria-pressed={selected}
          title={task.title}
          onClick={onSelect}
          onDoubleClick={(event) => {
            // 続けて選んでいる途中（Ctrl・Shift）では開かない
            if (!event.ctrlKey && !event.metaKey && !event.shiftKey) onEdit();
          }}
          className="block min-h-6 max-w-full cursor-default truncate text-left text-sm font-semibold text-ink after:absolute after:inset-0 after:rounded-xl focus-visible:outline-hidden focus-visible:after:ring-2 focus-visible:after:ring-ai"
        >
          {task.title}
        </button>
        {below}
      </div>
      {children}
    </li>
  );
}

/**
 * Inbox の 1 件（2026-12-25 の依頼）。ふだんは書いた日だけを出し、マウスを乗せた・選んだ・キーボードで入ったときに、
 * 同じ場所をボタンに入れ替える（場所は先に取ってあるので、出てもカードは動かない）
 */
export function AskingRow({
  today,
  onDone,
  lead,
  ...frame
}: RowProps & {
  /** 触らなくても、ボタンを出しておくか */
  lead: boolean;
}) {
  const { task, selected } = frame;
  const open = lead || selected;
  return (
    <RowFrame
      {...frame}
      below={
        task.body !== '' && (
          <p title={task.body} className="truncate text-xs text-ink-muted">
            {task.body}
          </p>
        )
      }
    >
      <div className="grid basis-full items-center *:col-start-1 *:row-start-1">
        <p
          className={cx(
            'text-xs text-ink-muted',
            open
              ? 'opacity-0'
              : 'group-hover/card:opacity-0 group-has-focus-visible/card:opacity-0 group-has-data-[state=open]/card:opacity-0',
          )}
        >
          <span className="sr-only">書いた日：</span>
          <time dateTime={task.createdAt}>{addedLabel(task.createdAt, today)}</time>
        </p>
        <div
          className={cx(
            'relative z-10 transition-opacity motion-reduce:transition-none',
            // 指の操作では「乗せる」がないので、見えないボタンを押してしまわないようにする（押すと選ばれて、出てくる）
            !open &&
              'opacity-0 group-hover/card:opacity-100 group-has-focus-visible/card:opacity-100 has-data-[state=open]:opacity-100 pointer-coarse:pointer-events-none',
          )}
        >
          <Picks
            task={task}
            today={today}
            focusFirst={false}
            onEdit={frame.onEdit}
            onDone={onDone}
          />
        </div>
      </div>
    </RowFrame>
  );
}

/** あとで聞くものの 1 件。「いま決める」を押すと、その場で選べる（2026-12-25 の依頼） */
export function WaitingRow({
  today,
  onDone,
  deciding,
  onToggleDeciding,
  ...frame
}: RowProps & { deciding: boolean; onToggleDeciding: () => void }) {
  const { task } = frame;
  return (
    <RowFrame
      {...frame}
      below={
        task.askOn != null && (
          <p className="text-xs text-ink-muted">{`${shortDateLabel(task.askOn)}にまた聞きます`}</p>
        )
      }
    >
      <SmallButton
        aria-expanded={deciding}
        aria-label={deciding ? `「${task.title}」を閉じる` : `「${task.title}」をいま決める`}
        onClick={onToggleDeciding}
        className="relative z-10"
      >
        {deciding ? '閉じる' : 'いま決める'}
      </SmallButton>
      {deciding && (
        <Picks task={task} today={today} focusFirst onEdit={frame.onEdit} onDone={onDone} />
      )}
    </RowFrame>
  );
}
