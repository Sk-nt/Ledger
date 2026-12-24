import * as ContextMenu from '@radix-ui/react-context-menu';
import { useRef, useState } from 'react';
import { useMatch, useNavigate } from 'react-router';
import {
  CaretDownIcon as ChevronDown,
  CaretRightIcon as ChevronRight,
  FolderSimpleIcon as Folder,
  NoteIcon as Notebook,
  PlusIcon as Plus,
} from '../../components/icons';
import { childFolders, rootNoteOf, topLevelNotes } from '../../domain/notes';
import type { Note } from '../../domain/types';
import { cx } from '../../lib/cx';
import { useNoteFolders, useNotes } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import { SidebarLink, type SidebarProps } from '../sidebar/SidebarLink';
import {
  FolderActionDialogs,
  FolderMenuItems,
  MENU_CONTENT_CLASS,
  type FolderAction,
} from './folderActions';
import { createNoteAndOpen } from './noteActions';

/** サイドバーの「Notes」：すべてのノートと、フォルダの木 */
export function NoteLinks({
  onNavigate,
  headingClassName,
}: SidebarProps & { headingClassName: string }) {
  const notes = useNotes();
  const folders = useNoteFolders();
  const repositories = useRepositories();
  const navigate = useNavigate();
  const [action, setAction] = useState<FolderAction | null>(null);
  // 閉じたフォルダ（初めは全部開いている）
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  // メニューから別の画面へ移るときは、閉じたメニューがフォルダへフォーカスを戻さないようにする
  // （戻すと、開いたノートのタイトル欄からフォーカスが奪われ、打った文字が入らない）
  const leavingRef = useRef(false);

  const noteList = notes.status === 'ready' ? notes.data : [];
  const folderList = folders.status === 'ready' ? folders.data : [];
  // ノートを開いているときは、そのノートの入っているフォルダ（なければ「すべてのノート」）を選択中に見せる
  const openNoteId = useMatch('/notes/:noteId')?.params.noteId;
  const openNote =
    openNoteId === undefined ? undefined : noteList.find((note) => note.id === openNoteId);
  // ページを開いているときは、親のノートの入っているフォルダ
  const openNoteFolderId =
    openNote === undefined ? undefined : rootNoteOf(openNote, noteList)?.folderId;

  function newNote(folderId: string | null) {
    onNavigate?.();
    createNoteAndOpen(repositories, navigate, { folderId });
  }

  function toggle(id: string) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  }

  function renderFolders(parentId: string | null, depth: number) {
    const children = childFolders(parentId, folderList);
    if (children.length === 0) return null;
    return (
      <ul className={cx('space-y-0.5', depth > 0 && 'ml-3 border-l border-line pl-1.5')}>
        {children.map((folder) => {
          const hasChildren = folderList.some((f) => f.parentId === folder.id);
          const open = !collapsed.has(folder.id);
          return (
            <li key={folder.id}>
              <ContextMenu.Root>
                {/* 右クリック（キーボードでは Shift＋F10）で、フォルダの操作を出す */}
                <ContextMenu.Trigger asChild>
                  <div className="flex items-center">
                    {hasChildren ? (
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-label={`フォルダ「${folder.name}」の中を${open ? '閉じる' : '開く'}`}
                        onClick={() => {
                          toggle(folder.id);
                        }}
                        className="inline-flex size-6 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-paper hover:text-ink"
                      >
                        {open ? (
                          <ChevronDown aria-hidden="true" className="size-4" />
                        ) : (
                          <ChevronRight aria-hidden="true" className="size-4" />
                        )}
                      </button>
                    ) : (
                      <span aria-hidden="true" className="w-6 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <SidebarLink
                        to={`/notes/folders/${folder.id}`}
                        icon={<Folder />}
                        onNavigate={onNavigate}
                        count={countNotes(noteList, folder.id)}
                        active={openNoteFolderId === folder.id}
                        countLabel="ノート"
                      >
                        {folder.name}
                      </SidebarLink>
                    </div>
                  </div>
                </ContextMenu.Trigger>
                <ContextMenu.Portal>
                  <ContextMenu.Content
                    aria-label={`フォルダ「${folder.name}」の操作`}
                    onCloseAutoFocus={(event) => {
                      if (!leavingRef.current) return;
                      leavingRef.current = false;
                      event.preventDefault();
                    }}
                    collisionPadding={8}
                    className={MENU_CONTENT_CLASS}
                  >
                    <FolderMenuItems
                      folder={folder}
                      onNewNote={() => {
                        leavingRef.current = true;
                        newNote(folder.id);
                      }}
                      onAction={setAction}
                    />
                  </ContextMenu.Content>
                </ContextMenu.Portal>
              </ContextMenu.Root>
              {open && renderFolders(folder.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    // 見出しと「すべてのノート」の間は、Tasks の「すべてのタスク」と同じ（space-y-4）
    <section aria-labelledby="sidebar-notes-heading" className="space-y-4">
      <div className="flex items-center justify-between pr-1 in-data-drawer:pr-11">
        <h2 id="sidebar-notes-heading" className={headingClassName}>
          Notes
        </h2>
        <div className="flex items-center">
          <button
            type="button"
            aria-label="フォルダを追加"
            title="フォルダを追加"
            onClick={() => {
              setAction({ kind: 'create', parent: null });
            }}
            className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper hover:text-ink"
          >
            <Folder aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label="ノートを追加"
            title="ノートを追加"
            onClick={() => {
              newNote(null);
            }}
            className="inline-flex size-7 items-center justify-center rounded-md text-ink-muted hover:bg-paper hover:text-ink"
          >
            <Plus aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <ul className="space-y-0.5">
          <li>
            <SidebarLink
              to="/notes"
              end
              icon={<Notebook />}
              onNavigate={onNavigate}
              count={topLevelNotes(noteList).length}
              countLabel="ノート"
              active={openNoteFolderId === null}
            >
              すべてのノート
            </SidebarLink>
          </li>
        </ul>
        {folders.status === 'error' ? (
          <p className="px-2.5 py-1.5 text-xs text-red-800">フォルダを読み込めませんでした</p>
        ) : (
          renderFolders(null, 0)
        )}
      </div>

      <FolderActionDialogs
        action={action}
        onClose={() => {
          setAction(null);
        }}
        folders={folderList}
        notes={noteList}
        onCreated={(folder) => {
          // 親を閉じていたら開いて、追加したフォルダが見えるようにする
          if (folder.parentId !== null && collapsed.has(folder.parentId)) toggle(folder.parentId);
        }}
      />
    </section>
  );
}

/** そのフォルダに直接入っているノートの数 */
function countNotes(notes: readonly Note[], folderId: string): number {
  return notes.filter((note) => note.folderId === folderId).length;
}
