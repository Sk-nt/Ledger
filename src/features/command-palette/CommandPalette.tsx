import * as Dialog from '@radix-ui/react-dialog';
import {
  CheckCircleIcon as CheckCircle,
  WarningOctagonIcon as AlertCircle,
  CalendarPlusIcon as CalendarPlus,
  CheckSquareIcon as CheckSquare,
  FolderOpenIcon as FolderOpen,
  KeyboardIcon as Keyboard,
  ListDashesIcon as ListTodo,
  PencilSimpleIcon as Pencil,
  PlusIcon as Plus,
  MagnifyingGlassIcon as Search,
  CalendarBlankIcon as CalendarBlank,
  NoteIcon as Notebook,
  GearSixIcon as Settings,
  TrashIcon as Trash,
} from '../../components/icons';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import { activeProjects } from '../../domain/projects';
import {
  highlightParts,
  matchesTerms,
  searchTasks,
  searchTerms,
  snippetOf,
} from '../../domain/search';
import {
  inPeriod,
  SEARCH_PERIODS,
  takePeriod,
  withoutPeriod,
  type SearchPeriod,
} from '../../domain/searchPeriod';
import { isTaskDone } from '../../domain/task';
import { daysUntilPurge } from '../../domain/trash';
import type { CalendarEvent, ID, Note, Task, Timestamp } from '../../domain/types';
import { cx } from '../../lib/cx';
import { shortDayLabel } from '../../lib/dateLabel';
import { useNow, useToday } from '../../state/clock';
import {
  useDeletedEvents,
  useDeletedNotes,
  useDeletedTasks,
  useEvents,
  useNoteFolders,
  useNotes,
  useProjects,
  useStatuses,
  useTasks,
  useUndecidedTasks,
} from '../../state/liveData';
import { eventTimeLabel, eventTitle } from '../../domain/events';
import { openEvent } from '../../state/eventDialog';
import { folderLabel, noteBodyText, noteTitle, rootNoteOf } from '../../domain/notes';
import { useRepositories } from '../../state/repositoriesContext';
import { createNoteAndOpen } from '../notes/noteActions';
import { setPaletteOpen, usePaletteOpen } from '../../state/paletteStore';
import { openShortcuts } from '../../state/shortcutsStore';
import { openQuickAdd } from '../../state/quickAddStore';
import { useTaskPanel } from '../../state/taskPanel';
import { showToast } from '../../state/toastStore';
import { newestByUpdatedAt } from './recent';
import { projectLabel } from '../projects/projectIcons';
import { reportActionError } from '../tasks/taskActions';

type Section = '最近' | '操作' | '移動' | 'タスク' | 'ノート' | '予定' | 'ゴミ箱' | 'Inbox';

interface PaletteItem {
  id: string;
  section: Section;
  label: string;
  /** 右側に小さく出す補足（メモの抜粋など） */
  detail?: string | null;
  /** 右端に小さく出す、置き場所と直した日（「経理・昨日」） */
  place?: string;
  /** 検索に使う別の言い方 */
  keywords?: string;
  icon: ReactNode;
  done?: boolean;
  run: () => void;
}

const SECTION_ORDER: Section[] = [
  '最近',
  'タスク',
  'ノート',
  '予定',
  '操作',
  '移動',
  'ゴミ箱',
  'Inbox',
];
const RECENT_COUNT = 6;
const HIT_COUNT = 20;
const TRASH_COUNT = 10;

function displayTitle(task: Task): string {
  return task.title === '' ? '無題' : task.title;
}

