import * as ContextMenu from '@radix-ui/react-context-menu';
import * as Popover from '@radix-ui/react-popover';
import { TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { Selection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react';
import {
  ArrowUpIcon as ArrowUp,
  CheckSquareIcon as CheckCircle,
  CopyIcon as Copy,
  LinkIcon,
  LayoutTemplateIcon as LayoutTemplate,
  ListBulletsIcon as ListBullets,
  PencilSimpleIcon as Pencil,
  TrashIcon as Trash,
  UndoIcon as Undo,
  ListCollapseIcon as ListCollapse,
  MagnifyingGlassIcon as Search,
  PaperclipIcon as Paperclip,
  RedoIcon as Redo,
  ScissorsIcon as Scissors,
  SquareIcon as Square,
  ListNumbersIcon as ListNumbers,
  QuotesIcon as Quotes,
  TextAlignCenterIcon as TextAlignCenter,
  TextAlignLeftIcon as TextAlignLeft,
  TextAlignRightIcon as TextAlignRight,
  TextAIcon as TextA,
  TextBIcon as TextB,
  TextItalicIcon as TextItalic,
  TextStrikethroughIcon as TextStrikethrough,
  TextUnderlineIcon as TextUnderline,
} from '../../components/icons';
import { isHtmlBody, withoutTaskIds } from '../../domain/notes';
import { suggestTemplateName } from '../../domain/noteTemplates';
import type { ID } from '../../domain/types';
import { ACCENT_ROUND_BUTTON_CLASS } from '../../components/ui/accentButton';
import { cx } from '../../lib/cx';
import { useBeforeLeave } from '../../lib/useBeforeLeave';
import { useMediaQuery } from '../../state/media';
import { useRepositories } from '../../state/repositoriesContext';
import { showToast } from '../../state/toastStore';
import { reportActionError } from '../tasks/taskActions';
import { copySelection } from './editor/copySelection';
import { NoteHighlight } from './editor/highlight';
import { HighlightButton } from './editor/HighlightButton';
import { LinkButton } from './editor/LinkButton';
import { NOTE_DETAILS_EXTENSIONS, toggleNoteDetails } from './editor/noteDetails';
import { NoteLinkNode } from './editor/noteLink';
import { NoteRange, selectCardByMouse, selectedLinkHref } from './editor/noteRange';
import { NoteSearch } from './editor/noteSearch';
import { NoteSearchBar } from './editor/NoteSearchBar';
import {
  connectNoteTasks,
  createTasksFromLines,
  NoteTaskItem,
  NoteTasks,
  setTaskChips,
  type ChipOf,
} from './editor/noteTasks';
import { OverflowToolbar, type ToolbarItem } from './editor/OverflowToolbar';
import { listenRangeDrag } from './editor/rangeDrag';
import { selectedHtml, selectedText } from './editor/selection';
import { TableButton } from './editor/TableButton';
import { TemplateButton } from './editor/TemplateButton';
import { TOOL_BUTTON_CLASS } from './editor/toolbarClass';
import { ActionButton, MarkButton } from './editor/ToolbarParts';
import { MENU_CONTENT_CLASS, MENU_ITEM_CLASS } from './folderActions';
import { FolderNameDialog } from './FolderNameDialog';
import { markdownToEditorHtml } from './markdownToHtml';
import { NoteFileNode } from './noteFileNode';
import { OVERLAY_SELECTOR } from './shortcutScope';

/** これより下へスクロールしたら「先頭へ戻る」を出す（px） */
const SCROLL_TOP_THRESHOLD = 300;
/** 入力が止まってから保存するまでの時間 */
const SAVE_DELAY_MS = 600;

/**
 * 文字色。色そのものではなく CSS 変数を保存し、ダークモードでは明るい色に差し替える
 * （どちらの背景でも 4.5:1 以上。値は styles/index.css の --note-*）
 */
const TEXT_COLORS: { name: string; value: string | null }[] = [
  { name: '標準', value: null },
  { name: '赤', value: 'var(--note-red)' },
  { name: 'オレンジ', value: 'var(--note-orange)' },
  { name: '緑', value: 'var(--note-green)' },
  { name: '青', value: 'var(--note-blue)' },
  { name: '紫', value: 'var(--note-purple)' },
  { name: 'グレー', value: 'var(--note-gray)' },
];

/** 文字の大きさ。見出しの段階で表す（ページの見出し h1・「本文」h2 の下なので h3 から） */
const SIZES = [
  { value: 'p', label: '標準' },
  { value: '3', label: '大見出し' },
  { value: '4', label: '中見出し' },
  { value: '5', label: '小見出し' },
] as const;
type SizeValue = (typeof SIZES)[number]['value'];

/** 本文に入れた写真・PDF（保存できなかったら null） */
export interface AddedFile {
  fileId: string;
  kind: 'image' | 'pdf';
  name: string;
}
type AddFile = (file: File) => Promise<AddedFile | null>;

/** チェックボックスの行とタスクのつながり */
export interface LineTasks {
  /** 行の文字からタスクを作り、同じ順に ID を返す（作れなかったものは null） */
  create: (lines: string[]) => Promise<(ID | null)[]>;
  /** 行の右に出す札 */
  chipOf: ChipOf;
  open: (taskId: ID) => void;
}

/** 本文の外からの操作 */
export interface NoteBodyHandle {
  /** 本文の 1 行目の頭へ移る */
  focusStart: () => void;
  /** まだ保存していない入力を、今すぐ保存する。全部保存できたら true */
  saveNow: () => Promise<boolean>;
}

/** 保存する本文（HTML）。枠だけ作った表は、文字がなくても残す */
function bodyHtml(editor: Editor): string {
  const html = editor.getHTML();
  return editor.isEmpty && !html.includes('<table') ? '' : html;
}

/**
 * 外で変わった本文に差し替える（書いたことにはしない）。カーソルは、なるべく同じ位置に残す。
 * 履歴に入れないのは、Ctrl＋Z で自分の入力を戻したときに、届いた内容まで消さないため
 */
function replaceContent(editor: Editor, html: string): void {
  const { from } = editor.state.selection;
  editor
    .chain()
    .setContent(html, { emitUpdate: false })
    .setMeta('addToHistory', false)
    .command(({ tr }) => {
      tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size))));
      return true;
    })
    .run();
}

