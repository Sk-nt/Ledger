import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { PlusIcon as Plus, XIcon as X } from '../../components/icons';
import { noteTitle } from '../../domain/notes';
import type { ID, Note } from '../../domain/types';
import { cx } from '../../lib/cx';
import { useNotes } from '../../state/liveData';
import { noteTabsStore, useNoteTabs } from '../../state/noteTabs';
import { useRepositories } from '../../state/repositoriesContext';
import { createNoteAndOpen } from './noteActions';

/**
 * 開いているノートを、ブラウザのタブのように並べて切り替える（2026-12-23 の依頼）。
 * ノートを開くとタブが増え、× か中央のボタンのクリックで閉じる（ノートは消えない）
 */
export function NoteTabs({ noteId }: { noteId: ID }) {
  const repositories = useRepositories();
  const navigate = useNavigate();
  const notes = useNotes();
  const tabs = useNoteTabs();
  const listRef = useRef<HTMLUListElement>(null);

  const byId = new Map<ID, Note>(
    notes.status === 'ready' ? notes.data.map((note) => [note.id, note]) : [],
  );
  const current = byId.get(noteId);
  const parentId = current?.parentId ?? null;
  // 親が見つからないページは、ふつうのノートとして扱う（ノートの画面と同じ）
  const rootId =
    current === undefined ? null : parentId !== null && byId.has(parentId) ? parentId : current.id;

  // メインページを入れ替えた（別の端末で入れ替えたものを含む）ノートのタブを、新しいメインページに合わせる
  const moved = tabs.flatMap((tab) => {
    const parent = byId.get(tab.rootId)?.parentId;
    return parent != null && byId.has(parent) ? [{ from: tab.rootId, to: parent }] : [];
  });
  useEffect(() => {
    for (const { from, to } of moved) noteTabsStore.getState().moveRoot(from, to);
  });

  useEffect(() => {
    if (rootId !== null) noteTabsStore.getState().open(rootId, noteId);
  }, [rootId, noteId]);

  // 消したノートのタブは出さない（元に戻すと、また出る）
  const shown = tabs.flatMap((tab) => {
    const root = byId.get(tab.rootId);
    if (root === undefined) return [];
    return [{ root, path: `/notes/${byId.has(tab.noteId) ? tab.noteId : root.id}` }];
  });

  // 開いているタブが、横にスクロールした外に隠れないようにする
  const count = shown.length;
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [rootId, count]);

  function close(id: ID) {
    const index = shown.findIndex((tab) => tab.root.id === id);
    if (id === rootId) {
      // 開いているタブを閉じたら、右隣（なければ左隣）へ。最後の 1 枚なら一覧へ
      const next = shown[index + 1] ?? shown[index - 1];
      void navigate(next?.path ?? '/notes');
    } else {
      listRef.current?.querySelector<HTMLElement>('[aria-current]')?.focus();
    }
    noteTabsStore.getState().close(id);
  }

  return (
    <nav
      aria-label="開いているノート"
      className="hidden h-10 shrink-0 items-end gap-1 bg-paper-sunken px-2 md:flex"
    >
      <ul ref={listRef} className="flex min-w-0 gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {shown.map(({ root, path }) => {
          const active = root.id === rootId;
          const title = noteTitle(root);
          return (
            <li
              key={root.id}
              onAuxClick={(event) => {
                if (event.button !== 1) return;
                event.preventDefault();
                close(root.id);
              }}
              className={cx(
                'flex h-8 w-48 min-w-28 shrink items-center rounded-t-lg pr-1',
                active ? 'bg-paper text-ink' : 'text-ink-muted hover:bg-paper-deep hover:text-ink',
              )}
            >
              <Link
                to={path}
                title={title}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'min-w-0 flex-1 truncate rounded-t-lg py-1.5 pl-3 text-xs focus-visible:-outline-offset-2',
                  active && 'font-medium',
                )}
              >
                {title}
              </Link>
              <button
                type="button"
                aria-label={`「${title}」のタブを閉じる`}
                title="タブを閉じる"
                onClick={() => {
                  close(root.id);
                }}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-line hover:text-ink focus-visible:-outline-offset-2"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        aria-label="新しいノートをタブで開く"
        title="新しいノート"
        onClick={() => {
          createNoteAndOpen(repositories, navigate);
        }}
        className="mb-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-deep hover:text-ink"
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </nav>
  );
}
