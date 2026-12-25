import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  ArrowLeftIcon as ArrowLeft,
  CaretLeftIcon as ChevronLeft,
  CaretRightIcon as ChevronRight,
  NoteIcon as Notebook,
  PinIcon as Pin,
  SidebarSimpleIcon as SidebarSimple,
  TrashIcon as Trash2,
  XIcon as X,
} from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { usePanelMotion } from '../../components/ui/usePanelMotion';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { folderPath, noteTitle, pagesOf } from '../../domain/notes';
import { isTaskDone } from '../../domain/task';
import type { Note, NoteFolder, StatusDef, Task } from '../../domain/types';
import { cx } from '../../lib/cx';
import { slashDateLabel } from '../../lib/dateLabel';
import { useBeforeLeave } from '../../lib/useBeforeLeave';
import { formatUpdatedAt } from '../../features/notes/format';
import { FolderPicker } from '../../features/notes/FolderPicker';
import RichTextEditor, {
  type AddedFile,
  type NoteBodyHandle,
} from '../../features/notes/RichTextEditor';
import { toggleNotePinned } from '../../features/notes/noteActions';
import { keepOtherBody } from '../../features/notes/noteConflictActions';
import { NoteConflictBar } from '../../features/notes/NoteConflictBar';
import { prepareNoteFile } from '../../features/notes/noteFiles';
import { NotePages } from '../../features/notes/NotePages';
import { PanelFold } from '../../features/notes/PanelFold';
import { dropUnsaved, keepUnsaved } from '../../features/notes/unsavedNotes';
import { reportActionError } from '../../features/tasks/taskActions';
import { captureEntry, parseCaptureDate, taskFromLine } from '../../domain/capture';
import { useToday } from '../../state/clock';
import { openQuickAdd } from '../../state/quickAddStore';
import { useNoteFolders, useNotes, useStatuses, useTasks } from '../../state/liveData';
import { useMediaQuery } from '../../state/media';
import { setNotePanelOpen, useNotePanelOpen } from '../../state/notePanel';
import { useRepositories } from '../../state/repositoriesContext';
import { useTaskPanel } from '../../state/taskPanel';
import { showToast, showUndoToast } from '../../state/toastStore';
import { HeaderSlot } from '../headerSlot';
import { PageContainer } from './PageContainer';

/** ノートの設定を、本文の横に並べて出す横幅 */
const WIDE_QUERY = '(min-width: 1024px)';

function taskName(task: Task): string {
  return task.title === '' ? '無題' : task.title;
}

/** ノートを 1 件開いて編集する画面 */
const PAGE_NAV_CLASS =
  'inline-flex size-7 items-center justify-center rounded-full text-ink-muted ring-1 ring-line hover:bg-paper-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';

export function NotePage() {
  const { noteId } = useParams();
  const notes = useNotes();
  const folders = useNoteFolders();
  const tasks = useTasks();
  const statuses = useStatuses();

  if ([notes, folders, tasks, statuses].some((s) => s.status === 'error')) {
    return (
      <PageContainer>
        <ErrorState title="ノートを読み込めませんでした" />
      </PageContainer>
    );
  }
  if (
    notes.status !== 'ready' ||
    folders.status !== 'ready' ||
    tasks.status !== 'ready' ||
    statuses.status !== 'ready'
  ) {
    return (
      <PageContainer>
        <LoadingState />
      </PageContainer>
    );
  }

  const note = notes.data.find((n) => n.id === noteId);
  if (!note) {
    return (
      <PageContainer>
        <EmptyState
          icon={<Notebook />}
          title="ノートが見つかりません"
          description="削除された可能性があります。"
          action={<Link to="/notes">すべてのノートへ</Link>}
        />
      </PageContainer>
    );
  }

  return (
    <NoteEditor
      key={note.id}
      note={note}
      notes={notes.data}
      folders={folders.data}
      tasks={tasks.data}
      statuses={statuses.data}
    />
  );
}