/**
 * ノートの本文を、書式つきで編集する（Tiptap）。太字・斜体・下線・取り消し線・文字色・大きさ・箇条書き・引用。
 * 入力が止まったら onSave で HTML を保存する。別のノートを開くときは key を変えて作り直すこと。
 * 開いている間に本文が外で変わったら（別の端末・控えとの入れ替え）、その本文に差し替える。古い本文のまま
 * 書き続けると、届いた内容を消してしまうため（2026-12-25）。書いている途中なら差し替えず、onCollide で渡す
 */
export default function RichTextEditor({
  stored,
  label,
  onSave,
  onCollide,
  onAddFile,
  onCreateTask,
  lineTasks,
  ref,
}: {
  /** 保存してある、今の本文 */
  stored: string;
  label: string;
  onSave: (body: string) => Promise<unknown>;
  /** 書いている途中に外で変わった本文。このあと書いている方で上書きするので、残す必要があれば残す */
  onCollide: (body: string) => void;
  /** 写真・PDF を保存する（渡さなければ、入れるボタンを出さない） */
  onAddFile?: AddFile;
  /** 選んだ文字からタスクを作る（追加の小窓を開く） */
  onCreateTask: (text: string) => void;
  lineTasks: LineTasks;
  ref?: Ref<NoteBodyHandle>;
}) {
  // 開いたときの本文で作る（あとから外で変わった分は、EditorBody が差し替える）
  const [first] = useState(stored);
  const needsConversion = first !== '' && !isHtmlBody(first);
  // 前に Markdown で書いた本文は、HTML に変換し終わってから編集画面を出す
  const [converted, setConverted] = useState<string | null>(null);
  useEffect(() => {
    if (!needsConversion) return;
    let cancelled = false;
    void markdownToEditorHtml(first).then((html) => {
      if (!cancelled) setConverted(html);
    });
    return () => {
      cancelled = true;
    };
  }, [first, needsConversion]);

  const content = needsConversion ? converted : first;
  if (content === null) {
    // 変換を待つ間は、同じ大きさの空の枠だけを出す
    return (
      <div
        aria-busy="true"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-line bg-paper-raised"
      />
    );
  }
  return (
    <EditorBody
      content={content}
      first={first}
      stored={stored}
      label={label}
      onSave={onSave}
      onCollide={onCollide}
      onAddFile={onAddFile}
      onCreateTask={onCreateTask}
      lineTasks={lineTasks}
      ref={ref}
    />
  );
}

