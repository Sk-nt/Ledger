import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import * as ContextMenu from '@radix-ui/react-context-menu';
import * as Popover from '@radix-ui/react-popover';
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowSquareOutIcon as Open,
  CaretRightIcon as ChevronRight,
  FolderSimpleIcon as Folder,
  PencilSimpleIcon as PencilSimple,
  PinIcon as Pin,
  PinOffIcon as PinOff,
  PlusIcon as Plus,
  TrashIcon as Trash2,
  XIcon as X,
} from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { folderLabel, noteTitle } from '../../domain/notes';
import type { ID, Note, NoteFolder } from '../../domain/types';
import { cx } from '../../lib/cx';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { showToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';
import {
  FolderActionDialogs,
  FolderMenuItems,
  MENU_CONTENT_CLASS,
  MENU_ITEM_CLASS,
  type FolderAction,
} from './folderActions';
import { FolderNameDialog } from './FolderNameDialog';
import { FolderPicker } from './FolderPicker';
import { excerpt, formatUpdatedAt } from './format';
import { moveNotesWithUndo, removeNotesWithUndo } from './noteBulkActions';
import { createNoteAndOpen, toggleNotePinned } from './noteActions';
import { preventDoubleClickSelection } from '../../lib/preventDoubleClickSelection';

const FOLDER_PREFIX = 'folder:';
/** 四角で囲む選択を、ただのクリックと区別するための動きの量（px） */
const BAND_THRESHOLD = 4;
/** 四角で囲む選択を始めない所（カード・ボタン・入力欄・選んだノートの操作の帯） */
const NO_BAND_SELECTOR =
  'a, button, input, select, textarea, label, [contenteditable="true"], [role="option"], [data-selection-bar]';
/** ショートカットを受けない所（文字を入力する欄） */
const TYPING_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
/** メニュー・小窓・確認が開いているか（開いているときは一覧のショートカットを使わない） */
const OVERLAY_SELECTOR =
  '[data-radix-popper-content-wrapper], [role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * コピー・切り取りしたノート（画面を移っても残るよう、この画面の外に持つ）。
 * 切り取りは、貼り付けた先のフォルダへ移す。コピーは、貼り付けた先に複製を作る
 */
let noteClipboard: { mode: 'copy' | 'cut'; ids: ID[] } | null = null;

function copyTitle(title: string): string {
  return title.trim() === '' ? '' : `${title}（コピー）`;
}

interface Band {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * ノートの一覧：上にフォルダのカード、下にノートの縦長のカード。
 * ノートのカードをフォルダのカードへドラッグすると、そのフォルダへ移す。
 * ドラッグできない人は、ノートを開いて「フォルダ」の欄からも移せる
 */
export function NoteBoard({
  title,
  notes,
  allNotes,
  folders,
  currentFolder,
  shownFolders,
  emptyMessage,
  empty,
}: {
  title: string;
  notes: readonly Note[];
  /** フォルダの件数を数えるための、すべてのノート */
  allNotes: readonly Note[];
  folders: readonly NoteFolder[];
  /** いま開いているフォルダ（すべてのノートでは null）。右クリックで作るノートやフォルダの入れ先 */
  currentFolder: NoteFolder | null;
  /** カードとして出すフォルダ（すべてのノートでは最上位、フォルダの中ではその子） */
  shownFolders: readonly NoteFolder[];
  /** フォルダはあるがノートがないときの文（null なら、ノートの欄ごと出さない） */
  emptyMessage: string | null;
  /** フォルダもノートもないときに出すもの */
  empty: ReactNode;
}) {
  const repositories = useRepositories();
  const navigate = useNavigate();
  // 指で操作する画面では、長押しがドラッグと重なるので右クリックのメニューは出さない
  const coarse = useMediaQuery('(pointer: coarse)');
  const [folderAction, setFolderAction] = useState<FolderAction | null>(null);
  const [deletingNote, setDeletingNote] = useState<Note | null>(null);
  const [renamingNote, setRenamingNote] = useState<Note | null>(null);
  // メニューから別の画面へ移るときは、閉じたメニューがカードへフォーカスを戻さないようにする
  // （戻すと、開いたノートのタイトル欄からフォーカスが奪われる）
  const leavingRef = useRef(false);
  const keepFocusWhenLeaving = (event: Event) => {
    if (!leavingRef.current) return;
    leavingRef.current = false;
    event.preventDefault();
  };
  const newNote = (folderId: ID | null) => {
    leavingRef.current = true;
    createNoteAndOpen(repositories, navigate, { folderId });
  };
  const open = (to: string) => {
    leavingRef.current = true;
    void navigate(to);
  };
  // ドラッグ中と置いた直後のクリック（カードの上でボタンを離すと起きる）でノートを開かないようにする。
  // dnd-kit はこのクリックを document で止めるので React の onClick には届かないが、カードはリンクなので
  // ブラウザがそのまま移動してしまう。document より先に通る window の捕捉で既定の動きを止める
  const ignoreClickUntilRef = useRef(0);
  // 掴んでいるノート（ゴースト表示とポインターについてくるカードに使う）
  const [activeId, setActiveId] = useState<ID | null>(null);
  const handleDragStart = ({ active }: DragStartEvent) => {
    ignoreClickUntilRef.current = Number.POSITIVE_INFINITY;
    setActiveId(String(active.id));
  };
  const ignoreNextClick = () => {
    ignoreClickUntilRef.current = Date.now() + 400;
    setActiveId(null);
  };
  useEffect(() => {
    const blockClick = (event: globalThis.MouseEvent) => {
      // 止めるのはカード（リンク）のクリックだけ。置いた直後に開いた小窓のボタンなどは止めない
      const onCard =
        event.target instanceof Element &&
        event.target.closest('[data-note-id], [data-folder-id]') !== null;
      if (onCard && Date.now() < ignoreClickUntilRef.current) event.preventDefault();
    };
    window.addEventListener('click', blockClick, true);
    return () => {
      window.removeEventListener('click', blockClick, true);
    };
  }, []);
  const folderHeadingId = useId();
  const noteHeadingId = useId();

  // 複数選択。開いているフォルダごとに持ち、別のフォルダへ移ったら空にする
  const scope = currentFolder?.id ?? '';
  const [selection, setSelection] = useState<{ scope: string; ids: ReadonlySet<ID> }>({
    scope,
    ids: new Set(),
  });
  const noteIds = useMemo(() => notes.map((note) => note.id), [notes]);
  const selected = useMemo(() => {
    if (selection.scope !== scope) return new Set<ID>();
    const present = new Set(noteIds);
    return new Set([...selection.ids].filter((id) => present.has(id)));
  }, [selection, scope, noteIds]);
  const selectedNotes = notes.filter((note) => selected.has(note.id));
  const selectIds = (ids: Iterable<ID>) => {
    setSelection({ scope, ids: new Set(ids) });
    setFolderSelection(null);
  };
  // 選んだフォルダ（クリックで 1 つ選び、ダブルクリックで開く。F2 で名前を変える）。ノートの選択とは同時に持たない
  const [folderSelection, setFolderSelection] = useState<{ scope: string; id: ID } | null>(null);
  const selectedFolder =
    folderSelection?.scope === scope
      ? shownFolders.find((folder) => folder.id === folderSelection.id)
      : undefined;
  function handleFolderClick(event: MouseEvent<HTMLAnchorElement>, folder: NoteFolder) {
    const native = event.nativeEvent as globalThis.MouseEvent & { pointerType?: string };
    const byMouse = event.detail > 0 && (native.pointerType ?? 'mouse') === 'mouse';
    if (!byMouse) return;
    event.preventDefault();
    setSelection({ scope, ids: new Set() });
    setFolderSelection({ scope, id: folder.id });
  }
  // Shift＋クリックで範囲を選ぶときの起点（最後に Ctrl＋クリック・チェックしたノート）
  const anchorRef = useRef<ID | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deletingSelection, setDeletingSelection] = useState(false);

  function toggleSelected(id: ID) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    anchorRef.current = id;
    selectIds(next);
  }

  /**
   * マウスのクリックはノートを選ぶだけ（開くのはダブルクリック）。Ctrl（Mac は ⌘）＋クリックで 1 枚ずつ足し外し、
   * Shift＋クリックで起点からの範囲を選ぶ。キーボードの Enter と指のタップは、これまでどおりノートを開く
   */
  function handleCardClick(event: MouseEvent<HTMLAnchorElement>, note: Note) {
    const native = event.nativeEvent as globalThis.MouseEvent & { pointerType?: string };
    const byMouse = event.detail > 0 && (native.pointerType ?? 'mouse') === 'mouse';
    if (!byMouse) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      toggleSelected(note.id);
    } else if (event.shiftKey) {
      event.preventDefault();
      const from = anchorRef.current === null ? -1 : noteIds.indexOf(anchorRef.current);
      const to = noteIds.indexOf(note.id);
      if (from < 0) {
        anchorRef.current = note.id;
        selectIds([...selected, note.id]);
        return;
      }
      const range = noteIds.slice(Math.min(from, to), Math.max(from, to) + 1);
      selectIds([...selected, ...range]);
    } else {
      event.preventDefault();
      anchorRef.current = note.id;
      selectIds([note.id]);
    }
  }

  // カードへ渡すクリックの処理は、描き直しても同じ関数にする（変わらないカードを描き直さないため）。
  // 中では最新の選択の状態を使う
  const cardClickRef = useRef(handleCardClick);
  const openRef = useRef(open);
  useEffect(() => {
    cardClickRef.current = handleCardClick;
    openRef.current = open;
  });
  const onCardClick = useCallback((event: MouseEvent<HTMLAnchorElement>, note: Note) => {
    cardClickRef.current(event, note);
  }, []);
  const onCardDoubleClick = useCallback((event: MouseEvent<HTMLAnchorElement>, note: Note) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    openRef.current(`/notes/${note.id}`);
  }, []);

  // 中身の領域（左右の余白も含む）のカードのない所からマウスで四角を描くと、重なったノートを選ぶ
  // （Ctrl・Shift を押していれば足す）
  const boardRef = useRef<HTMLDivElement>(null);
  const bandStartRef = useRef<{
    x: number;
    y: number;
    base: ReadonlySet<ID>;
    moved: boolean;
  } | null>(null);
  const [band, setBand] = useState<Band | null>(null);

  const startBand = useEffectEvent((event: globalThis.PointerEvent, area: HTMLElement) => {
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    const target = event.target;
    if (!(target instanceof Element) || !area.contains(target)) return;
    if (target.closest(NO_BAND_SELECTOR)) return;
    // 文字の選択が始まらないようにする（四角で囲む操作と重なるため）
    event.preventDefault();
    const adding = event.ctrlKey || event.metaKey || event.shiftKey;
    bandStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      base: adding ? selected : new Set(),
      moved: false,
    };
  });

  const moveBand = useEffectEvent((event: globalThis.PointerEvent) => {
    const start = bandStartRef.current;
    if (start === null) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < BAND_THRESHOLD) return;
    start.moved = true;
    const rect = {
      left: Math.min(start.x, event.clientX),
      top: Math.min(start.y, event.clientY),
      width: Math.abs(dx),
      height: Math.abs(dy),
    };
    setBand(rect);
    const hit = new Set(start.base);
    for (const card of boardRef.current?.querySelectorAll<HTMLElement>('[data-note-id]') ?? []) {
      const box = card.getBoundingClientRect();
      const id = card.dataset.noteId;
      if (
        id !== undefined &&
        box.left < rect.left + rect.width &&
        box.right > rect.left &&
        box.top < rect.top + rect.height &&
        box.bottom > rect.top
      ) {
        hit.add(id);
      }
    }
    selectIds(hit);
  });

  const endBand = useEffectEvent(() => {
    const start = bandStartRef.current;
    if (start === null) return;
    bandStartRef.current = null;
    setBand(null);
    // カードのない所をただクリックしたら、選択を外す
    if (!start.moved && start.base.size === 0) selectIds([]);
  });

  useEffect(() => {
    // 中身の領域（#main）全体で受ける。カードの並びの外（左右・下の余白）から始めても選べるように
    const area = document.getElementById('main') ?? boardRef.current;
    if (area === null) return;
    const down = (event: globalThis.PointerEvent) => {
      startBand(event, area);
    };
    const move = (event: globalThis.PointerEvent) => {
      moveBand(event);
    };
    const up = () => {
      endBand();
    };
    area.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      area.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  /** ノートを消し、「元に戻す」で中身ごと戻せるようにする */
  function removeWithUndo(removing: readonly Note[]) {
    if (removing.length === 0) return;
    removeNotesWithUndo(repositories, removing, {
      onUndone: () => {
        selectIds(removing.map((note) => note.id));
      },
    })
      .then(() => {
        selectIds([]);
      })
      .catch((error: unknown) => {
        reportActionError(error, 'ノートを削除できませんでした。もう一度お試しください');
      });
  }

  /** コピー・切り取りしたノートを、いま開いているフォルダへ貼り付ける */
  function paste() {
    const clip = noteClipboard;
    if (clip === null) return;
    const folderId = currentFolder?.id ?? null;
    const sources = clip.ids
      .map((id) => allNotes.find((note) => note.id === id))
      .filter((note): note is Note => note !== undefined);
    if (sources.length === 0) return;
    const count = `${String(sources.length)} 件のノート`;
    const place = currentFolder ? `フォルダ「${currentFolder.name}」` : '「フォルダなし」';
    if (clip.mode === 'cut') {
      noteClipboard = null;
      moveNotesWithUndo(repositories, sources, folderId, `${count}を${place}に移しました`)
        .then((moved) => {
          selectIds(moved.map((note) => note.id));
        })
        .catch((error: unknown) => {
          reportActionError(error, 'ノートを移せませんでした。もう一度お試しください');
        });
      return;
    }
    // 1 つのトランザクションで作る（途中で失敗したら 1 件も作らない）
    repositories.notes
      .createMany(
        sources.map((note) => ({
          title: copyTitle(note.title),
          body: note.body,
          folderId,
          taskIds: [...note.taskIds],
        })),
      )
      .then((created) => {
        selectIds(created.map((note) => note.id));
        showToast({ message: `${count}を${place}に複製しました` });
      })
      .catch((error: unknown) => {
        reportActionError(error, 'ノートを貼り付けられませんでした。もう一度お試しください');
      });
  }

  /**
   * 一覧のショートカット（文字の入力欄・メニュー・小窓の中では使わない）。
   * Ctrl（Mac は ⌘）＋A：すべて選ぶ／Ctrl＋C・X・V：コピー・切り取り・貼り付け／
   * Delete・Backspace：選んだノートを削除（確認してから）／Enter：選んだ 1 件を開く／Esc：選択を外す
   */
  const handleShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.isComposing) return;
    const target = event.target;
    if (target instanceof Element && target.closest(TYPING_SELECTOR)) return;
    if (document.querySelector(OVERLAY_SELECTOR)) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === 'a') {
      if (noteIds.length === 0) return;
      event.preventDefault();
      // ダブルクリックで選ばれた文字が残っていると、続く Ctrl＋C・X がふつうのコピーになるので外す
      window.getSelection()?.removeAllRanges();
      selectIds(noteIds);
    } else if (mod && (key === 'c' || key === 'x')) {
      // 文字を選んでいるときは、ふつうのコピーにする
      if (selected.size === 0 || (window.getSelection()?.toString() ?? '') !== '') return;
      event.preventDefault();
      noteClipboard = { mode: key === 'c' ? 'copy' : 'cut', ids: [...selected] };
      const count = `${String(selected.size)} 件のノート`;
      showToast({
        message:
          key === 'c'
            ? `${count}をコピーしました。貼り付けたい場所で Ctrl＋V を押してください`
            : `${count}を切り取りました。移したいフォルダで Ctrl＋V を押してください`,
      });
    } else if (mod && key === 'v') {
      if (noteClipboard === null) return;
      event.preventDefault();
      paste();
    } else if (!mod && (event.key === 'Delete' || event.key === 'Backspace')) {
      // キーで消すときは確かめずに消し、「元に戻す」を出す（ボタン・メニューからは確かめる）
      if (selected.size === 0) return;
      event.preventDefault();
      removeWithUndo(selectedNotes);
    } else if (
      !mod &&
      event.key === 'Enter' &&
      // リンク・ボタンの上の Enter は、それぞれの動きのまま
      !(target instanceof Element && target.closest('a, button, [role="button"]'))
    ) {
      const [only] = selected;
      if (selected.size !== 1 || only === undefined) return;
      event.preventDefault();
      open(`/notes/${only}`);
    } else if (!mod && event.key === 'F2') {
      // 選んだ 1 つ（なければフォーカスのあるカード）の名前を変える
      const focused =
        target instanceof Element ? target.closest('[data-note-id], [data-folder-id]') : null;
      const [only] = selected;
      const note =
        selected.size === 1
          ? notes.find((n) => n.id === only)
          : notes.find((n) => n.id === focused?.getAttribute('data-note-id'));
      const folder =
        selectedFolder ??
        shownFolders.find((f) => f.id === focused?.getAttribute('data-folder-id'));
      if (note !== undefined && selected.size > 0) {
        event.preventDefault();
        setRenamingNote(note);
      } else if (folder !== undefined) {
        event.preventDefault();
        setFolderAction({ kind: 'rename', folder });
      } else if (note !== undefined) {
        event.preventDefault();
        setRenamingNote(note);
      }
    } else if (event.key === 'Escape' && (selected.size > 0 || selectedFolder !== undefined)) {
      selectIds([]);
    }
  });
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => {
      handleShortcut(event);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, []);

  const sensors = useSensors(
    // マウスは少し動かしてからドラッグを始める（クリックで開くのと区別するため）
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // 指は長押しで持ち上げる（ふつうに触って動かしたときは画面をスクロールできるように）
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const folderNames = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);
  // フォルダの件数は、そのフォルダに直接入っているノートの数（サイドバーと同じ）
  const counts = useMemo(() => {
    const map = new Map<ID, number>();
    for (const note of allNotes) {
      if (note.folderId !== null) map.set(note.folderId, (map.get(note.folderId) ?? 0) + 1);
    }
    return map;
  }, [allNotes]);

  const noteName = (id: UniqueIdentifier) => {
    const note = notes.find((n) => n.id === String(id));
    const name = note ? noteTitle(note) : 'ノート';
    // 選んだノートを持ち上げたときは、選んだものすべてを動かす
    return selected.has(String(id)) && selected.size > 1
      ? `「${name}」ほか ${String(selected.size - 1)} 件`
      : `「${name}」`;
  };
  const folderName = (id: UniqueIdentifier | undefined) =>
    id === undefined ? undefined : folderNames.get(String(id).slice(FOLDER_PREFIX.length));

  const announcements: Announcements = {
    onDragStart: ({ active }) => `${noteName(active.id)}を持ち上げました。`,
    onDragOver: ({ active, over }) => {
      const name = folderName(over?.id);
      return name === undefined
        ? undefined
        : `${noteName(active.id)}をフォルダ「${name}」の上に動かしています。`;
    },
    onDragEnd: ({ active, over }) => {
      const name = folderName(over?.id);
      return name === undefined
        ? `${noteName(active.id)}を元の場所に戻しました。`
        : `${noteName(active.id)}をフォルダ「${name}」に入れました。`;
    },
    onDragCancel: ({ active }) => `移動を取り消し、${noteName(active.id)}を元の場所に戻しました。`,
  };

  function moveNote(note: Note, folderId: ID | null) {
    if (note.folderId === folderId) return;
    const name = folderId === null ? undefined : folderNames.get(folderId);
    if (folderId !== null && name === undefined) return;
    moveNotesWithUndo(
      repositories,
      [note],
      folderId,
      name === undefined
        ? `「${noteTitle(note)}」を「フォルダなし」に移しました`
        : `「${noteTitle(note)}」をフォルダ「${name}」に移しました`,
    ).catch((error: unknown) => {
        reportActionError(error, 'ノートを移せませんでした。もう一度お試しください');
      });
  }

  /** 選んだノートをまとめて移す */
  function moveSelected(folderId: ID | null) {
    const moving = selectedNotes.filter((note) => note.folderId !== folderId);
    const name = folderId === null ? undefined : folderNames.get(folderId);
    if (moving.length === 0 || (folderId !== null && name === undefined)) return;
    const count = `${String(moving.length)} 件のノート`;
    moveNotesWithUndo(
      repositories,
      moving,
      folderId,
      name === undefined
        ? `${count}を「フォルダなし」に移しました`
        : `${count}をフォルダ「${name}」に移しました`,
    )
      .then(() => {
        selectIds([]);
      })
      .catch((error: unknown) => {
        reportActionError(error, 'ノートを移せませんでした。もう一度お試しください');
      });
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    ignoreNextClick();
    if (!over) return;
    const folderId = String(over.id).slice(FOLDER_PREFIX.length);
    if (selected.has(String(active.id)) && selected.size > 1) {
      moveSelected(folderId);
      return;
    }
    const note = notes.find((n) => n.id === String(active.id));
    if (note) moveNote(note, folderId);
  }

  const moveTargets = useMemo(
    () => [
      { id: null, label: 'フォルダなし' },
      ...folders
        .map((folder) => ({ id: folder.id, label: folderLabel(folder.id, folders) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'ja')),
    ],
    [folders],
  );

  const activeNote = activeId === null ? undefined : notes.find((n) => n.id === activeId);

  const cardMenus = {
    disabled: coarse,
    contentProps: { collisionPadding: 8, onCloseAutoFocus: keepFocusWhenLeaving },
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={ignoreNextClick}
      accessibility={{ announcements }}
    >
      <ContextMenu.Root>
        {/* カードのない所を右クリック（キーボードでは Shift＋F10）すると、ノートやフォルダを作れる */}
        <ContextMenu.Trigger asChild disabled={coarse}>
          <div
            ref={boardRef}
            className={cx('min-h-[60vh] space-y-8', band !== null && 'select-none')}
          >
            {/* 選んだ件数の読み上げ（帯が出る前から置いておく） */}
            <p className="sr-only" aria-live="polite">
              {selected.size > 0 ? `${String(selected.size)} 件選択中` : ''}
            </p>
            {notes.length === 0 && shownFolders.length === 0 ? (
              empty
            ) : (
              <>
                {shownFolders.length > 0 && (
                  <section aria-labelledby={folderHeadingId} className="space-y-3">
                    <h2 id={folderHeadingId} className="text-sm font-medium text-ink-muted">
                      フォルダ
                    </h2>
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
                      {shownFolders.map((folder) => (
                        <li key={folder.id}>
                          <ContextMenu.Root>
                            <ContextMenu.Trigger
                              asChild
                              disabled={cardMenus.disabled}
                              onContextMenu={stopToParentMenu}
                            >
                              {/* カードはドラッグの受け皿を持つので、メニューは外側の箱で受ける */}
                              <div>
                                <FolderCard
                                  folder={folder}
                                  count={counts.get(folder.id) ?? 0}
                                  selected={selectedFolder?.id === folder.id}
                                  onClick={(event) => {
                                    handleFolderClick(event, folder);
                                  }}
                                  onDoubleClick={() => {
                                    open(`/notes/folders/${folder.id}`);
                                  }}
                                />
                              </div>
                            </ContextMenu.Trigger>
                            <ContextMenu.Portal>
                              <ContextMenu.Content
                                aria-label={`フォルダ「${folder.name}」の操作`}
                                className={MENU_CONTENT_CLASS}
                                {...cardMenus.contentProps}
                              >
                                <ContextMenu.Item
                                  onSelect={() => {
                                    open(`/notes/folders/${folder.id}`);
                                  }}
                                  className={MENU_ITEM_CLASS}
                                >
                                  <Open aria-hidden="true" className="size-4" />
                                  開く
                                </ContextMenu.Item>
                                <FolderMenuItems
                                  folder={folder}
                                  onNewNote={() => {
                                    newNote(folder.id);
                                  }}
                                  onAction={setFolderAction}
                                />
                              </ContextMenu.Content>
                            </ContextMenu.Portal>
                          </ContextMenu.Root>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {(notes.length > 0 || emptyMessage !== null) && (
                  <section aria-labelledby={noteHeadingId} className="space-y-3">
                    {/* 見出しの行に、選んだノートの操作を出す（高さを変えないので、四角で囲む途中でカードがずれない）。
                      長い一覧でも使えるよう、上に貼り付ける */}
                    <div
                      className={cx(
                        'sticky top-0 z-20 -mx-2 flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1',
                        selected.size > 0 ? 'bg-ai-soft' : 'bg-paper',
                      )}
                    >
                      <h2 id={noteHeadingId} className="text-sm font-medium text-ink-muted">
                        ノート
                      </h2>
                      {selected.size > 0 && (
                        <div
                          data-selection-bar
                          role="region"
                          aria-label="選んだノートの操作"
                          className="flex flex-wrap items-center gap-2 text-sm text-ink"
                        >
                          <span className="font-medium">{`${String(selected.size)} 件選択中`}</span>
                          <Popover.Root open={moveOpen} onOpenChange={setMoveOpen}>
                            <Popover.Trigger asChild>
                              <Button className="min-h-8 px-3">
                                <Folder aria-hidden="true" className="size-4" />
                                フォルダへ移動
                              </Button>
                            </Popover.Trigger>
                            <Popover.Portal>
                              <Popover.Content
                                align="end"
                                sideOffset={6}
                                collisionPadding={8}
                                aria-label="移動先のフォルダ"
                                className="z-40 rounded-md border border-line bg-paper-raised p-2 shadow-lg"
                              >
                                <FolderPicker
                                  folders={folders}
                                  value={undefined}
                                  label="移動先のフォルダ"
                                  autoFocus
                                  onChange={(folderId) => {
                                    setMoveOpen(false);
                                    moveSelected(folderId);
                                  }}
                                />
                              </Popover.Content>
                            </Popover.Portal>
                          </Popover.Root>
                          <Button
                            className="min-h-8 px-3 text-red-700"
                            onClick={() => {
                              setDeletingSelection(true);
                            }}
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                            削除
                          </Button>
                          <Button
                            variant="ghost"
                            className="min-h-8 px-3"
                            onClick={() => {
                              selectIds([]);
                            }}
                          >
                            <X aria-hidden="true" className="size-4" />
                            選択を解除
                          </Button>
                        </div>
                      )}
                    </div>
                    {notes.length === 0 ? (
                      <p className="rounded-md border border-dashed border-line px-4 py-8 text-center text-sm text-ink-muted">
                        {emptyMessage}
                      </p>
                    ) : (
                      <ul
                        aria-label={`${title}のノート`}
                        className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3"
                      >
                        {notes.map((note) => (
                          <li key={note.id}>
                            <ContextMenu.Root>
                              <ContextMenu.Trigger
                                asChild
                                disabled={cardMenus.disabled}
                                onContextMenu={stopToParentMenu}
                              >
                                <div className="group relative">
                                  <NoteCard
                                    note={note}
                                    selected={selected.has(note.id)}
                                    ghost={
                                      activeId !== null &&
                                      selected.has(activeId) &&
                                      selected.has(note.id)
                                    }
                                    onCardClick={onCardClick}
                                    onCardDoubleClick={onCardDoubleClick}
                                  />
                                  {/* キーボードや指でも選べるよう、角にチェックを置く（ふだんは触れたときだけ見せる） */}
                                  <span
                                    className={cx(
                                      'absolute top-2 right-2 flex size-7 items-center justify-center rounded-md bg-paper-raised/90 transition-opacity',
                                      selected.size > 0 || coarse
                                        ? 'opacity-100'
                                        : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
                                    )}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={selected.has(note.id)}
                                      onChange={() => {
                                        toggleSelected(note.id);
                                      }}
                                      aria-label={`「${noteTitle(note)}」を選ぶ`}
                                      className="size-4 cursor-pointer accent-ai"
                                    />
                                  </span>
                                </div>
                              </ContextMenu.Trigger>
                              <ContextMenu.Portal>
                                <ContextMenu.Content
                                  aria-label={`ノート「${noteTitle(note)}」の操作`}
                                  className={MENU_CONTENT_CLASS}
                                  {...cardMenus.contentProps}
                                >
                                  <ContextMenu.Item
                                    onSelect={() => {
                                      open(`/notes/${note.id}`);
                                    }}
                                    className={MENU_ITEM_CLASS}
                                  >
                                    <Open aria-hidden="true" className="size-4" />
                                    開く
                                  </ContextMenu.Item>
                                  <ContextMenu.Item
                                    onSelect={() => {
                                      setRenamingNote(note);
                                    }}
                                    className={MENU_ITEM_CLASS}
                                  >
                                    <PencilSimple aria-hidden="true" className="size-4" />
                                    名前を変更
                                  </ContextMenu.Item>
                                  <ContextMenu.Item
                                    onSelect={() => {
                                      toggleNotePinned(repositories, note);
                                    }}
                                    className={MENU_ITEM_CLASS}
                                  >
                                    {note.pinned === true ? (
                                      <>
                                        <PinOff aria-hidden="true" className="size-4" />
                                        ピン留めを外す
                                      </>
                                    ) : (
                                      <>
                                        <Pin aria-hidden="true" className="size-4" />
                                        ピン留め
                                      </>
                                    )}
                                  </ContextMenu.Item>
                                  <ContextMenu.Sub>
                                    <ContextMenu.SubTrigger className={MENU_ITEM_CLASS}>
                                      <Folder aria-hidden="true" className="size-4" />
                                      <span className="flex-1">フォルダへ移動</span>
                                      <ChevronRight aria-hidden="true" className="size-4" />
                                    </ContextMenu.SubTrigger>
                                    <ContextMenu.Portal>
                                      <ContextMenu.SubContent
                                        aria-label="移動先のフォルダ"
                                        collisionPadding={8}
                                        className={cx(
                                          MENU_CONTENT_CLASS,
                                          'max-h-72 max-w-72 overflow-y-auto',
                                        )}
                                      >
                                        {moveTargets.map((target) => (
                                          <ContextMenu.Item
                                            key={target.id ?? ''}
                                            disabled={target.id === note.folderId}
                                            onSelect={() => {
                                              moveNote(note, target.id);
                                            }}
                                            className={MENU_ITEM_CLASS}
                                          >
                                            <span className="truncate">{target.label}</span>
                                          </ContextMenu.Item>
                                        ))}
                                      </ContextMenu.SubContent>
                                    </ContextMenu.Portal>
                                  </ContextMenu.Sub>
                                  <ContextMenu.Item
                                    onSelect={() => {
                                      setDeletingNote(note);
                                    }}
                                    className={cx(MENU_ITEM_CLASS, 'text-red-700')}
                                  >
                                    <Trash2 aria-hidden="true" className="size-4" />
                                    削除
                                  </ContextMenu.Item>
                                </ContextMenu.Content>
                              </ContextMenu.Portal>
                            </ContextMenu.Root>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}
              </>
            )}
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            aria-label={currentFolder ? `フォルダ「${currentFolder.name}」の操作` : 'ノートの操作'}
            className={MENU_CONTENT_CLASS}
            {...cardMenus.contentProps}
          >
            <ContextMenu.Item
              onSelect={() => {
                newNote(currentFolder?.id ?? null);
              }}
              className={MENU_ITEM_CLASS}
            >
              <Plus aria-hidden="true" className="size-4" />
              新しいノート
            </ContextMenu.Item>
            <ContextMenu.Item
              onSelect={() => {
                setFolderAction({ kind: 'create', parent: currentFolder });
              }}
              className={MENU_ITEM_CLASS}
            >
              <Folder aria-hidden="true" className="size-4" />
              フォルダを追加
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>

      <DragOverlay dropAnimation={null}>
        {activeNote ? (
          <NoteDragOverlay
            note={activeNote}
            count={selected.has(activeNote.id) ? selected.size : 1}
          />
        ) : null}
      </DragOverlay>
      {band !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-30 rounded-sm border border-ai bg-ai-soft/50"
          style={band}
        />
      )}
      <ConfirmDialog
        open={deletingSelection}
        onOpenChange={setDeletingSelection}
        title={`選んだ ${String(selectedNotes.length)} 件のノートを削除`}
        description="ノートと、その中のページ・写真・PDF をゴミ箱に移します。30 日間は設定の「ゴミ箱」から元に戻せます。紐づけたタスクは残ります。"
        confirmLabel="削除する"
        danger
        onConfirm={async () => {
          const removing = selectedNotes;
          // キーで消したときと同じく、「元に戻す」を出す（失敗したら小窓にエラーを出す）
          await removeNotesWithUndo(repositories, removing, {
            onUndone: () => {
              selectIds(removing.map((note) => note.id));
            },
          });
          selectIds([]);
        }}
      />
      <FolderActionDialogs
        action={folderAction}
        onClose={() => {
          setFolderAction(null);
        }}
        folders={folders}
        notes={allNotes}
      />
      <FolderNameDialog
        open={renamingNote !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRenamingNote(null);
        }}
        title="ノートの名前を変更"
        fieldLabel="ノート名"
        initialName={renamingNote?.title ?? ''}
        submitLabel="変更する"
        onSubmit={async (name) => {
          if (renamingNote === null) return;
          await repositories.notes.update(renamingNote.id, { title: name });
        }}
      />
      <ConfirmDialog
        open={deletingNote !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeletingNote(null);
        }}
        title={`ノート「${deletingNote ? noteTitle(deletingNote) : ''}」を削除`}
        description="ノートと、その中のページ・写真・PDF をゴミ箱に移します。30 日間は設定の「ゴミ箱」から元に戻せます。紐づけたタスクは残ります。"
        confirmLabel="削除する"
        danger
        onConfirm={async () => {
          if (deletingNote === null) return;
          await removeNotesWithUndo(repositories, [deletingNote]);
        }}
      />
    </DndContext>
  );
}

/** カードの右クリックで、外側（カードのない所）のメニューまで開かないようにする */
function stopToParentMenu(event: MouseEvent) {
  event.stopPropagation();
}

/**
 * フォルダのカード。マウスはクリックで選び、ダブルクリックで開く（ノートのカードと同じ）。
 * キーボードの Enter と指のタップは、リンクのまま開く
 */
function FolderCard({
  folder,
  count,
  selected,
  onClick,
  onDoubleClick,
}: {
  folder: NoteFolder;
  count: number;
  selected: boolean;
  onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
  onDoubleClick: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${FOLDER_PREFIX}${folder.id}` });
  return (
    <Link
      ref={setNodeRef}
      to={`/notes/folders/${folder.id}`}
      data-folder-id={folder.id}
      aria-current={selected ? 'true' : undefined}
      onClick={onClick}
      onMouseDownCapture={preventDoubleClickSelection}
      onDoubleClick={onDoubleClick}
      className={cx(
        'flex min-h-14 items-center gap-3 rounded-lg border px-4 py-3 text-sm text-ink transition-colors select-none',
        isOver
          ? 'border-ai bg-ai-soft ring-2 ring-ai'
          : selected
            ? 'border-ai bg-ai-soft ring-1 ring-ai'
            : 'border-line bg-paper-raised hover:bg-paper-sunken',
      )}
    >
      <Folder aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
      <span className="min-w-0 flex-1 truncate font-medium">{folder.name}</span>
      <span className="shrink-0 text-xs text-ink-muted">{`ノート ${String(count)} 件`}</span>
    </Link>
  );
}

/**
 * ノートのカードの中身（一覧のカードと、掴んでいる間にポインターについてくるカードで共通）。
 * ドラッグ中はカードが動くたびに描き直されるので、ノートが変わらなければ中身は描き直さない
 */
const NoteCardFace = memo(function NoteCardFace({ note }: { note: Note }) {
  const text = useMemo(() => excerpt(note.body, 240), [note.body]);
  return (
    <>
      <span className="line-clamp-2 text-sm font-medium text-ink">
        {note.pinned === true && (
          <Pin aria-hidden="true" className="mr-1 inline size-3.5 -translate-y-px text-ai" />
        )}
        {noteTitle(note)}
        {/* 見た目はピンの印。読み上げでは、タイトルのあとに伝える */}
        {note.pinned === true && <span className="sr-only">、ピン留め</span>}
      </span>
      <span className="line-clamp-8 flex-1 text-xs leading-relaxed text-ink-muted">{text}</span>
      <span className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-ink-muted">
        <span>{`更新 ${formatUpdatedAt(note.updatedAt)}`}</span>
        {note.taskIds.length > 0 && <span>{`関連タスク ${String(note.taskIds.length)} 件`}</span>}
      </span>
    </>
  );
});

const NOTE_CARD_CLASS =
  'flex aspect-[3/4] flex-col gap-2 overflow-hidden rounded-lg border p-4 pr-10 transition-shadow';

/** ノートのカード。ノート・選択・薄く残す状態が変わらなければ描き直さない */
const NoteCard = memo(function NoteCard({
  note,
  selected,
  ghost,
  onCardClick,
  onCardDoubleClick,
}: {
  note: Note;
  selected: boolean;
  /** 掴んで動かしている間、元の場所に薄く残す（タスクのボードと同じ） */
  ghost: boolean;
  onCardClick: (event: MouseEvent<HTMLAnchorElement>, note: Note) => void;
  onCardDoubleClick: (event: MouseEvent<HTMLAnchorElement>, note: Note) => void;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: note.id });
  return (
    <Link
      ref={setNodeRef}
      to={`/notes/${note.id}`}
      // 名前はカードの中の文字そのもの（タイトルが先頭。見えている文字と名前を食い違わせない）
      // ドラッグはマウスと指だけ（キーボードでは、ノートを開いて「フォルダ」の欄から移す）
      {...listeners}
      onClick={(event) => {
        onCardClick(event, note);
      }}
      onMouseDownCapture={preventDoubleClickSelection}
      onDoubleClick={(event) => {
        onCardDoubleClick(event, note);
      }}
      data-note-id={note.id}
      className={cx(
        NOTE_CARD_CLASS,
        'hover:shadow-md',
        selected ? 'border-ai bg-ai-soft ring-1 ring-ai' : 'border-line bg-paper-raised',
        (isDragging || ghost) && 'opacity-40',
      )}
    >
      <NoteCardFace note={note} />
    </Link>
  );
});

/** 掴んでいる間にポインターについてくるカード。複数を動かすときは件数を添える */
function NoteDragOverlay({ note, count }: { note: Note; count: number }) {
  return (
    <div
      className={cx(
        NOTE_CARD_CLASS,
        'relative cursor-grabbing border-line bg-paper-raised shadow-xl ring-1 ring-ai/40',
      )}
    >
      <NoteCardFace note={note} />
      {count > 1 && (
        <span className="absolute top-2 right-2 rounded-full bg-ai-fill px-2 py-0.5 text-xs font-medium text-on-ai-fill">
          {`${String(count)} 件`}
        </span>
      )}
    </div>
  );
}
