import * as ContextMenu from '@radix-ui/react-context-menu';
import { useState } from 'react';
import {
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  PencilSimpleIcon as Pencil,
  PlusIcon as Plus,
  TrashIcon as Trash2,
} from '../../components/icons';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { MAIN_LIST_ID, nextListColor } from '../../domain/calendarLists';
import { useRepositories } from '../../state/repositoriesContext';
import type { CalendarList } from '../../domain/types';
import { fillStyle } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { toggleListHidden, useHiddenListIds } from '../../state/hiddenLists';
import { useCalendarLists } from '../../state/liveData';
import { CalendarListDialog } from './CalendarListDialog';

const ITEM_CLASS =
  'flex min-h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm text-ink outline-none select-none data-[highlighted]:bg-paper-sunken';

/**
 * カレンダーのリスト（仕事・プライベートなど）。チェックを外すと、そのリストの予定・タスクを
 * カレンダーとクイックカレンダーに出さない（タスクの画面には効かない）
 */
export function CalendarListPanel({ headingClassName }: { headingClassName: string }) {
  const lists = useCalendarLists();
  const hidden = useHiddenListIds();
  // undefined = 閉じている、null = 新しく作る
  const [editing, setEditing] = useState<CalendarList | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<CalendarList | null>(null);
  const repositories = useRepositories();
  const data = lists.status === 'ready' ? lists.data : [];

  return (
    <section aria-labelledby="sidebar-calendar-lists-heading" className="space-y-1">
      <div className="flex items-center justify-between pr-1">
        <h3 id="sidebar-calendar-lists-heading" className={headingClassName}>
          カレンダーリスト
        </h3>
        <button
          type="button"
          aria-label="カレンダーリストを作成"
          title="カレンダーリストを作成"
          onClick={() => {
            setEditing(null);
          }}
          className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper hover:text-ink"
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
      <ul className="space-y-0.5">
        {data.map((list) => (
          <ContextMenu.Root key={list.id}>
            {/* 右クリック（キーボードでは Shift＋F10）で、編集・表示の切り替え・削除（2026-12-17 の依頼） */}
            <ContextMenu.Trigger asChild>
              <li>
                <label className="flex min-h-9 min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm text-ink hover:bg-paper-sunken">
                  <input
                    type="checkbox"
                    checked={!hidden.includes(list.id)}
                    onChange={() => {
                      toggleListHidden(list.id);
                    }}
                    className="size-4 shrink-0"
                  />
                  <span
                    aria-hidden="true"
                    style={fillStyle(list.color)}
                    className="size-2.5 shrink-0 rounded-full"
                  />
                  <span className="truncate">{list.name}</span>
                </label>
              </li>
            </ContextMenu.Trigger>
            <ContextMenu.Portal>
              <ContextMenu.Content
                aria-label={`カレンダーリスト「${list.name}」の操作`}
                collisionPadding={8}
                className="z-40 min-w-44 rounded-lg bg-paper-raised p-1 shadow-xl ring-1 ring-line"
              >
                <ContextMenu.Item
                  onSelect={() => {
                    setEditing(list);
                  }}
                  className={ITEM_CLASS}
                >
                  <Pencil aria-hidden="true" className="size-4" />
                  名前・色を変更
                </ContextMenu.Item>
                <ContextMenu.Item
                  onSelect={() => {
                    toggleListHidden(list.id);
                  }}
                  className={ITEM_CLASS}
                >
                  {hidden.includes(list.id) ? (
                    <Eye aria-hidden="true" className="size-4" />
                  ) : (
                    <EyeOff aria-hidden="true" className="size-4" />
                  )}
                  {hidden.includes(list.id) ? 'カレンダーに表示する' : 'カレンダーで隠す'}
                </ContextMenu.Item>
                {list.id !== MAIN_LIST_ID && (
                  <ContextMenu.Item
                    onSelect={() => {
                      setDeleting(list);
                    }}
                    className={cx(ITEM_CLASS, 'text-red-700')}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    削除
                  </ContextMenu.Item>
                )}
              </ContextMenu.Content>
            </ContextMenu.Portal>
          </ContextMenu.Root>
        ))}
      </ul>
      <CalendarListDialog
        open={editing !== undefined}
        onOpenChange={(open) => {
          if (!open) setEditing(undefined);
        }}
        list={editing ?? null}
        initialColor={nextListColor(data)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`カレンダーリスト「${deleting?.name ?? ''}」を削除`}
        description="このカレンダーリストの予定とタスクは「メイン」へ移ります。"
        confirmLabel="削除"
        danger
        onConfirm={async () => {
          if (deleting) await repositories.calendarLists.remove(deleting.id);
        }}
      />
    </section>
  );
}