function NoteEditor({
  note,
  notes,
  folders,
  tasks,
  statuses,
}: {
  note: Note;
  notes: readonly Note[];
  folders: readonly NoteFolder[];
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
}) {
  const repositories = useRepositories();
  const navigate = useNavigate();
  const location = useLocation();
  const today = useToday();
  const [deleting, setDeleting] = useState(false);
  const bodyRef = useRef<NoteBodyHandle>(null);
  // 書いている間に別の端末から届いた本文の控え（この画面を開いている間は、1 つにまとめる）
  const collidedRef = useRef<string | null>(null);
  // ページなら親のノート（親が見つからなければ、このノートをふつうのノートとして扱う）
  const parent = note.parentId == null ? undefined : notes.find((n) => n.id === note.parentId);
  const root = parent ?? note;
  // 親のノートと、その中のページの並び（右パネルの「ページ」と同じ順）
  const sequence = [root, ...pagesOf(root.id, notes)];
  const pageIndex = sequence.findIndex((n) => n.id === note.id);
  const prevPage = pageIndex > 0 ? sequence[pageIndex - 1] : undefined;
  const nextPage = sequence[pageIndex + 1];
  const path = root.folderId === null ? [] : folderPath(root.folderId, folders);
  // 閉じると一つ上へ戻る（ページなら親のノート、ノートなら入っているフォルダ・すべてのノート）
  const closeTo = parent
    ? `/notes/${parent.id}`
    : root.folderId === null
      ? '/notes'
      : `/notes/folders/${root.folderId}`;

  /** 写真・PDF を保存する。大きな PDF はこの端末だけに置き、そのことを知らせる */
  async function addFile(file: File): Promise<AddedFile | null> {
    try {
      const { input, local } = await prepareNoteFile(file);
      const saved = await repositories.noteFiles.add(note.id, input, local);
      if (local) {
        showToast({
          message: `「${file.name}」は大きいので、この端末だけに保存しました（ほかの端末には出ません）`,
        });
      }
      return {
        fileId: saved.id,
        kind: input.mime === 'application/pdf' ? 'pdf' : 'image',
        name: file.name,
      };
    } catch (error: unknown) {
      reportActionError(error, `「${file.name}」を入れられませんでした。もう一度お試しください`);
      return null;
    }
  }

  /** 選んだ文字から、このノートと紐づいたタスクを作る（追加の小窓で確かめてから保存する） */
  function createTaskFrom(text: string) {
    const entry = captureEntry('', text);
    if (entry === null) return;
    openQuickAdd({
      dueDate: parseCaptureDate(text, today),
      draft: { ...entry, noteIds: [note.id] },
    });
  }

  const { openTask } = useTaskPanel();
  // 本文の行の右に出す札。期日と完了は、いつもタスクの今の値を見せる
  const chipOf = useCallback(
    (taskId: string) => {
      const task = tasks.find((t) => t.id === taskId);
      if (task === undefined) return null;
      const done = isTaskDone(task, statuses);
      const due = task.dueDate === null ? '' : `・${slashDateLabel(task.dueDate)}`;
      return { label: done ? 'タスク・完了' : `タスク${due}`, done };
    },
    [tasks, statuses],
  );

  /** このノートの関連タスクを変える（本文の保存と重ならないよう、今の値を読んでから） */
  async function changeLinks(change: (taskIds: readonly string[]) => string[]) {
    const current = await repositories.notes.get(note.id);
    if (current) await repositories.notes.update(note.id, { taskIds: change(current.taskIds) });
  }

  /** チェックボックスの行を、そのままタスクにする（小窓は出さない。2026-12-25 の依頼） */
  async function createLineTasks(lines: string[]): Promise<(string | null)[]> {
    const ids: (string | null)[] = [];
    const created: Task[] = [];
    try {
      for (const line of lines) {
        const entry = taskFromLine(line, today);
        // リマインドの既定は「しない」（2026-12-21 の依頼。タスクの追加と同じ）
        const task = entry && (await repositories.tasks.create({ ...entry, reminders: [] }));
        ids.push(task?.id ?? null);
        if (task) created.push(task);
      }
    } catch (error: unknown) {
      reportActionError(error, 'タスクにできなかった行があります。もう一度お試しください');
    }
    const [first] = created;
    if (first !== undefined) {
      const createdIds = created.map((task) => task.id);
      try {
        await changeLinks((taskIds) => [...taskIds, ...createdIds]);
      } catch (error: unknown) {
        reportActionError(error, '関連タスクに入れられませんでした');
      }
      showUndoToast(
        created.length === 1
          ? `「${first.title}」をタスクにしました`
          : `${String(created.length)} 件をタスクにしました`,
        async () => {
          await repositories.tasks.softDeleteMany(createdIds);
          await changeLinks((taskIds) => taskIds.filter((id) => !createdIds.includes(id)));
        },
      );
    }
    return ids;
  }

  function save(patch: Parameters<typeof repositories.notes.update>[1]) {
    repositories.notes.update(note.id, patch).catch((error: unknown) => {
      reportActionError(error, 'ノートを保存できませんでした。もう一度お試しください');
    });
  }

  // タイトルと本文は、保存が終わる前に画面を閉じても残るよう、先に控えてから保存する
  function saveTitle(title: string) {
    keepUnsaved(note.id, 'title', title);
    repositories.notes
      .update(note.id, { title })
      .then(() => {
        dropUnsaved(note.id, 'title', title);
      })
      .catch((error: unknown) => {
        reportActionError(error, 'ノートを保存できませんでした。もう一度お試しください');
      });
  }

  /** 本文を書いている間に、別の端末で直した本文が届いた。書いている方を残し、届いた方は控えにする */
  function keepCollided(body: string) {
    keepOtherBody(repositories, note, collidedRef.current, body)
      .then((copyId) => {
        collidedRef.current = copyId;
      })
      .catch((error: unknown) => {
        reportActionError(error, '別の端末で直した内容を、控えに残せませんでした');
      });
  }

  const focusTitle = (location.state as { focusTitle?: boolean } | null)?.focusTitle === true;
  // 右のパネル（ノートの設定）。広い画面でははじめから出し、狭い画面では押したときだけ上に重ねて出す
  const wideScreen = useMediaQuery(WIDE_QUERY);
  const wideOpen = useNotePanelOpen();
  const [narrowOpen, setNarrowOpen] = useState(false);
  const showPanel = wideScreen ? wideOpen : narrowOpen;
  // 開け閉めしたときだけ動かす（タブで切り替えるたびに動くと、ちらついて見える）
  const panelMotion = usePanelMotion(showPanel);
  function setShowPanel(open: boolean) {
    if (wideScreen) setNotePanelOpen(open);
    else setNarrowOpen(open);
  }
  const panelId = useId();

  return (
    <div className="relative flex h-full overflow-hidden">
      {/* タイトルは、画面上部のバーの左側（検索窓の反対側）に出す */}
      <HeaderSlot>
        <Link
          to={closeTo}
          aria-label={parent ? `「${noteTitle(parent)}」へ戻る` : '一覧へ戻る'}
          title={parent ? `「${noteTitle(parent)}」へ戻る` : '一覧へ戻る'}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        {/* ピン留めは、タイトルのすぐ右（タイトルの長さに合わせて動く。2026-12-18 の依頼）。
            ピン留めはノートの一覧の並びなので、一覧に出ないページには出さない */}
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <TitleInput
            note={note}
            autoFocus={focusTitle}
            onSave={saveTitle}
            onEnter={() => {
              bodyRef.current?.focusStart();
            }}
          />
          {!parent && (
            <Button
              variant="ghost"
              aria-label="一覧の先頭にピン留め"
              title={note.pinned === true ? 'ピン留めを外す' : '一覧の先頭にピン留め'}
              aria-pressed={note.pinned === true}
              onClick={() => {
                toggleNotePinned(repositories, note);
              }}
              className={cx('shrink-0 px-2', note.pinned === true && 'text-ai')}
            >
              <Pin
                aria-hidden="true"
                className="size-4"
                fill={note.pinned === true ? 'currentColor' : 'none'}
              />
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          aria-label="ノートの設定"
          title="ノートの設定"
          aria-expanded={showPanel}
          aria-controls={panelId}
          className={cx('shrink-0 px-2', showPanel && 'bg-paper-sunken text-ink')}
          onClick={() => {
            setShowPanel(!showPanel);
          }}
        >
          <SidebarSimple aria-hidden="true" className="size-5 -scale-x-100" />
        </Button>
      </HeaderSlot>
      {/* 画面の見出し（読み上げ用）。見た目は上のバーのタイトルの入力欄が兼ねる */}
      <h1 className="sr-only">{note.title.trim() === '' ? '無題のノート' : note.title}</h1>

      {/* 本文は左右の端まで広げ（2026-12-25 の依頼）、長いときは本文の中だけをスクロールする */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 py-3">
        {/* パンくずリスト：すべてのノート › フォルダ › 親のノート › このノート（2026-12-17 の依頼） */}
        <div className="flex items-center gap-3 px-4 sm:px-6">
          <nav aria-label="パンくずリスト" className="min-w-0 flex-1 text-xs text-ink-muted">
            <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <li>
                <Link to="/notes" className="hover:text-ink hover:underline">
                  すべてのノート
                </Link>
              </li>
              {path.map((folder) => (
                <li key={folder.id} className="flex items-center gap-1.5">
                  <span aria-hidden="true">›</span>
                  <Link
                    to={`/notes/folders/${folder.id}`}
                    className="hover:text-ink hover:underline"
                  >
                    {folder.name}
                  </Link>
                </li>
              ))}
              {parent && (
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true">›</span>
                  <Link to={`/notes/${parent.id}`} className="hover:text-ink hover:underline">
                    {noteTitle(parent)}
                  </Link>
                </li>
              )}
              <li className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden="true">›</span>
                <span aria-current="page" className="truncate font-medium text-ink">
                  {noteTitle(note)}
                </span>
              </li>
            </ol>
          </nav>
          {/* 前後のページへ移るボタン（本文の上の右端。2026-12-25 の依頼）。ページがあるノートだけ */}
          {sequence.length > 1 && (
            <nav aria-label="ページの移動" className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={prevPage === undefined}
                aria-label={
                  prevPage === undefined ? '前のページ' : `前のページ「${noteTitle(prevPage)}」`
                }
                title={prevPage === undefined ? undefined : noteTitle(prevPage)}
                onClick={() => {
                  if (prevPage) void navigate(`/notes/${prevPage.id}`);
                }}
                className={PAGE_NAV_CLASS}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
              </button>
              <span className="min-w-12 text-center text-xs text-ink-muted tabular-nums">
                {`${String(pageIndex + 1)} / ${String(sequence.length)}`}
              </span>
              <button
                type="button"
                disabled={nextPage === undefined}
                aria-label={
                  nextPage === undefined ? '次のページ' : `次のページ「${noteTitle(nextPage)}」`
                }
                title={nextPage === undefined ? undefined : noteTitle(nextPage)}
                onClick={() => {
                  if (nextPage) void navigate(`/notes/${nextPage.id}`);
                }}
                className={PAGE_NAV_CLASS}
              >
                <ChevronRight aria-hidden="true" className="size-4" />
              </button>
            </nav>
          )}
        </div>
        <div className="shrink-0 px-4 empty:hidden sm:px-6">
          <NoteConflictBar
            note={note}
            notes={notes}
            onSaveBody={() => bodyRef.current?.saveNow() ?? Promise.resolve(true)}
          />
        </div>
        <RichTextEditor
          ref={bodyRef}
          stored={note.body}
          label="本文"
          onCollide={keepCollided}
          onSave={async (body) => {
            keepUnsaved(note.id, 'body', body);
            await repositories.notes.update(note.id, { body });
            dropUnsaved(note.id, 'body', body);
          }}
          onAddFile={addFile}
          onCreateTask={createTaskFrom}
          lineTasks={{ create: createLineTasks, chipOf, open: openTask }}
        />
      </div>

      {/* 閉じていても描いて隠しておく（開くときは見せて動かすだけ。2026-12-24 の依頼） */}
      <aside
        id={panelId}
        aria-label="ノートの設定"
        onKeyDown={(event) => {
          if (!wideScreen && event.key === 'Escape' && !event.defaultPrevented) {
            setShowPanel(false);
          }
        }}
        inert={!showPanel}
        aria-hidden={!showPanel || undefined}
        className={cx(
          // 上の設定・ページの一覧・下の削除ボタンを縦に並べ、ページの一覧だけをスクロールする（2026-12-18 の依頼）
          'flex w-80 shrink-0 flex-col gap-6 overflow-hidden border-l border-line bg-paper px-4 py-4',
          !wideScreen && 'fixed inset-y-0 right-0 z-30 max-w-[85vw] shadow-xl',
          // 閉じたら場所を取らずに重ねる（本文の幅は押した瞬間に 1 回だけ変わる）
          wideScreen && !showPanel && 'absolute inset-y-0 right-0 z-30',
          !showPanel && 'invisible will-change-transform',
          panelMotion === 'in' && 'animate-panel-right-in',
          panelMotion === 'out' && 'animate-panel-right-out',
        )}
      >
        {/* 上の設定。ふだんはスクロールしないが、画面が低くて入りきらないときだけこの中でスクロールする */}
        <div className="-mx-2 max-h-[60%] shrink-0 space-y-1 overflow-y-auto px-2">
          {!wideScreen && (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                aria-label="ノートの設定を閉じる"
                className="px-2"
                onClick={() => {
                  setShowPanel(false);
                }}
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            </div>
          )}
          <PanelFold
            name="folder"
            title="フォルダ"
            summary={path.map((folder) => folder.name).join(' / ') || 'なし'}
          >
            <nav aria-label="ノートの場所" className="text-xs text-ink-muted">
              <ol className="flex flex-wrap items-center gap-1">
                <li className="flex items-center gap-1">
                  <Link to="/notes" className="hover:text-ink hover:underline">
                    すべてのノート
                  </Link>
                </li>
                {path.map((folder) => (
                  <li key={folder.id} className="flex items-center gap-1">
                    <span aria-hidden="true">/</span>
                    <Link
                      to={`/notes/folders/${folder.id}`}
                      className="hover:text-ink hover:underline"
                    >
                      {folder.name}
                    </Link>
                  </li>
                ))}
              </ol>
            </nav>
            {parent ? (
              // ページの場所は親のノートで決まる（フォルダは親のノートで変える）
              <p className="text-xs text-ink-muted">
                <Link
                  to={`/notes/${parent.id}`}
                  className="text-ink underline underline-offset-2 hover:decoration-2"
                >
                  {noteTitle(parent)}
                </Link>
                のページ
              </p>
            ) : (
              <FolderPicker
                folders={folders}
                value={note.folderId}
                onChange={(folderId) => {
                  save({ folderId });
                }}
              />
            )}
          </PanelFold>

          <LinkedTasks
            note={note}
            tasks={tasks}
            statuses={statuses}
            onChange={(taskIds) => {
              save({ taskIds });
            }}
          />
        </div>

        <NotePages root={root} current={note} notes={notes} />

        {/* 下に固定 */}
        <div className="shrink-0 space-y-3 border-t border-line pt-4">
          <p className="text-xs text-ink-muted">{`更新 ${formatUpdatedAt(note.updatedAt)}`}</p>
          <Button
            className="text-red-700"
            onClick={() => {
              setDeleting(true);
            }}
          >
            <Trash2 aria-hidden="true" className="size-4" />
            {parent ? 'このページを削除' : 'このノートを削除'}
          </Button>
        </div>
      </aside>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={parent ? `ページ「${noteTitle(note)}」を削除` : `ノート「${noteTitle(note)}」を削除`}
        description={
          parent
            ? 'ページと、その中の写真・PDF をゴミ箱に移します。30 日間は設定の「ゴミ箱」から元に戻せます。紐づけたタスクは残ります。'
            : 'ノートと、その中のページ・写真・PDF をゴミ箱に移します。30 日間は設定の「ゴミ箱」から元に戻せます。紐づけたタスクは残ります。'
        }
        confirmLabel="削除する"
        danger
        onConfirm={async () => {
          await repositories.notes.remove(note.id);
          showToast({
            message: `${parent ? 'ページ' : 'ノート'}「${noteTitle(note)}」をゴミ箱に移しました`,
          });
          // ページなら親のノートへ、ふつうのノートなら入っていたフォルダへ戻る
          if (parent) void navigate(`/notes/${parent.id}`);
          else void navigate(note.folderId === null ? '/notes' : `/notes/folders/${note.folderId}`);
        }}
      />
    </div>
  );
}

/** タイトル：Enter か、欄の外へ出たときに保存する。Enter なら、続けて書けるよう本文の 1 行目へ移る */
function TitleInput({
  note,
  autoFocus,
  onSave,
  onEnter,
}: {
  note: Note;
  autoFocus: boolean;
  onSave: (title: string) => void;
  onEnter: () => void;
}) {
  const [draft, setDraft] = useState(note.title);
  // ほかの場所で題名が変わったら、書き換えていない欄は新しい題名にそろえる（2026-12-25）
  const [known, setKnown] = useState(note.title);
  if (note.title !== known) {
    setKnown(note.title);
    if (draft === known) setDraft(note.title);
  }
  const ref = useRef<HTMLInputElement>(null);
  // 書き換えたまま、まだ保存していないか（ほかの場所で変えた名前を、古い文字で上書きしないように）
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  function commit() {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    const next = draft.trim();
    if (next !== note.title) onSave(next);
  }

  // 欄から出ずに画面を離れたとき（ブラウザの「戻る」など）も、書いたタイトルを保存する
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  useEffect(
    () => () => {
      commitRef.current();
    },
    [],
  );
  useBeforeLeave(commit);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 日本語の変換を決める Enter では動かさない
    if (event.nativeEvent.isComposing || event.key !== 'Enter') return;
    event.preventDefault();
    // 欄から出ると保存される。本文がまだ用意できていないときも、欄からは出る
    event.currentTarget.blur();
    onEnter();
  }

  // ふだんは枠なし、入力中だけ細い枠を出す（2026-12-23 の依頼）。
  // 欄の幅を文字の長さに合わせる：同じ文字の見えない span で幅を決め、欄をその上に重ねる
  // （欄そのものは約 20 文字分より縮まないので、幅の計算に入れない。長すぎるときは欄の中をスクロールする）
  return (
    <div className="relative min-w-0">
      <span
        aria-hidden="true"
        className="invisible block overflow-hidden border border-transparent py-1 pr-2.5 pl-2 text-lg font-semibold whitespace-pre"
      >
        {draft === '' ? '無題のノート' : draft}
      </span>
      <input
        ref={ref}
        value={draft}
        placeholder="無題のノート"
        aria-label="ノートのタイトル"
        onChange={(event) => {
          dirtyRef.current = true;
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        className="absolute inset-0 w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-lg font-semibold text-ink placeholder:text-ink-muted/60 focus:border-line focus:bg-paper-raised focus-visible:outline-hidden"
      />
    </div>
  );
}

/** 関連タスク：紐づけたタスクの一覧と、名前で探して紐づける欄 */
function LinkedTasks({
  note,
  tasks,
  statuses,
  onChange,
}: {
  note: Note;
  tasks: readonly Task[];
  statuses: readonly StatusDef[];
  onChange: (taskIds: string[]) => void;
}) {
  const { openTask } = useTaskPanel();
  const [query, setQuery] = useState('');
  const linked = note.taskIds
    .map((id) => tasks.find((task) => task.id === id))
    .filter((task): task is Task => task !== undefined);
  const keyword = query.trim().toLowerCase();
  const candidates =
    keyword === ''
      ? []
      : tasks
          .filter((task) => !note.taskIds.includes(task.id))
          .filter((task) => task.title.toLowerCase().includes(keyword))
          .slice(0, 8);

  return (
    <PanelFold name="tasks" title="関連タスク" summary={`${String(linked.length)} 件`}>
      {linked.length > 0 && (
        <ul aria-label="関連タスク" className="divide-y divide-line/60 border-y border-line/60">
          {linked.map((task) => {
            const done = isTaskDone(task, statuses);
            return (
              <li key={task.id} className="flex items-center gap-2 py-1.5">
                <button
                  type="button"
                  data-task-opener={task.id}
                  onClick={() => {
                    openTask(task.id);
                  }}
                  className={cx(
                    'min-w-0 flex-1 truncate rounded text-left text-sm hover:underline hover:underline-offset-4',
                    done ? 'text-ink-muted line-through' : 'text-ink',
                  )}
                >
                  {taskName(task)}
                </button>
                <Button
                  variant="ghost"
                  aria-label={`「${taskName(task)}」の紐づけを外す`}
                  className="shrink-0 px-2"
                  onClick={() => {
                    onChange(note.taskIds.filter((id) => id !== task.id));
                  }}
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="relative">
        <input
          type="search"
          value={query}
          aria-label="紐づけるタスクを探す"
          placeholder="タスクの名前で探して紐づける"
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          className="min-h-8 w-full rounded-md border border-line bg-paper-raised px-2 text-sm text-ink placeholder:text-ink-muted focus-visible:outline-hidden"
        />
        {keyword !== '' && (
          <ul
            aria-label="紐づけられるタスク"
            className="mt-1 divide-y divide-line/60 rounded-md border border-line bg-paper-raised"
          >
            {candidates.length === 0 ? (
              <li className="px-2 py-2 text-xs text-ink-muted">見つかりませんでした</li>
            ) : (
              candidates.map((task) => (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange([...note.taskIds, task.id]);
                      setQuery('');
                    }}
                    className="block w-full truncate px-2 py-1.5 text-left text-sm text-ink hover:bg-paper-sunken"
                  >
                    {`「${taskName(task)}」を紐づける`}
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
    </PanelFold>
  );
}
