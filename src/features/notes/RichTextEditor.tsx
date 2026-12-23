import * as Popover from '@radix-ui/react-popover';
import TextAlign from '@tiptap/extension-text-align';
import { NodeSelection } from '@tiptap/pm/state';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpIcon as ArrowUp,
  ListBulletsIcon as ListBullets,
  PaperclipIcon as Paperclip,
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
import { isHtmlBody } from '../../domain/notes';
import { ACCENT_ROUND_BUTTON_CLASS } from '../../components/ui/accentButton';
import { cx } from '../../lib/cx';
import { reportActionError } from '../tasks/taskActions';
import { markdownToEditorHtml } from './markdownToHtml';
import { NoteFileNode } from './noteFileNode';

/** 入力が止まってから保存するまでの時間 */
/** これより下へスクロールしたら「先頭へ戻る」を出す（px） */
const SCROLL_TOP_THRESHOLD = 300;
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

/**
 * ノートの本文を、書式つきで編集する（Tiptap）。太字・斜体・下線・取り消し線・文字色・大きさ・箇条書き・引用。
 * 入力が止まったら onSave で HTML を保存する。別のノートを開くときは key を変えて作り直すこと
 */
export default function RichTextEditor({
  initial,
  label,
  onSave,
  onAddFile,
}: {
  initial: string;
  label: string;
  onSave: (body: string) => Promise<unknown>;
  /** 写真・PDF を保存する（渡さなければ、入れるボタンを出さない） */
  onAddFile?: AddFile;
}) {
  // 開いたときの本文だけを使う（あとから本文が変わっても作り直さない）
  const [first] = useState(initial);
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
  return <EditorBody content={content} label={label} onSave={onSave} onAddFile={onAddFile} />;
}

/** 編集画面の本体。content は HTML（はじめの 1 回だけ使う） */
function EditorBody({
  content,
  label,
  onSave,
  onAddFile,
}: {
  content: string;
  label: string;
  onSave: (body: string) => Promise<unknown>;
  onAddFile: AddFile | undefined;
}) {
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  // 保存の関数は描画のたびに変わりうるので、最新のものを覚えておいて使う
  const saveRef = useRef(onSave);
  const addFileRef = useRef(onAddFile);
  useEffect(() => {
    saveRef.current = onSave;
    addFileRef.current = onAddFile;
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
        // 写真・PDF を選んでいるとき（入れた直後もそう）は置き換えず、そのすぐ後ろに入れる
        if (selection instanceof NodeSelection) {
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
    saveRef.current(body).catch((error: unknown) => {
      reportActionError(error, '本文を保存できませんでした。もう一度お試しください');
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
      pendingRef.current = current.isEmpty ? '' : current.getHTML();
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    onBlur: flush,
  });

  // 画面を離れるときも、まだ保存していない入力を保存する
  useEffect(() => flush, [flush]);
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  return (
    // 与えられた高さいっぱいに広げ、本文が長いときは書式のボタンを残したまま本文の中だけをスクロールする
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-line bg-paper-raised">
      <Toolbar editor={editor} onInsertFiles={onAddFile ? insertFiles : undefined} />
      <div
        ref={scrollRef}
        onScroll={(event) => {
          setScrolled(event.currentTarget.scrollTop > SCROLL_TOP_THRESHOLD);
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <EditorContent editor={editor} className="h-full" />
      </div>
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
  );
}

function Toolbar({
  editor,
  onInsertFiles,
}: {
  editor: Editor;
  onInsertFiles: ((files: readonly File[]) => void) | undefined;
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
      size: ([3, 4, 5] as const).find((level) => e.isActive('heading', { level })),
      color: (e.getAttributes('textStyle') as { color?: string | null }).color ?? null,
      align: e.isActive({ textAlign: 'center' })
        ? 'center'
        : e.isActive({ textAlign: 'right' })
          ? 'right'
          : 'left',
    }),
  });

  const size: SizeValue = state.size === undefined ? 'p' : (String(state.size) as SizeValue);

  return (
    <div
      role="toolbar"
      aria-label="書式"
      className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line px-2 py-1.5"
    >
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
      <Separator />
      <MarkButton
        label="太字"
        shortcut="Ctrl+B"
        pressed={state.bold}
        onPress={() => editor.chain().focus().toggleBold().run()}
      >
        <TextB aria-hidden="true" className="size-4" />
      </MarkButton>
      <MarkButton
        label="斜体"
        shortcut="Ctrl+I"
        pressed={state.italic}
        onPress={() => editor.chain().focus().toggleItalic().run()}
      >
        <TextItalic aria-hidden="true" className="size-4" />
      </MarkButton>
      <MarkButton
        label="下線"
        shortcut="Ctrl+U"
        pressed={state.underline}
        onPress={() => editor.chain().focus().toggleUnderline().run()}
      >
        <TextUnderline aria-hidden="true" className="size-4" />
      </MarkButton>
      <MarkButton
        label="取り消し線"
        shortcut="Ctrl+Shift+S"
        pressed={state.strike}
        onPress={() => editor.chain().focus().toggleStrike().run()}
      >
        <TextStrikethrough aria-hidden="true" className="size-4" />
      </MarkButton>
      <ColorButton editor={editor} current={state.color} />
      <Separator />
      <MarkButton
        label="箇条書き"
        shortcut="Ctrl+Shift+8"
        pressed={state.bulletList}
        onPress={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListBullets aria-hidden="true" className="size-4" />
      </MarkButton>
      <MarkButton
        label="番号付きリスト"
        shortcut="Ctrl+Shift+7"
        pressed={state.orderedList}
        onPress={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListNumbers aria-hidden="true" className="size-4" />
      </MarkButton>
      <MarkButton
        label="引用"
        shortcut="Ctrl+Shift+B"
        pressed={state.blockquote}
        onPress={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quotes aria-hidden="true" className="size-4" />
      </MarkButton>
      <Separator />
      <MarkButton
        label="左そろえ"
        shortcut="Ctrl+Shift+L"
        pressed={state.align === 'left'}
        onPress={() => editor.chain().focus().setTextAlign('left').run()}
      >
        <TextAlignLeft aria-hidden="true" className="size-4" />
      </MarkButton>
      <MarkButton
        label="中央そろえ"
        shortcut="Ctrl+Shift+E"
        pressed={state.align === 'center'}
        onPress={() => editor.chain().focus().setTextAlign('center').run()}
      >
        <TextAlignCenter aria-hidden="true" className="size-4" />
      </MarkButton>
      <MarkButton
        label="右そろえ"
        shortcut="Ctrl+Shift+R"
        pressed={state.align === 'right'}
        onPress={() => editor.chain().focus().setTextAlign('right').run()}
      >
        <TextAlignRight aria-hidden="true" className="size-4" />
      </MarkButton>
      {onInsertFiles && (
        <>
          <Separator />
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
        </>
      )}
    </div>
  );
}

function Separator() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />;
}

const TOOL_BUTTON_CLASS =
  'inline-flex size-8 items-center justify-center rounded-md text-sm text-ink transition-colors hover:bg-paper-sunken';

function MarkButton({
  label,
  shortcut,
  pressed,
  onPress,
  children,
}: {
  label: string;
  shortcut?: string;
  pressed: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut === undefined ? label : `${label}（${shortcut}）`}
      // 押しても本文の選択範囲が外れないよう、フォーカスを移さない
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onPress}
      className={cx(TOOL_BUTTON_CLASS, pressed && 'bg-ai-soft text-ai')}
    >
      {children}
    </button>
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