/** 当たった所に色を付けた文 */
function Highlighted({ text, terms }: { text: string; terms: readonly string[] }) {
  return highlightParts(text, terms).map((part, index) =>
    part.hit ? (
      <mark key={index} className="rounded-xs bg-yellow-100 text-ink">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

function PaletteBody({ onRun }: { onRun: (run: () => void) => void }) {
  const navigate = useNavigate();
  const { openTask } = useTaskPanel();
  const tasks = useTasks();
  const undecided = useUndecidedTasks();
  const statuses = useStatuses();
  const projects = useProjects();
  const notes = useNotes();
  const events = useEvents();
  const folders = useNoteFolders();
  const deletedTasks = useDeletedTasks();
  const deletedNotes = useDeletedNotes();
  const deletedEvents = useDeletedEvents();
  const repositories = useRepositories();
  const today = useToday();
  const now = useNow();
  const listId = useId();
  // 上部の検索窓から開いたときは、打った文字を入れておく
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  // ボタンで選んだ期間。「先週」のように打った期間があれば、そちらを使う
  const [chosenPeriod, setChosenPeriod] = useState<SearchPeriod | null>(null);
  const typed = useMemo(() => takePeriod(searchTerms(query)), [query]);
  const { terms } = typed;
  const period = typed.period ?? chosenPeriod;
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo<PaletteItem[]>(() => {
    const go = (path: string) => () => {
      void navigate(path);
    };
    const items: PaletteItem[] = [
      {
        id: 'new-task',
        section: '操作',
        label: '新しいタスク',
        keywords: 'add create 追加 ついか',
        icon: <Plus />,
        run: () => {
          openQuickAdd();
        },
      },
      {
        id: 'new-task-today',
        section: '操作',
        label: '今日が期日のタスクを追加',
        keywords: 'add today ついか きょう',
        icon: <CalendarPlus />,
        run: () => {
          openQuickAdd({ dueDate: today });
        },
      },
      {
        id: 'capture',
        section: '操作',
        label: 'Drop を開く',
        keywords: 'capture dump inbox どろっぷ ドロップ いんぼっくす かきだし 書き出し',
        icon: <Pencil />,
        run: go('/inbox'),
      },
      {
        id: 'new-note',
        section: '操作',
        label: '新しいノート',
        keywords: 'note memo ノート のーと メモ めも 追加',
        icon: <Notebook />,
        run: () => {
          createNoteAndOpen(repositories, navigate);
        },
      },
      {
        id: 'shortcuts',
        section: '操作',
        label: 'キーボードショートカットの一覧',
        keywords: 'keyboard shortcuts help きー しょーとかっと ヘルプ',
        icon: <Keyboard />,
        run: () => {
          openShortcuts();
        },
      },
      {
        id: 'go-all',
        section: '移動',
        label: 'すべてのタスク',
        keywords: 'all',
        icon: <ListTodo />,
        run: go('/'),
      },
      {
        id: 'go-done',
        section: '移動',
        label: '完了',
        keywords: 'done completed かんりょう',
        icon: <CheckCircle />,
        run: go('/done'),
      },
      {
        id: 'go-overdue',
        section: '移動',
        label: '期限切れ',
        keywords: 'overdue きげんぎれ',
        icon: <AlertCircle />,
        run: go('/overdue'),
      },
    ];
    if (projects.status === 'ready') {
      for (const project of activeProjects(projects.data)) {
        items.push({
          id: `project-${project.id}`,
          section: '移動',
          label: projectLabel(project),
          detail: 'プロジェクト',
          keywords: 'project ぷろじぇくと',
          icon: <FolderOpen />,
          run: go(`/projects/${project.id}`),
        });
      }
    }
    items.push({
      id: 'go-notes',
      section: '移動',
      label: 'すべてのノート',
      keywords: 'notes ノート のーと メモ',
      icon: <Notebook />,
      run: go('/notes'),
    });
    items.push({
      id: 'go-settings',
      section: '移動',
      label: '設定',
      keywords: 'settings せってい ステータス タグ バックアップ ゴミ箱',
      icon: <Settings />,
      run: go('/settings'),
    });
    return items;
  }, [navigate, today, projects, repositories]);

  // ノートの検索に使う本文の文字。文字を打つたびに作り直さないよう、ノートが変わったときだけ作る
  const noteTexts = useMemo(() => {
    const map = new Map<ID, string>();
    for (const list of [notes, deletedNotes]) {
      if (list.status !== 'ready') continue;
      for (const note of list.data) map.set(note.id, noteBodyText(note.body));
    }
    return map;
  }, [notes, deletedNotes]);

  const items = useMemo<PaletteItem[]>(() => {
    const projectNames = new Map(
      projects.status === 'ready'
        ? projects.data.map((project) => [project.id, projectLabel(project)])
        : [],
    );
    const allNotes = notes.status === 'ready' ? notes.data : [];
    const allFolders = folders.status === 'ready' ? folders.data : [];
    const placeOf = (place: string | undefined, updatedAt: Timestamp) =>
      [place, shortDayLabel(updatedAt, today)].filter((part) => part).join('・');
    /** ノートのフォルダ。サブページは親のノートの名前 */
    const notePlace = (note: Note): string | undefined => {
      const root = rootNoteOf(note, allNotes);
      if (root !== undefined && root.id !== note.id) return noteTitle(root);
      return note.folderId === null ? undefined : folderLabel(note.folderId, allFolders);
    };
    const doneOf = (task: Task) =>
      statuses.status === 'ready' ? isTaskDone(task, statuses.data) : false;
    const taskItem = (section: Section, task: Task, detail: string | null): PaletteItem => ({
      id: `task-${task.id}`,
      section,
      label: displayTitle(task),
      detail,
      place: placeOf(
        task.projectId === null ? undefined : projectNames.get(task.projectId),
        task.updatedAt,
      ),
      // 見つかったものの印は、左のアイコンの列とそろえる（2026-12-24 の依頼）
      icon: <CheckSquare />,
      done: doneOf(task),
      run: () => {
        openTask(task.id);
      },
    });
    // Inbox のものは、ふつうのタスクの窓では整理できないので、Drop の画面で編集の窓を出す（2026-12-25）
    const inboxItem = (task: Task, detail: string | null): PaletteItem => ({
      id: `inbox-${task.id}`,
      section: 'タスク',
      label: displayTitle(task),
      detail,
      place: placeOf('Inbox', task.updatedAt),
      icon: <CheckSquare />,
      run: () => {
        void navigate('/inbox', { state: { editId: task.id } });
      },
    });
    const noteItem = (section: Section, note: Note, detail: string | null): PaletteItem => ({
      id: `note-${note.id}`,
      section,
      label: noteTitle(note),
      detail,
      place: placeOf(notePlace(note), note.updatedAt),
      icon: <Notebook />,
      run: () => {
        void navigate(`/notes/${note.id}`);
      },
    });
    const eventItem = (section: Section, event: CalendarEvent): PaletteItem => ({
      id: `event-${event.id}`,
      section,
      label: eventTitle(event),
      detail: `${event.startDate.replaceAll('-', '/')} ${eventTimeLabel(event)}`,
      icon: <CalendarBlank />,
      run: () => {
        void navigate('/calendar');
        openEvent(event.id);
      },
    });
    const all = tasks.status === 'ready' ? tasks.data : [];
    const allEvents = events.status === 'ready' ? events.data : [];

    if (terms.length === 0 && period === null) {
      // 最近：タスク・ノート・予定を、変えた順にまとめて（それぞれ新しいものだけを取り出してから並べる）
      const recent = [
        ...newestByUpdatedAt(all, RECENT_COUNT).map((task) => ({
          at: task.updatedAt,
          item: taskItem('最近', task, null),
        })),
        ...newestByUpdatedAt(allNotes, RECENT_COUNT).map((note) => ({
          at: note.updatedAt,
          item: noteItem('最近', note, null),
        })),
        ...newestByUpdatedAt(allEvents, RECENT_COUNT).map((event) => ({
          at: event.updatedAt,
          item: eventItem('最近', event),
        })),
      ]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, RECENT_COUNT)
        .map(({ item }) => item);
      return [...recent, ...commands];
    }
    const within = (item: { updatedAt: Timestamp }) => inPeriod(item.updatedAt, period, today);
    const matched =
      terms.length === 0
        ? []
        : commands.filter((item) => matchesTerms(`${item.label} ${item.keywords ?? ''}`, terms));
    // Inbox に書いたままのものも、ここから見つけられるようにする（2026-12-25）
    const inbox = undecided.status === 'ready' ? undecided.data : [];
    const found = searchTasks([...all, ...inbox].filter(within), terms, HIT_COUNT).map(
      ({ task, snippet }) =>
        task.undecidedAt == null ? taskItem('タスク', task, snippet) : inboxItem(task, snippet),
    );
    // ノートはタイトルと本文から探す
    const noteMatches = (note: Note) =>
      within(note) && matchesTerms(`${note.title} ${noteTexts.get(note.id) ?? ''}`, terms);
    const noteHits = allNotes
      .filter(noteMatches)
      .slice(0, HIT_COUNT)
      .map((note) => noteItem('ノート', note, snippetOf(noteTexts.get(note.id) ?? '', terms)));
    // 予定はタイトル・場所・メモから探す
    const eventMatches = (event: CalendarEvent) =>
      within(event) && matchesTerms(`${event.title} ${event.location} ${event.memo}`, terms);
    const eventHits = allEvents
      .filter(eventMatches)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .slice(0, HIT_COUNT)
      .map((event) => eventItem('予定', event));

    // ゴミ箱の中。選ぶと設定のゴミ箱を開く（そこで元に戻せる）
    const trashItem = (
      kind: string,
      item: { id: ID; deletedAt?: Timestamp | null },
      label: string,
    ): PaletteItem => ({
      id: `trash-${item.id}`,
      section: 'ゴミ箱',
      label,
      place: `${kind}・あと ${String(daysUntilPurge(item.deletedAt ?? now.toISOString(), now))} 日で削除`,
      icon: <Trash />,
      run: () => {
        void navigate('/settings/trash');
      },
    });
    // 親と一緒に消したサブタスクも、名前で見つかるようにする
    const trashedTasks = deletedTasks.status === 'ready' ? deletedTasks.data : [];
    const trash = [
      ...searchTasks(trashedTasks.filter(within), terms).map(({ task }) =>
        trashItem('タスク', task, displayTitle(task)),
      ),
      ...(deletedNotes.status === 'ready' ? deletedNotes.data : [])
        .filter(noteMatches)
        .map((note) => trashItem('ノート', note, noteTitle(note))),
      ...(deletedEvents.status === 'ready' ? deletedEvents.data : [])
        .filter(eventMatches)
        .map((event) => trashItem('予定', event, eventTitle(event))),
    ].slice(0, TRASH_COUNT);

    const hits = [...found, ...noteHits, ...eventHits, ...matched, ...trash];
    const text = withoutPeriod(query).trim();
    if (hits.length > 0 || text === '') return hits;
    // 見つからなければ、打った文字をそのまま Inbox に書いておける
    return [
      {
        id: 'write-to-inbox',
        section: 'Inbox',
        label: `「${text}」を Inbox に書いておく`,
        icon: <Plus />,
        run: () => {
          repositories.tasks
            .create({ title: text, undecidedAt: new Date().toISOString() })
            .then(() => {
              showToast({ message: `「${text}」を Inbox に書きました` });
            })
            .catch((error: unknown) => {
              reportActionError(error, '保存できませんでした。もう一度お試しください');
            });
        },
      },
    ];
  }, [
    commands,
    query,
    terms,
    period,
    today,
    now,
    tasks,
    undecided,
    statuses,
    projects,
    notes,
    folders,
    noteTexts,
    events,
    deletedTasks,
    deletedNotes,
    deletedEvents,
    repositories,
    openTask,
    navigate,
  ]);

  const activeIndex = Math.min(active, Math.max(items.length - 1, 0));
  const activeItem = items[activeIndex];
  const optionId = (index: number) => `${listId}-option-${String(index)}`;

  // 選んでいる項目が見えるようにスクロールする
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, items]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (items.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((activeIndex + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((activeIndex - 1 + items.length) % items.length);
    } else if (event.key === 'Enter' && activeItem) {
      event.preventDefault();
      onRun(activeItem.run);
    }
  }

  const sections = SECTION_ORDER.map((section) => ({
    section,
    entries: items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.section === section),
  })).filter(({ entries }) => entries.length > 0);

  return (
    <>
      <div className="flex items-center gap-2 px-4">
        <Search aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
        <input
          role="combobox"
          aria-label="タスク・ノート・予定を検索、または移動・操作を選ぶ"
          aria-expanded={sections.length > 0}
          aria-controls={sections.length > 0 ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={activeItem ? optionId(activeIndex) : undefined}
          value={query}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder="検索"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
          onFocus={(event) => {
            // 検索窓から引き継いだ文字の後ろにカーソルを置き、続けて打てるようにする
            const end = event.currentTarget.value.length;
            event.currentTarget.setSelectionRange(end, end);
          }}
          className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-muted focus:outline-none"
        />
      </div>
      <div
        role="group"
        aria-label="直した日で絞る"
        className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 pb-2.5 text-xs"
      >
        <span aria-hidden="true" className="mr-1 text-ink-muted">
          直した日
        </span>
        {SEARCH_PERIODS.map((word) => (
          <button
            key={word}
            type="button"
            aria-pressed={period === word}
            onMouseDown={(event) => {
              // 入力欄のフォーカスを外さない
              event.preventDefault();
            }}
            onClick={() => {
              setChosenPeriod(period === word ? null : word);
              if (typed.period !== null) setQuery(withoutPeriod(query));
              setActive(0);
            }}
            className={cx(
              'min-h-7 rounded-full px-3 ring-1 transition-colors ring-inset',
              period === word
                ? 'bg-ink text-paper ring-ink'
                : 'text-ink ring-line hover:bg-paper-sunken',
            )}
          >
            {word}
          </button>
        ))}
      </div>
      {(sections.length === 0 || items[0]?.section === 'Inbox') && (
        <p role="status" className="px-3 pt-6 pb-4 text-center text-sm text-ink-muted">
          見つかりませんでした
        </p>
      )}
      {sections.length > 0 && (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="候補"
          className="max-h-[min(24rem,60vh)] overflow-y-auto p-2"
        >
          {sections.map(({ section, entries }) => (
            <div key={section} role="group" aria-labelledby={`${listId}-${section}`}>
              <div
                id={`${listId}-${section}`}
                role="presentation"
                className="px-3 pt-2 pb-1 text-xs font-medium tracking-wider text-ink-muted"
              >
                {section}
              </div>
              {entries.map(({ item, index }) => (
                <div
                  key={item.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseMove={() => {
                    if (index !== activeIndex) setActive(index);
                  }}
                  onMouseDown={(event) => {
                    // 入力欄のフォーカスを外さない
                    event.preventDefault();
                  }}
                  onClick={() => {
                    onRun(item.run);
                  }}
                  className={cx(
                    'flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 py-1.5 text-sm text-ink',
                    index === activeIndex && 'bg-ai-soft',
                  )}
                >
                  <span aria-hidden="true" className="text-ink-muted [&_svg]:size-4">
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cx('block truncate', item.done && 'text-ink-muted line-through')}
                    >
                      {item.section === 'Inbox' ? (
                        item.label
                      ) : (
                        <Highlighted text={item.label} terms={terms} />
                      )}
                    </span>
                    {item.detail && item.section !== '移動' && (
                      <span className="block truncate text-xs text-ink-muted">
                        <Highlighted text={item.detail} terms={terms} />
                      </span>
                    )}
                  </span>
                  {item.detail && item.section === '移動' && (
                    <span className="shrink-0 text-xs text-ink-muted">{item.detail}</span>
                  )}
                  {item.place !== undefined && (
                    <span className="max-w-[45%] shrink-0 truncate text-xs text-ink-muted">
                      {item.place}
                    </span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <p className="border-t border-line px-4 py-2 text-xs text-ink-muted">
        ↑↓ で選ぶ・Enter で決定・Esc で閉じる
      </p>
    </>
  );
}

/** 左の検索アイコンと Ctrl / Cmd + K で開く、画面中央の検索の小窓（タスク・ノート・予定と、移動・操作） */
export function CommandPalette() {
  const open = usePaletteOpen();
  // 項目を選んで閉じたときは、元の場所へフォーカスを戻さない（開いた先へ移すため）
  const ranRef = useRef(false);

  function run(action: () => void) {
    ranRef.current = true;
    setPaletteOpen(false);
    // ダイアログが閉じ終わってから実行する（ほかのダイアログやパネルを開く操作があるため）
    window.setTimeout(action, 0);
  }

  return (
    <Dialog.Root open={open} onOpenChange={setPaletteOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-scrim-in fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            if (ranRef.current) {
              event.preventDefault();
              ranRef.current = false;
            }
          }}
          // 少し上がりながらフェードで出す（2026-12-24 の依頼）。閉じるときは待たせず、すぐに消す
          className="animate-dialog-in fixed top-[18vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl bg-paper shadow-2xl ring-1 ring-line focus:outline-none"
        >
          <Dialog.Title className="sr-only">コマンドパレット</Dialog.Title>
          {open && <PaletteBody onRun={run} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