/** 編集画面の本体。content は HTML（はじめの 1 回だけ使う） */
function EditorBody({
  content,
  first,
  stored,
  label,
  onSave,
  onCollide,
  onAddFile,
  onCreateTask,
  lineTasks,
  ref,
}: {
  content: string;
  /** 開いたときに保存してあった本文（Markdown のことがある） */
  first: string;
  stored: string;
  label: string;
  onSave: (body: string) => Promise<unknown>;
  onCollide: (body: string) => void;
  onAddFile: AddFile | undefined;
  onCreateTask: (text: string) => void;
  lineTasks: LineTasks;
  ref: Ref<NoteBodyHandle> | undefined;
}) {
  const repositories = useRepositories();
  // 指で操作する画面では、文字を選ぶ長押しをじゃましないよう、右クリックのメニューを出さない
  const coarse = useMediaQuery('(pointer: coarse)');
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  // 最後に届いた本文と、そのあとにここで書いた本文（古い順）。どれでもない本文が届いたら、外で変わっている
  const ownRef = useRef([first]);
  const savingRef = useRef(0);
  const lastSaveRef = useRef<Promise<boolean>>(Promise.resolve(true));
  // 保存の関数は描画のたびに変わりうるので、最新のものを覚えておいて使う
  const saveRef = useRef(onSave);
  const addFileRef = useRef(onAddFile);
  const lineTasksRef = useRef(lineTasks);
  useEffect(() => {
    saveRef.current = onSave;
    addFileRef.current = onAddFile;
    lineTasksRef.current = lineTasks;
  });
  const editorRef = useRef<Editor | null>(null);
  // 本文を下へスクロールしたら、右下に「先頭へ戻る」を出す（2026-12-17 の依頼）
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  /** 写真・PDF を保存して、カーソルの位置に入れる（貼り付け・ドロップ・ボタンから） */
  const insertFiles = useCallback((files: readonly File[]) => {
    const add = addFileRef.current;
    if (!add) return;
    void (async () => {
      for (const file of files) {
        const added = await add(file);
        const current = editorRef.current;
        if (added === null || !current) continue;
        const content = { type: 'noteFile', attrs: { ...added } };
        const { selection } = current.state;
        // 写真・PDF まで選んでいるとき（入れた直後もそう）は置き換えず、そのすぐ後ろに入れる
        if (!selection.$to.parent.inlineContent) {
          current.chain().focus().insertContentAt(selection.to, content).run();
        } else {
          current.chain().focus().insertContent(content).run();
        }
      }
    })();
  }, []);

  const flush = useCallback(() => {
    window.clearTimeout(timerRef.current);
    const body = pendingRef.current;
    if (body === null) return;
    pendingRef.current = null;
    ownRef.current.push(body);
    savingRef.current += 1;
    lastSaveRef.current = saveRef
      .current(body)
      .then(
        () => true,
        (error: unknown) => {
          // まだ画面にしかないので、離れるときなどにもう一度保存する
          pendingRef.current ??= body;
          reportActionError(error, '本文を保存できませんでした。もう一度お試しください');
          return false;
        },
      )
      .finally(() => {
        savingRef.current -= 1;
      });
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [3, 4, 5] },
        link: {
          openOnClick: true,
          HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' },
        },
      }),
      TextStyle,
      Color,
      // 段落と見出しを、左・中央・右にそろえる（左がふつう。HTML には style="text-align: …" で残る）
      TextAlign.configure({
        types: ['heading', 'paragraph'],
        alignments: ['left', 'center', 'right'],
      }),
      NoteFileNode,
      NoteLinkNode,
      // 2026-12-24 の依頼：蛍光ペン・チェックボックス・表・▶ で開く欄・本文の中の検索
      NoteHighlight,
      TaskList,
      NoteTaskItem.configure({
        nested: true,
        a11y: {
          checkboxLabel: (node) => (node.textContent === '' ? '空の項目' : node.textContent),
        },
      }),
      TableKit.configure({ table: { resizable: false } }),
      ...NOTE_DETAILS_EXTENSIONS,
      NoteTasks,
      NoteSearch,
      NoteRange,
    ],
    content,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        class: 'markdown rich-text min-h-full px-4 py-3 text-ink outline-none sm:px-6',
      },
      // 写真・PDF を貼り付けたり、落としたりしたら本文に入れる
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])];
        if (files.length === 0 || !addFileRef.current) return false;
        // Excel の表をコピーすると、表の画像も一緒に入っている。画像ではなく表として貼り付ける
        if (/<table\b/i.test(event.clipboardData?.getData('text/html') ?? '')) return false;
        event.preventDefault();
        insertFiles(files);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        const files = moved ? [] : [...(event.dataTransfer?.files ?? [])];
        if (files.length === 0 || !addFileRef.current) return false;
        event.preventDefault();
        insertFiles(files);
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      pendingRef.current = bodyHtml(current);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    onBlur: flush,
  });

  // 画面を離れるときも、まだ保存していない入力を保存する
  useEffect(() => flush, [flush]);
  useBeforeLeave(flush);
  useImperativeHandle(
    ref,
    () => ({
      focusStart: () => {
        editor.commands.focus('start');
      },
      saveNow: () => {
        flush();
        return lastSaveRef.current;
      },
    }),
    [editor, flush],
  );
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const takeStored = useEffectEvent((body: string, html: string) => {
    if (pendingRef.current === null && savingRef.current === 0 && !editor.view.composing) {
      ownRef.current = [body];
      replaceContent(editor, html);
      return;
    }
    // 書いている途中：画面はそのままにして、このあと保存する。届いた方は、消える前に渡す
    ownRef.current.push(body);
    pendingRef.current ??= bodyHtml(editor);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, SAVE_DELAY_MS);
    onCollide(body);
  });
  useEffect(() => {
    const known = ownRef.current.indexOf(stored);
    if (known >= 0) {
      // ここで書いたものが保存されて戻ってきた。それより前のものは、もう届かない
      ownRef.current = ownRef.current.slice(known);
      return;
    }
    let cancelled = false;
    void (async () => {
      const ready = stored === '' || isHtmlBody(stored);
      const html = ready ? stored : await markdownToEditorHtml(stored);
      if (!cancelled) takeStored(stored, html);
    })();
    return () => {
      cancelled = true;
    };
  }, [stored]);

  useEffect(() => {
    connectNoteTasks(editor, {
      onCreate: (positions) => {
        void createTasksFromLines(editor, positions, (lines) => lineTasksRef.current.create(lines));
      },
      onOpen: (taskId) => {
        lineTasksRef.current.open(taskId);
      },
    });
  }, [editor]);

  // タスクの期日・完了・削除を、行の右の札に写す
  const { chipOf } = lineTasks;
  useEffect(() => {
    setTaskChips(editor, chipOf);
  }, [editor, chipOf]);

  // 本文の外や余白からも、ドラッグでまとめて選べるようにする
  useEffect(() => {
    const scroller = scrollRef.current;
    const area = scroller?.closest('main');
    if (!scroller || !area) return;
    return listenRangeDrag(editor, scroller, area);
  }, [editor]);

  // 文字・写真・リンクのカードのどれかを選んでいるか
  const canUseSelection = useEditorState({
    editor,
    selector: ({ editor: e }) => !e.state.selection.empty,
  });
  // リンクのカード 1 つだけを選んでいれば、その URL
  const linkHref = useEditorState({
    editor,
    selector: ({ editor: e }) => selectedLinkHref(e),
  });
  // テンプレートとして保存する中身（名前の小窓を開いている間だけ）
  const [template, setTemplate] = useState<{ name: string; body: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // 右クリックのメニューから小窓を開くときは、閉じたあと本文にフォーカスを戻さない
  const toDialogRef = useRef(false);
  const editLinkRef = useRef(false);

  function createTask() {
    const text = selectedText(editor.state);
    if (text === '') showToast({ message: '文字が入っていません。文字を選んでください' });
    else onCreateTask(text);
  }

  function startTemplate() {
    setTemplate({
      name: suggestTemplateName(selectedText(editor.state)),
      body: withoutTaskIds(selectedHtml(editor.state)),
    });
  }

  function copy(cut: boolean) {
    copySelection(editor)
      .then(() => {
        if (cut) editor.commands.deleteSelection();
      })
      .catch((error: unknown) => {
        reportActionError(error, 'コピーできませんでした。Ctrl＋C・X を使ってください');
      });
  }

  function copyLink(href: string) {
    navigator.clipboard
      .writeText(href)
      .then(() => {
        showToast({ message: 'URL をコピーしました' });
      })
      .catch((error: unknown) => {
        reportActionError(error, 'URL をコピーできませんでした。もう一度お試しください');
      });
  }

  function closeSearch() {
    setSearching(false);
    editor.commands.focus(undefined, { scrollIntoView: false });
  }

  function openSearch() {
    if (searching) searchInputRef.current?.select();
    else setSearching(true);
  }

  // Ctrl＋F で本文の中を探す。検索の欄でもう一度押すと、ブラウザの検索になる
  const handleFindKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.shiftKey || event.isComposing) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return;
    if (event.target instanceof Element && event.target.closest('[data-note-search]')) return;
    if (document.querySelector(OVERLAY_SELECTOR)) return;
    event.preventDefault();
    openSearch();
  });
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => {
      handleFindKey(event);
    };
    window.addEventListener('keydown', listener);
    return () => {
      window.removeEventListener('keydown', listener);
    };
  }, []);

  return (
    // 与えられた高さいっぱいに広げ、本文が長いときは書式のボタンを残したまま本文の中だけをスクロールする
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-line bg-paper-raised">
      <Toolbar
        editor={editor}
        onInsertFiles={onAddFile ? insertFiles : undefined}
        canUseSelection={canUseSelection}
        onCreateTask={createTask}
        onSaveTemplate={startTemplate}
        searching={searching}
        onSearch={() => {
          if (searching) closeSearch();
          else openSearch();
        }}
      />
      <div className="relative flex min-h-0 flex-1 flex-col">
        {searching && (
          <NoteSearchBar editor={editor} inputRef={searchInputRef} onClose={closeSearch} />
        )}
        <ContextMenu.Root>
          {/* 何も選んでいないときは、ブラウザのメニュー（貼り付け・スペルの直しなど）のままにする */}
          <ContextMenu.Trigger asChild disabled={coarse || !canUseSelection}>
            <div
              ref={scrollRef}
              onScroll={(event) => {
                setScrolled(event.currentTarget.scrollTop > SCROLL_TOP_THRESHOLD);
              }}
              // メニューの部品が付ける「長押しのメニューを出さない」指定を打ち消す（スマホで文字を選べるように）
              style={{ WebkitTouchCallout: 'default' }}
              // 写真・リンクの右クリックと Shift＋クリックは、本文の処理より先に受ける
              onMouseDownCapture={(event) => {
                if (!selectCardByMouse(editor, event.nativeEvent)) return;
                event.preventDefault();
                event.stopPropagation();
              }}
              className="min-h-0 flex-1 overflow-y-auto"
            >
              {/* ドラッグで選ぶ間は、PDF の枠にマウスの動きを取られないようにする */}
              <EditorContent
                editor={editor}
                className="h-full [&[data-range-drag]_iframe]:pointer-events-none"
              />
            </div>
          </ContextMenu.Trigger>
          <ContextMenu.Portal>
            <ContextMenu.Content
              aria-label="選んだ部分の操作"
              collisionPadding={8}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (!toDialogRef.current) editor.commands.focus();
                toDialogRef.current = false;
                if (!editLinkRef.current) return;
                // 選んだカードの鉛筆を押したのと同じ
                editLinkRef.current = false;
                const card = editor.view.nodeDOM(editor.state.selection.from);
                if (card instanceof HTMLElement) {
                  card.querySelector<HTMLButtonElement>('[data-link-edit]')?.click();
                }
              }}
              className={MENU_CONTENT_CLASS}
            >
              {linkHref !== null && (
                <>
                  <ContextMenu.Item
                    onSelect={() => {
                      window.open(linkHref, '_blank', 'noopener,noreferrer');
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <LinkIcon aria-hidden="true" className="size-4" />
                    リンクを開く
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    onSelect={() => {
                      copyLink(linkHref);
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <Copy aria-hidden="true" className="size-4" />
                    URL をコピー
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    onSelect={() => {
                      toDialogRef.current = true;
                      editLinkRef.current = true;
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    リンクを編集
                  </ContextMenu.Item>
                  <ContextMenu.Separator className="my-1 h-px bg-line" />
                </>
              )}
              <ContextMenu.Item
                onSelect={() => {
                  toDialogRef.current = true;
                  createTask();
                }}
                className={MENU_ITEM_CLASS}
              >
                <CheckCircle aria-hidden="true" className="size-4" />
                タスクにする
              </ContextMenu.Item>
              <ContextMenu.Item
                onSelect={() => {
                  toDialogRef.current = true;
                  startTemplate();
                }}
                className={MENU_ITEM_CLASS}
              >
                <LayoutTemplate aria-hidden="true" className="size-4" />
                テンプレートとして保存
              </ContextMenu.Item>
              <ContextMenu.Item
                onSelect={() => {
                  toggleNoteDetails(editor);
                }}
                className={MENU_ITEM_CLASS}
              >
                <ListCollapse aria-hidden="true" className="size-4" />
                折りたたみに入れる
              </ContextMenu.Item>
              <ContextMenu.Separator className="my-1 h-px bg-line" />
              <ContextMenu.Item
                onSelect={() => {
                  copy(false);
                }}
                className={MENU_ITEM_CLASS}
              >
                <Copy aria-hidden="true" className="size-4" />
                コピー
              </ContextMenu.Item>
              <ContextMenu.Item
                onSelect={() => {
                  copy(true);
                }}
                className={MENU_ITEM_CLASS}
              >
                <Scissors aria-hidden="true" className="size-4" />
                切り取り
              </ContextMenu.Item>
              <ContextMenu.Item
                onSelect={() => {
                  editor.commands.deleteSelection();
                }}
                className={cx(MENU_ITEM_CLASS, 'text-red-700')}
              >
                <Trash aria-hidden="true" className="size-4" />
                削除
              </ContextMenu.Item>
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>
        <FolderNameDialog
          open={template !== null}
          onOpenChange={(open) => {
            if (!open) setTemplate(null);
          }}
          title="テンプレートとして保存"
          fieldLabel="テンプレート名"
          initialName={template?.name ?? ''}
          submitLabel="保存する"
          onSubmit={async (name) => {
            if (template === null) return;
            const saved = await repositories.noteTemplates.create({ name, body: template.body });
            showToast({ message: `テンプレート「${saved.name}」を保存しました` });
          }}
        />
        {scrolled && (
          <button
            type="button"
            aria-label="本文の先頭へ戻る"
            title="先頭へ戻る"
            onClick={() => {
              scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={cx(ACCENT_ROUND_BUTTON_CLASS, 'absolute right-4 bottom-4 size-10 shadow-md')}
          >
            <ArrowUp aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

function Toolbar({
  editor,
  onInsertFiles,
  canUseSelection,
  onCreateTask,
  onSaveTemplate,
  searching,
  onSearch,
}: {
  editor: Editor;
  onInsertFiles: ((files: readonly File[]) => void) | undefined;
  /** 本文の文字・写真・リンクのどれかを選んでいるか */
  canUseSelection: boolean;
  onCreateTask: () => void;
  onSaveTemplate: () => void;
  /** 検索の窓を開いているか */
  searching: boolean;
  onSearch: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
      blockquote: e.isActive('blockquote'),
      taskList: e.isActive('taskList'),
      details: e.isActive('details'),
      table: e.isActive('table'),
      highlight: (e.getAttributes('highlight') as { color?: string | null }).color ?? null,
      size: ([3, 4, 5] as const).find((level) => e.isActive('heading', { level })),
      color: (e.getAttributes('textStyle') as { color?: string | null }).color ?? null,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      align: e.isActive({ textAlign: 'center' })
        ? 'center'
        : e.isActive({ textAlign: 'right' })
          ? 'right'
          : 'left',
    }),
  });

  const size: SizeValue = state.size === undefined ? 'p' : (String(state.size) as SizeValue);

  const items: ToolbarItem[] = [
    {
      key: 'size',
      width: 104,
      node: (
        <select
          aria-label="文字の大きさ"
          value={size}
          onChange={(event) => {
            const next = event.target.value as SizeValue;
            const chain = editor.chain().focus();
            if (next === 'p') chain.setParagraph().run();
            else chain.setHeading({ level: Number(next) as 3 | 4 | 5 }).run();
          }}
          className="min-h-8 rounded-md border border-line bg-paper-raised px-2 text-sm text-ink"
        >
          {SIZES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: 'bold',
      separated: true,
      node: (
        <MarkButton
          label="太字"
          shortcut="Ctrl+B"
          pressed={state.bold}
          onPress={() => editor.chain().focus().toggleBold().run()}
        >
          <TextB aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'italic',
      node: (
        <MarkButton
          label="斜体"
          shortcut="Ctrl+I"
          pressed={state.italic}
          onPress={() => editor.chain().focus().toggleItalic().run()}
        >
          <TextItalic aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'underline',
      node: (
        <MarkButton
          label="下線"
          shortcut="Ctrl+U"
          pressed={state.underline}
          onPress={() => editor.chain().focus().toggleUnderline().run()}
        >
          <TextUnderline aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'strike',
      node: (
        <MarkButton
          label="取り消し線"
          shortcut="Ctrl+Shift+S"
          pressed={state.strike}
          onPress={() => editor.chain().focus().toggleStrike().run()}
        >
          <TextStrikethrough aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'color',
      node: <ColorButton editor={editor} current={state.color} />,
    },
    {
      key: 'highlight',
      node: <HighlightButton editor={editor} current={state.highlight} />,
    },
    {
      key: 'bulletList',
      separated: true,
      node: (
        <MarkButton
          label="箇条書き"
          shortcut="Ctrl+Shift+8"
          pressed={state.bulletList}
          onPress={() => editor.chain().focus().toggleBulletList().run()}
        >
          <ListBullets aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'orderedList',
      node: (
        <MarkButton
          label="番号付きリスト"
          shortcut="Ctrl+Shift+7"
          pressed={state.orderedList}
          onPress={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListNumbers aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'checkbox',
      node: (
        <MarkButton
          label="チェックボックス"
          shortcut="Ctrl+Shift+9"
          pressed={state.taskList}
          onPress={() => editor.chain().focus().toggleTaskList().run()}
        >
          <Square aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'quote',
      node: (
        <MarkButton
          label="引用"
          shortcut="Ctrl+Shift+B"
          pressed={state.blockquote}
          onPress={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quotes aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'details',
      node: (
        <MarkButton
          label="折りたたみ"
          pressed={state.details}
          onPress={() => {
            toggleNoteDetails(editor);
          }}
        >
          <ListCollapse aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'table',
      node: <TableButton editor={editor} inTable={state.table} />,
    },
    {
      key: 'link',
      node: <LinkButton editor={editor} />,
    },
    {
      key: 'alignLeft',
      separated: true,
      node: (
        <MarkButton
          label="左そろえ"
          shortcut="Ctrl+Shift+L"
          pressed={state.align === 'left'}
          onPress={() => editor.chain().focus().setTextAlign('left').run()}
        >
          <TextAlignLeft aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'alignCenter',
      node: (
        <MarkButton
          label="中央そろえ"
          shortcut="Ctrl+Shift+E"
          pressed={state.align === 'center'}
          onPress={() => editor.chain().focus().setTextAlign('center').run()}
        >
          <TextAlignCenter aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    {
      key: 'alignRight',
      node: (
        <MarkButton
          label="右そろえ"
          shortcut="Ctrl+Shift+R"
          pressed={state.align === 'right'}
          onPress={() => editor.chain().focus().setTextAlign('right').run()}
        >
          <TextAlignRight aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
    ...(onInsertFiles
      ? [
          {
            key: 'file',
            separated: true,
            node: (
              <button
                type="button"
                title="写真・PDF を追加（貼り付け・ドロップでも入れられます）"
                onClick={() => {
                  fileInputRef.current?.click();
                }}
                className={TOOL_BUTTON_CLASS}
              >
                <Paperclip aria-hidden="true" className="size-4" />
                <span className="sr-only">写真・PDF を追加</span>
              </button>
            ),
          },
        ]
      : []),
    {
      key: 'task',
      separated: true,
      node: (
        <ActionButton
          label="選んだ文字をタスクにする"
          disabled={!canUseSelection}
          onPress={onCreateTask}
        >
          <CheckCircle aria-hidden="true" className="size-4" />
        </ActionButton>
      ),
    },
    {
      key: 'template',
      node: <TemplateButton editor={editor} canSave={canUseSelection} onSave={onSaveTemplate} />,
    },
    {
      key: 'search',
      node: (
        <MarkButton label="本文の中を検索" shortcut="Ctrl+F" pressed={searching} onPress={onSearch}>
          <Search aria-hidden="true" className="size-4" />
        </MarkButton>
      ),
    },
  ];

  return (
    <>
      <OverflowToolbar
        label="書式"
        items={items}
        pinned={
          <>
            <ActionButton
              label="1つ戻す"
              title="1つ戻す（Ctrl+Z）"
              disabled={!state.canUndo}
              onPress={() => editor.chain().focus().undo().run()}
            >
              <Undo aria-hidden="true" className="size-4" />
            </ActionButton>
            <ActionButton
              label="1つ進む"
              title="1つ進む（Ctrl+Y）"
              disabled={!state.canRedo}
              onPress={() => editor.chain().focus().redo().run()}
            >
              <Redo aria-hidden="true" className="size-4" />
            </ActionButton>
          </>
        }
        onReturnFocus={() => {
          editor.commands.focus();
        }}
      />
      {/* 三点リーダーの欄を閉じても使えるよう、並びの外に置く */}
      {onInsertFiles && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,application/pdf"
          multiple
          tabIndex={-1}
          aria-label="写真・PDF を選ぶ"
          className="sr-only"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            // 同じファイルをもう一度選んでも反応するよう、選んだものを空にする
            event.target.value = '';
            if (files.length > 0) onInsertFiles(files);
          }}
        />
      )}
    </>
  );
}

function ColorButton({ editor, current }: { editor: Editor; current: string | null }) {
  const [open, setOpen] = useState(false);
  const currentName = TEXT_COLORS.find((c) => c.value === current)?.name ?? '標準';

  function apply(value: string | null) {
    setOpen(false);
    const chain = editor.chain().focus();
    if (value === null) chain.unsetColor().run();
    else chain.setColor(value).run();
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`文字色（今は${currentName}）`}
          title="文字色"
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          className={cx(TOOL_BUTTON_CLASS, 'relative')}
        >
          {/* A はほかのアイコンと同じ位置に置き、色の見本の線はその下に重ねて描く（高さをずらさない） */}
          <TextA aria-hidden="true" className="size-4" />
          <span
            aria-hidden="true"
            className="absolute bottom-1 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-sm"
            style={{ backgroundColor: current ?? 'var(--color-ink)' }}
          />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label="文字色"
          // 色を選んだら本文に戻る（ボタンにはフォーカスを戻さない）
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editor.commands.focus();
          }}
          className="z-40 grid grid-cols-4 gap-1 rounded-md border border-line bg-paper-raised p-2 shadow-lg"
        >
          {TEXT_COLORS.map((color) => (
            <button
              key={color.name}
              type="button"
              aria-pressed={color.value === current}
              onClick={() => {
                apply(color.value);
              }}
              className={cx(
                'flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs text-ink hover:bg-paper-sunken',
                color.value === current && 'ring-1 ring-ai',
              )}
            >
              {/* 丸は SVG の円で描く（枠つきの span だと縁がいびつに見える） */}
              <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3 shrink-0">
                <circle cx="6" cy="6" r="6" style={{ fill: color.value ?? 'var(--color-ink)' }} />
              </svg>
              {color.name}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
