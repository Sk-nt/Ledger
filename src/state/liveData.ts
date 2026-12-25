import { useCallback, useSyncExternalStore } from 'react';
import type { ErrorListener, Listener, Unsubscribe } from '../data/repositories';
import type { SnapshotInfo } from '../domain/snapshots';
import type {
  CalendarEvent,
  CalendarList,
  CalendarSettings,
  Note,
  NoteFolder,
  NoteTemplate,
  Project,
  StatusDef,
  Tag,
  Task,
} from '../domain/types';
import { useRepositories } from './repositoriesContext';

export type LiveState<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: unknown };

type Subscribe<T> = (listener: Listener<T>, onError: ErrorListener) => Unsubscribe;

/**
 * 1 つのデータ（例：タスクの一覧）を、画面のあちこちで共有する購読。
 * サイドバー・一覧・カレンダーが同時に使っても、データベースを読むのは 1 回で済む。
 * 最後の利用者がいなくなったら購読をやめる（最後に読んだ値は、次に使うときまで残す）。
 */
interface SharedSource<T> {
  state: LiveState<T>;
  listeners: Set<() => void>;
  start: Subscribe<T>;
  stop: Unsubscribe | null;
}

const LOADING: LiveState<never> = { status: 'loading' };
const sources = new WeakMap<object, Map<string, SharedSource<unknown>>>();

/** owner（リポジトリ）と key ごとに 1 つだけ作る。start は最初に作ったときのものを使い続ける */
function sourceFor<T>(owner: object, key: string, start: Subscribe<T>): SharedSource<T> {
  let byKey = sources.get(owner);
  if (byKey === undefined) {
    byKey = new Map();
    sources.set(owner, byKey);
  }
  let source = byKey.get(key) as SharedSource<T> | undefined;
  if (source === undefined) {
    source = { state: LOADING, listeners: new Set(), start, stop: null };
    byKey.set(key, source);
  }
  return source;
}

/** 利用者を 1 人増やす。最初の 1 人のときだけデータベースの購読を始め、最後の 1 人が抜けたらやめる */
function listen<T>(source: SharedSource<T>, onChange: () => void): Unsubscribe {
  source.listeners.add(onChange);
  if (source.stop === null) {
    const notify = (state: LiveState<T>) => {
      source.state = state;
      for (const listener of source.listeners) listener();
    };
    source.stop = source.start(
      (data) => {
        notify({ status: 'ready', data });
      },
      (error) => {
        notify({ status: 'error', error });
      },
    );
  }
  return () => {
    source.listeners.delete(onChange);
    if (source.listeners.size === 0 && source.stop !== null) {
      source.stop();
      source.stop = null;
    }
  };
}

function useSharedLiveData<T>(owner: object, key: string, start: Subscribe<T>): LiveState<T> {
  const source = sourceFor(owner, key, start);
  const subscribe = useCallback((onChange: () => void) => listen(source, onChange), [source]);
  return useSyncExternalStore(subscribe, () => source.state);
}

/** Inbox で書いて、いつやるかをまだ決めていないもの（書いた順） */
export function useUndecidedTasks(): LiveState<Task[]> {
  const { tasks } = useRepositories();
  return useSharedLiveData(tasks, 'undecided', (l, e) => tasks.subscribeUndecided(l, e));
}

/** ゴミ箱に入っていないタスク（並び順）。Inbox で、まだ決めていないものは含まない */
export function useTasks(): LiveState<Task[]> {
  const { tasks } = useRepositories();
  return useSharedLiveData(tasks, 'active', (l, e) => tasks.subscribe(l, e));
}

export function useStatuses(): LiveState<StatusDef[]> {
  const { statuses } = useRepositories();
  return useSharedLiveData(statuses, 'all', (l, e) => statuses.subscribe(l, e));
}

export function useTags(): LiveState<Tag[]> {
  const { tags } = useRepositories();
  return useSharedLiveData(tags, 'all', (l, e) => tags.subscribe(l, e));
}

export function useProjects(): LiveState<Project[]> {
  const { projects } = useRepositories();
  return useSharedLiveData(projects, 'all', (l, e) => projects.subscribe(l, e));
}

/** ゴミ箱のタスク（削除が新しい順） */
export function useDeletedTasks(): LiveState<Task[]> {
  const { tasks } = useRepositories();
  return useSharedLiveData(tasks, 'deleted', (l, e) => tasks.subscribeDeleted(l, e));
}

/** ノート（更新が新しい順） */
export function useNotes(): LiveState<Note[]> {
  const { notes } = useRepositories();
  return useSharedLiveData(notes, 'all', (l, e) => notes.subscribe(l, e));
}

/** ゴミ箱のノート（ページも。入れた日時が新しい順。2026-12-18） */
export function useDeletedNotes(): LiveState<Note[]> {
  const { notes } = useRepositories();
  return useSharedLiveData(notes, 'deleted', (l, e) => notes.subscribeDeleted(l, e));
}

/** カレンダーのリスト（先頭はメイン） */
export function useCalendarLists(): LiveState<CalendarList[]> {
  const { calendarLists } = useRepositories();
  return useSharedLiveData(calendarLists, 'all', (l, e) => calendarLists.subscribe(l, e));
}

/** 営業日・休みの設定 */
export function useCalendarSettings(): LiveState<CalendarSettings> {
  const { calendarSettings } = useRepositories();
  return useSharedLiveData(calendarSettings, 'one', (l, e) => calendarSettings.subscribe(l, e));
}

/** カレンダーの予定（開始の早い順） */
export function useEvents(): LiveState<CalendarEvent[]> {
  const { events } = useRepositories();
  return useSharedLiveData(events, 'all', (l, e) => events.subscribe(l, e));
}

/** ゴミ箱の予定（入れた日時が新しい順。2026-12-25） */
export function useDeletedEvents(): LiveState<CalendarEvent[]> {
  const { events } = useRepositories();
  return useSharedLiveData(events, 'deleted', (l, e) => events.subscribeDeleted(l, e));
}

/** ノートのフォルダ（並び順） */
export function useNoteFolders(): LiveState<NoteFolder[]> {
  const { noteFolders } = useRepositories();
  return useSharedLiveData(noteFolders, 'all', (l, e) => noteFolders.subscribe(l, e));
}

/** 自動の控え（新しい順。2026-12-25） */
export function useSnapshots(): LiveState<SnapshotInfo[]> {
  const { snapshots } = useRepositories();
  return useSharedLiveData(snapshots, 'all', (l, e) => snapshots.subscribe(l, e));
}

/** ノートのテンプレート（名前順） */
export function useNoteTemplates(): LiveState<NoteTemplate[]> {
  const { noteTemplates } = useRepositories();
  return useSharedLiveData(noteTemplates, 'all', (l, e) => noteTemplates.subscribe(l, e));
}
