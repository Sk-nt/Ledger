import * as ContextMenu from '@radix-ui/react-context-menu';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowSquareOutIcon as Open,
  PencilSimpleIcon as Pencil,
  PlusIcon as Plus,
  TrashIcon as Trash2,
} from '../../components/icons';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { noteTitle, pagesOf } from '../../domain/notes';
import type { Note } from '../../domain/types';
import { cx } from '../../lib/cx';
import { useRepositories } from '../../state/repositoriesContext';
import { excerpt } from './format';
import { createNoteAndOpen } from './noteActions';
import { FolderNameDialog } from './FolderNameDialog';
import { MENU_CONTENT_CLASS, MENU_ITEM_CLASS } from './folderActions';
import { useMediaQuery } from '../../state/media';
import { showToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';
import { removeNotesWithUndo } from './noteBulkActions';
import { OVERLAY_SELECTOR, TYPING_SELECTOR } from './shortcutScope';

/**
 * ページのコピー・切り取り（アプリの中だけ。2026-12-18）。貼り付けると、開いているノートのページとして
 * 複製を作る（コピー）か、そのノートへ移す（切り取り）。ほかのノートのページも移せる
 */
type PageClipboard = { mode: 'copy' | 'cut'; ids: string[] } | null;
let pageClipboard: PageClipboard = null;

/**
 * クリップボードの入れ替えは、部品の外のこの関数だけで行う
 * （部品の中で外の変数を書き換えると、React の決まり（react-hooks/globals）に反するため）
 */
function setPageClipboard(next: PageClipboard): void {
  pageClipboard = next;
}

function copyTitle(title: string): string {
  return title.trim() === '' ? '' : `${title}（コピー）`;
}

function pageTitle(note: Note, isRoot: boolean): string {
  if (note.title.trim() !== '') return note.title;
  return isRoot ? '無題のノート' : '無題のページ';
}

/**
 * ノートの設定パネルの「ページ」。親のノートと、その中のページを並べ、
 * 押すとそのページを開く（タイトルと本文の始めを小さく見せる）。ページの中ではページを作らず、親に足す。
 * 右クリックで、開く・名前を変更・削除（2026-12-18 の依頼）。
 * ページ（サブノート）は、マウスのクリックで開き、Ctrl・⌘＋クリックで足し外し、Shift＋クリックで範囲を選ぶ
 * （何も選んでいなければ、開いているページから選び始める）。選んでいるときは、Ctrl＋A・C・X・V、Delete、F2、Esc が使える。
 * クリックで開いた直後は一覧からフォーカスが外れるので、Ctrl＋C・X・V だけは入力欄の外ならどこでも受ける
 */
export function NotePages({
  root,
  current,
  notes,
}: {
  root: Note;
  current: Note;
  notes: readonly Note[];
}) {
  const repositories = useRepositories();
  const navigate = useNavigate();
  const pages = pagesOf(root.id, notes);
  const items = [root, ...pages];
  const coarse = useMediaQuery('(pointer: coarse)');
  const [renaming, setRenaming] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState<Note | null>(null);
  // 選んだページをまとめて削除する前の確認
  const [deletingSelection, setDeletingSelection] = useState(false);
  const deletingRoot = deleting !== null && deleting.id === root.id;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const anchorRef = useRef<string | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const pageIds = pages.map((page) => page.id);
  // 消えたページは選択から外す
  const selectedPages = pages.filter((page) => selected.has(page.id));

  function handlePageClick(event: MouseEvent<HTMLAnchorElement>, id: string) {
    // 指のタップとキーボードの Enter は、これまでどおり開く
    const native = event.nativeEvent as globalThis.MouseEvent & { pointerType?: string };
    const byMouse = event.detail > 0 && (native.pointerType ?? 'mouse') === 'mouse';
    if (!byMouse) return;
    // 本文で選んだ文字が残っていると、続く Ctrl＋C・X がふつうのコピーになるので外す
    window.getSelection()?.removeAllRanges();
    // 何も押さずにクリックすると、そのまま開く（2026-12-21 の依頼）。Ctrl・Shift を押しながらだと選ぶ
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
      anchorRef.current = id;
      setSelected(new Set());
      return;
    }
    event.preventDefault();
    // クリックで開くとこの部品は作り直されるので、起点は「いま開いているページ」にする。
    // 開いているページも選んだ見た目なので、Ctrl・Shift で足し始めたら一緒に選ぶ（2026-12-23）
    const openId = current.id === root.id ? null : current.id;
    anchorRef.current ??= openId;
    if (event.ctrlKey || event.metaKey) {
      const next = new Set(selected);
      if (selectedPages.length === 0 && openId !== null && openId !== id) next.add(openId);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      anchorRef.current = id;
      setSelected(next);
    } else if (event.shiftKey && anchorRef.current !== null) {
      const from = pageIds.indexOf(anchorRef.current);
      const to = pageIds.indexOf(id);
      if (from < 0 || to < 0) {
        setSelected(new Set([id]));
        return;
      }
      setSelected(
        new Set([...selected, ...pageIds.slice(Math.min(from, to), Math.max(from, to) + 1)]),
      );
    } else {
      anchorRef.current = id;
      setSelected(new Set([...selected, id]));
    }
  }

  /** ページをまとめてゴミ箱に入れ、「元に戻す」を出す。失敗したら例外を投げる */
  async function trashPages(targets: readonly Note[]) {
    const name =
      targets.length === 1 && targets[0]
        ? `ページ「${pageTitle(targets[0], false)}」`
        : `${String(targets.length)} 件のページ`;
    await removeNotesWithUndo(repositories, targets, { label: name });
    setSelected(new Set());
    // 開いているページを消したら、親のノートへ戻る
    if (targets.some((page) => page.id === current.id)) void navigate(`/notes/${root.id}`);
  }

  function pastePages() {
    const clip = pageClipboard;
    if (clip === null) return;
    // コピー・切り取りしたページのうち、まだあるもの（ページでないものは除く）
    const sources = notes.filter((note) => note.parentId != null && clip.ids.includes(note.id));
    if (sources.length === 0) return;
    const count = `${String(sources.length)} 件のページ`;
    if (clip.mode === 'cut') {
      setPageClipboard(null);
      const moving = sources.filter((page) => page.parentId !== root.id);
      // 1 つのトランザクションで移す（途中で失敗したら 1 件も移さない）
      repositories.notes
        .updateMany(moving.map((page) => ({ id: page.id, patch: { parentId: root.id } })))
        .then(() => {
          setSelected(new Set(moving.map((page) => page.id)));
          showToast({ message: `${count}を「${pageTitle(root, true)}」へ移しました` });
        })
        .catch((error: unknown) => {
          reportActionError(error, 'ページを移せませんでした。もう一度お試しください');
        });
      return;
    }
    repositories.notes
      .createMany(
        sources.map((page) => ({
          title: copyTitle(page.title),
          body: page.body,
          parentId: root.id,
          taskIds: [...page.taskIds],
        })),
      )
      .then((created) => {
        setSelected(new Set(created.map((page) => page.id)));
        showToast({ message: `${count}を「${pageTitle(root, true)}」に複製しました` });
      })
      .catch((error: unknown) => {
        reportActionError(error, 'ページを貼り付けられませんでした。もう一度お試しください');
      });
  }

  /**
   * Ctrl＋C・X・V（コピー・切り取り・貼り付け）。扱ったら true。
   * 対象は、選んだページ → フォーカスのあるページ → 開いているページの順に決める
   */
  function handleClipboardKey(
    event: Pick<globalThis.KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'preventDefault'>,
    focusedPage: Note | undefined,
  ): boolean {
    if (!event.ctrlKey && !event.metaKey) return false;
    const key = event.key.toLowerCase();
    if (key === 'v') {
      if (pageClipboard === null) return false;
      event.preventDefault();
      pastePages();
      return true;
    }
    if (key !== 'c' && key !== 'x') return false;
    const single = focusedPage ?? pages.find((page) => page.id === current.id);
    const targets = selectedPages.length > 0 ? selectedPages : single ? [single] : [];
    // 文字を選んでいるときは、ふつうのコピーにする
    if (targets.length === 0 || (window.getSelection()?.toString() ?? '') !== '') return false;
    event.preventDefault();
    setPageClipboard({
      mode: key === 'c' ? 'copy' : 'cut',
      ids: targets.map((page) => page.id),
    });
    const count = `${String(targets.length)} 件のページ`;
    showToast({
      message:
        key === 'c'
          ? `${count}をコピーしました。貼り付けたいノートを開いて Ctrl＋V を押してください`
          : `${count}を切り取りました。移したいノートを開いて Ctrl＋V を押してください`,
    });
    return true;
  }

  // 一覧の外にフォーカスがあるとき（ページやノートを開いた直後など）のコピー・貼り付け。
  // 一覧の中で扱ったキーは defaultPrevented なので、二重には動かない
  const handleWindowKeyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.shiftKey || event.isComposing) return;
    if (event.target instanceof Element && event.target.closest(TYPING_SELECTOR)) return;
    if (document.querySelector(OVERLAY_SELECTOR)) return;
    // 右のパネルを閉じているときは使わない
    if (sectionRef.current === null || sectionRef.current.closest('[inert]')) return;
    handleClipboardKey(event, undefined);
  });
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => {
      handleWindowKeyDown(event);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, []);

  /** ページの一覧の中でのショートカット（ノートの一覧と同じキー） */
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || event.altKey || event.nativeEvent.isComposing) return;
    // 名前の変更の小窓で打ったキーもここへ届くので、文字の入力はそのまま通す
    if (event.target instanceof Element && event.target.closest(TYPING_SELECTOR)) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const focusedId =
      event.target instanceof Element
        ? event.target.closest('[data-page-id]')?.getAttribute('data-page-id')
        : undefined;
    const focusedPage = pages.find((page) => page.id === focusedId);
    // 選んでいなければ、フォーカスのあるページを対象にする
    const targets = selectedPages.length > 0 ? selectedPages : focusedPage ? [focusedPage] : [];
    if (handleClipboardKey(event, focusedPage)) return;
    if (mod && key === 'a') {
      if (pages.length === 0) return;
      event.preventDefault();
      setSelected(new Set(pageIds));
    } else if (!mod && (event.key === 'Delete' || event.key === 'Backspace')) {
      if (targets.length === 0) return;
      event.preventDefault();
      trashPages(targets).catch((error: unknown) => {
        reportActionError(error, 'ページを削除できませんでした。もう一度お試しください');
      });
    } else if (!mod && event.key === 'F2') {
      const [only] = targets;
      if (targets.length !== 1 || only === undefined) return;
      event.preventDefault();
      setRenaming(only);
    } else if (event.key === 'Escape' && selected.size > 0) {
      // 狭い画面でパネルが閉じないよう、ここで止める
      event.preventDefault();
      setSelected(new Set());
    }
  }

  return (
    // 右パネルの中で残りの高さを使い、一覧だけをスクロールする
    <section
      ref={sectionRef}
      aria-labelledby="note-pages-heading"
      onKeyDown={handleKeyDown}
      className="flex min-h-0 flex-1 flex-col gap-2"
    >
      <div className="flex shrink-0 items-center justify-between">
        <h2 id="note-pages-heading" className="text-sm font-medium text-ink">
          ページ
        </h2>
        <button
          type="button"
          onClick={() => {
            createNoteAndOpen(repositories, navigate, { parentId: root.id });
          }}
          className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 text-xs text-ink-muted hover:bg-paper-sunken hover:text-ink"
        >
          <Plus aria-hidden="true" className="size-4" />
          ページを追加
        </button>
      </div>
      {pages.length === 0 ? (
        <p className="text-xs text-ink-muted">ページはまだありません。</p>
      ) : (
        <ul
          aria-label="ページの一覧"
          className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1 py-0.5"
        >
          {items.map((item) => {
            const isRoot = item.id === root.id;
            const isCurrent = item.id === current.id;
            const isSelected = !isRoot && selected.has(item.id);
            // 選んだページの上で右クリックしたら、選んだものをまとめて消す
            const removesSelection = isSelected && selectedPages.length > 1;
            const preview = excerpt(item.body, 60);
            return (
              <li key={item.id}>
                <ContextMenu.Root>
                  <ContextMenu.Trigger asChild disabled={coarse}>
                    <Link
                      to={`/notes/${item.id}`}
                      aria-current={isCurrent ? 'page' : undefined}
                      data-page-id={isRoot ? undefined : item.id}
                      // クリックで開く。Ctrl・Shift を押しながらのクリックでページを選ぶ
                      onClick={
                        isRoot
                          ? undefined
                          : (event) => {
                              handlePageClick(event, item.id);
                            }
                      }
                      className={cx(
                        'block rounded-md px-2.5 py-1.5 text-sm select-none',
                        isSelected
                          ? // 選んだページもグレーで見せる（青は使わない。2026-12-21 の依頼）
                            'bg-paper-sunken text-ink ring-2 ring-ink-muted'
                          : isCurrent
                            ? 'bg-paper-sunken font-medium text-ink ring-1 ring-line'
                            : 'text-ink hover:bg-paper-sunken',
                        isCurrent && 'font-medium',
                        !isRoot && 'ml-3',
                      )}
                    >
                      <span className="block truncate">
                        {pageTitle(item, isRoot)}
                        {isSelected && <span className="sr-only">（選択中）</span>}
                      </span>
                      {preview !== '' && (
                        <span className="mt-0.5 block truncate text-xs font-normal text-ink-muted">
                          {preview}
                        </span>
                      )}
                    </Link>
                  </ContextMenu.Trigger>
                  <ContextMenu.Portal>
                    <ContextMenu.Content
                      aria-label={`${isRoot ? 'ノート' : 'ページ'}「${pageTitle(item, isRoot)}」の操作`}
                      collisionPadding={8}
                      className={MENU_CONTENT_CLASS}
                    >
                      <ContextMenu.Item
                        disabled={isCurrent}
                        onSelect={() => {
                          void navigate(`/notes/${item.id}`);
                        }}
                        className={MENU_ITEM_CLASS}
                      >
                        <Open aria-hidden="true" className="size-4" />
                        開く
                      </ContextMenu.Item>
                      <ContextMenu.Item
                        onSelect={() => {
                          setRenaming(item);
                        }}
                        className={MENU_ITEM_CLASS}
                      >
                        <Pencil aria-hidden="true" className="size-4" />
                        名前を変更
                      </ContextMenu.Item>
                      <ContextMenu.Separator className="my-1 h-px bg-line" />
                      <ContextMenu.Item
                        onSelect={() => {
                          if (removesSelection) setDeletingSelection(true);
                          else setDeleting(item);
                        }}
                        className={cx(MENU_ITEM_CLASS, 'text-red-700')}
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                        {removesSelection
                          ? `選んだ ${String(selectedPages.length)} 件を削除`
                          : isRoot
                            ? 'ノートを削除'
                            : 'ページを削除'}
                      </ContextMenu.Item>
                    </ContextMenu.Content>
                  </ContextMenu.Portal>
                </ContextMenu.Root>
              </li>
            );
          })}
        </ul>
      )}
      <FolderNameDialog
        open={renaming !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRenaming(null);
        }}
        title={renaming?.id === root.id ? 'ノートの名前を変更' : 'ページの名前を変更'}
        fieldLabel={renaming?.id === root.id ? 'ノート名' : 'ページ名'}
        initialName={renaming?.title ?? ''}
        submitLabel="変更する"
        onSubmit={async (name) => {
          if (renaming === null) return;
          await repositories.notes.update(renaming.id, { title: name });
        }}
      />
      <ConfirmDialog
        open={deletingSelection}
        onOpenChange={setDeletingSelection}
        title={`選んだ ${String(selectedPages.length)} 件のページを削除`}
        description="ページと、その中の写真・PDF をゴミ箱に移します。30 日間は設定の「ゴミ箱」から元に戻せます。紐づけたタスクは残ります。"
        confirmLabel="削除する"
        danger
        onConfirm={() => trashPages(selectedPages)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeleting(null);
        }}
        title={
          deleting === null
            ? ''
            : `${deletingRoot ? 'ノート' : 'ページ'}「${noteTitle(deleting)}」を削除`
        }
        description={
          deletingRoot
            ? 'ノートと、その中のページ・写真・PDF をゴミ箱に移します。30 日間は設定の「ゴミ箱」から元に戻せます。紐づけたタスクは残ります。'
            : 'ページと、その中の写真・PDF をゴミ箱に移します。30 日間は設定の「ゴミ箱」から元に戻せます。紐づけたタスクは残ります。'
        }
        confirmLabel="削除する"
        danger
        onConfirm={async () => {
          if (deleting === null) return;
          const target = deleting;
          await removeNotesWithUndo(repositories, [target], {
            label: `${deletingRoot ? 'ノート' : 'ページ'}「${noteTitle(target)}」`,
          });
          // 開いているページ（かノートごと）を消したら、親のノート・フォルダへ戻る
          if (deletingRoot) {
            void navigate(root.folderId === null ? '/notes' : `/notes/folders/${root.folderId}`);
          } else if (target.id === current.id) {
            void navigate(`/notes/${root.id}`);
          }
        }}
      />
    </section>
  );
}
