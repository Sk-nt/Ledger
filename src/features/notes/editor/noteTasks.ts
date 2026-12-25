import { TaskItem } from '@tiptap/extension-list';
import { Fragment, Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { Extension, type Editor } from '@tiptap/react';
import type { ID } from '../../../domain/types';

/** 行の右に出す札（タスクの今の様子。タスクの側から読む） */
export interface TaskChip {
  /** 「タスク・1/8(金)」 */
  label: string;
  done: boolean;
}
/** タスクの札。消したタスクなら null（札を出さない） */
export type ChipOf = (taskId: ID) => TaskChip | null;

/**
 * チェックボックスの行（2026-12-25 の依頼：宿題をそのままタスクに）。
 * 行には、どのタスクにしたかだけを残す（data-task-id）。Enter で分けた次の行には写さない
 */
export const NoteTaskItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      taskId: {
        default: null,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-task-id'),
        renderHTML: (attributes: Record<string, unknown>) =>
          typeof attributes.taskId === 'string' ? { 'data-task-id': attributes.taskId } : {},
      },
    };
  },
});

/** 行の文字（字下げした下の行は含まない） */
function lineText(item: ProseMirrorNode): string {
  const line = item.firstChild;
  if (!line) return '';
  return line.textBetween(0, line.content.size, undefined, (leaf) =>
    leaf.type.name === 'hardBreak' ? '\n' : '',
  );
}

interface NoteTasksState {
  chipOf: ChipOf;
  decorations: DecorationSet;
}

interface NoteTasksHandlers {
  /** 行（本文の中の位置）をタスクにする */
  onCreate: (positions: number[]) => void;
  onOpen: (taskId: ID) => void;
}

const tasksKey = new PluginKey<NoteTasksState>('noteTasks');

/** 本文ごとの、ボタンと札を押したときの動き */
const handlersOf = new WeakMap<EditorView, NoteTasksHandlers>();

/** ボタンと札を押したときの動きをつなぐ */
export function connectNoteTasks(editor: Editor, handlers: NoteTasksHandlers): void {
  handlersOf.set(editor.view, handlers);
}

/** 本文から消えた行のタスク。切り取って貼り付けた行には、札が付いていくようにする */
const removedIds = new Set<ID>();

/** 本文の中の、タスクにした行（タスクの ID → 行の文字） */
function taskLines(doc: ProseMirrorNode): Map<ID, string> {
  const lines = new Map<ID, string>();
  doc.descendants((node) => {
    const { taskId } = node.attrs as { taskId?: ID | null };
    if (node.type.name === 'taskItem' && taskId != null) lines.set(taskId, lineText(node));
    return !node.isTextblock;
  });
  return lines;
}

/** 貼り付ける中身の行から、keep に当たらないタスクの印を外す */
function dropTaskIds(content: Fragment, keep: (taskId: ID) => boolean): Fragment {
  return Fragment.fromArray(
    content.content.map((node) => {
      if (node.isLeaf || node.isTextblock) return node;
      const inner = dropTaskIds(node.content, keep);
      const { taskId } = node.attrs as { taskId?: ID | null };
      return node.type.name === 'taskItem' && taskId != null && !keep(taskId)
        ? node.type.create({ ...node.attrs, taskId: null }, inner, node.marks)
        : node.copy(inner);
    }),
  );
}

const ICON_PATHS = ['M21.801 10A10 10 0 1 1 17 3.335', 'm9 11 3 3L22 4'];

/** 本文の中に置くボタン（アイコンと文字）。押しても、本文のカーソルは動かさない */
function createButton(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICON_PATHS) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  const label = document.createElement('span');
  label.textContent = text;
  button.append(svg, label);
  button.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  button.addEventListener('click', onClick);
  return button;
}

/** まだタスクにしていない、済んでいない行の位置（字下げした下の行も含む） */
function openLines(list: ProseMirrorNode, listPos: number, chipOf: ChipOf): number[] {
  const positions: number[] = [];
  list.descendants((node, offset) => {
    if (node.type.name === 'taskItem' && canCreate(node, chipOf)) {
      positions.push(listPos + 1 + offset);
    }
    return !node.isTextblock;
  });
  return positions;
}

function canCreate(item: ProseMirrorNode, chipOf: ChipOf): boolean {
  const { taskId, checked } = item.attrs as { taskId: string | null; checked: boolean };
  return !checked && lineText(item).trim() !== '' && (taskId === null || chipOf(taskId) === null);
}

function decorate(doc: ProseMirrorNode, chipOf: ChipOf): DecorationSet {
  const decorations: Decoration[] = [];
  const widget = (
    pos: number,
    key: string,
    toDOM: (view: EditorView, getPos: () => number | undefined) => HTMLElement,
  ) => {
    decorations.push(
      Decoration.widget(pos, toDOM, {
        key,
        side: -1,
        ignoreSelection: true,
        // 押した操作は、本文の側では受けない
        stopEvent: () => true,
      }),
    );
  };

  doc.descendants((node, pos, parent) => {
    if (node.type.name === 'taskList' && parent?.type.name !== 'taskItem') {
      const count = openLines(node, pos, chipOf).length;
      if (count >= 2) {
        widget(pos, `all-${String(count)}`, (view, getPos) => {
          const row = document.createElement('div');
          row.className = 'note-tasks-all';
          row.contentEditable = 'false';
          row.append(
            createButton('note-tasks-button', `${String(count)} 件ともタスクにする`, () => {
              const at = getPos();
              // 押した時点の行を数え直す（表示のあとに本文が変わっていても、ずれないように）
              if (at !== undefined) handlersOf.get(view)?.onCreate([at]);
            }),
          );
          return row;
        });
      }
    }
    if (node.type.name === 'taskItem') {
      const { taskId } = node.attrs as { taskId: string | null };
      const chip = taskId === null ? null : chipOf(taskId);
      const name = lineText(node).trim();
      if (taskId !== null && chip !== null) {
        const key = `chip-${taskId}-${chip.label}-${name}`;
        widget(pos + 1, key, (view) => {
          const button = createButton(
            chip.done ? 'note-task note-task-chip is-done' : 'note-task note-task-chip',
            chip.label,
            () => {
              handlersOf.get(view)?.onOpen(taskId);
            },
          );
          button.contentEditable = 'false';
          button.title = 'タスクを開く';
          button.setAttribute('aria-label', `${chip.label}「${name}」を開く`);
          return button;
        });
      } else if (canCreate(node, chipOf)) {
        widget(pos + 1, `create-${name}`, (view, getPos) => {
          const button = createButton('note-task note-task-create', 'タスクにする', () => {
            const at = getPos();
            if (at !== undefined) handlersOf.get(view)?.onCreate([at - 1]);
          });
          button.contentEditable = 'false';
          button.title = 'タスクにする';
          button.setAttribute('aria-label', `「${name}」をタスクにする`);
          return button;
        });
      }
    }
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, decorations);
}

/**
 * チェックボックスの行の右に、「タスクにする」か、タスクの札を出す（2026-12-25）。
 * どちらも飾りなので、本文には入らない（コピーやテンプレートにも付いていかない）
 */
export const NoteTasks = Extension.create({
  name: 'noteTasks',
  addProseMirrorPlugins() {
    // この本文の中で、行をドラッグして移している間だけ true
    let moving = false;
    return [
      new Plugin<NoteTasksState>({
        key: tasksKey,
        state: {
          init: (_config, { doc }) => {
            const chipOf: ChipOf = () => null;
            return { chipOf, decorations: decorate(doc, chipOf) };
          },
          apply(tr, previous) {
            const next = tr.getMeta(tasksKey) as ChipOf | undefined;
            if (next === undefined && !tr.docChanged) return previous;
            const chipOf = next ?? previous.chipOf;
            // 日本語の変換中は作り直さない（行の近くの表示が変わると、変換が途切れることがある）
            if (next === undefined && tr.getMeta('composition') !== undefined) {
              return { chipOf, decorations: previous.decorations.map(tr.mapping, tr.doc) };
            }
            return { chipOf, decorations: decorate(tr.doc, chipOf) };
          },
        },
        appendTransaction: (transactions, oldState, newState) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const before = taskLines(oldState.doc);
          const after = taskLines(newState.doc);
          for (const id of before.keys()) if (!after.has(id)) removedIds.add(id);
          if (after.size === 0) return null;
          const seen = new Set<ID>();
          const { tr } = newState;
          const mark = (node: ProseMirrorNode, pos: number, taskId: ID | null) => {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, taskId });
          };
          newState.doc.descendants((node, pos, parent, index) => {
            const { taskId } = node.attrs as { taskId?: ID | null };
            if (node.type.name === 'taskItem' && taskId != null) {
              const next = parent?.maybeChild(index + 1) ?? null;
              if (seen.has(taskId)) {
                // 1 つのタスクの札は、1 行だけに出す
                mark(node, pos, null);
              } else if (
                lineText(node) === '' &&
                next?.type.name === 'taskItem' &&
                next.attrs.taskId === null &&
                lineText(next) !== '' &&
                lineText(next) === before.get(taskId)
              ) {
                // 行の頭で Enter を押したとき：印は空になった行ではなく、文字のある行に付ける
                mark(node, pos, null);
                mark(next, pos + node.nodeSize, taskId);
              }
              seen.add(taskId);
            }
            return !node.isTextblock;
          });
          return tr.docChanged ? tr : null;
        },
        props: {
          // コピーした行には印を写さない。切り取った行と、ドラッグで移した行には付いていく
          transformPasted: (slice, view) => {
            const present = taskLines(view.state.doc);
            const content = dropTaskIds(
              slice.content,
              (id) => moving || (!present.has(id) && removedIds.delete(id)),
            );
            return new Slice(content, slice.openStart, slice.openEnd);
          },
          decorations: (state) => tasksKey.getState(state)?.decorations,
          handleDOMEvents: {
            drop: (view, event) => {
              // Ctrl（Mac は Option）を押しながらなら、移すのではなくコピー
              moving = view.dragging !== null && !event.ctrlKey && !event.altKey;
              window.setTimeout(() => {
                moving = false;
              }, 0);
              return false;
            },
            compositionend: (view) => {
              // 変換を確定した文字が本文に入ってから作り直す
              window.setTimeout(() => {
                // 続けて次の変換が始まっていれば、それが終わってから
                if (view.isDestroyed || view.composing) return;
                const state = tasksKey.getState(view.state);
                if (state) view.dispatch(view.state.tr.setMeta(tasksKey, state.chipOf));
              }, 50);
              return false;
            },
          },
        },
      }),
    ];
  },
});

/** タスクが変わったとき（完了・期日・削除）に、札を今の様子にする */
export function setTaskChips(editor: Editor, chipOf: ChipOf): void {
  editor.view.dispatch(editor.state.tr.setMeta(tasksKey, chipOf));
}

/** 押した位置（行、またはリスト全体）から、タスクにする行を集める */
function linesAt(editor: Editor, positions: readonly number[]): { pos: number; text: string }[] {
  const { doc } = editor.state;
  const chipOf = tasksKey.getState(editor.state)?.chipOf ?? (() => null);
  return positions
    .flatMap((pos) => {
      const node = doc.nodeAt(pos);
      return node?.type.name === 'taskList' ? openLines(node, pos, chipOf) : [pos];
    })
    .flatMap((pos) => {
      const node = doc.nodeAt(pos);
      return node?.type.name === 'taskItem' ? [{ pos, text: lineText(node) }] : [];
    });
}

/** タスクを作っている途中の本文（続けて押しても、二重に作らない） */
const creating = new WeakSet<Editor>();

/**
 * 行をタスクにして、どのタスクかを行に残す。create は、行の文字と同じ順に ID を返す（作れなかったものは null）。
 * 作っている間に本文が変わっても、同じ行に付ける
 */
export async function createTasksFromLines(
  editor: Editor,
  positions: readonly number[],
  create: (texts: string[]) => Promise<(ID | null)[]>,
): Promise<void> {
  const lines = linesAt(editor, positions);
  const [first] = lines;
  if (first === undefined || creating.has(editor)) return;
  creating.add(editor);
  // マウスで押したときは、ボタンにフォーカスが移らない（createButton）
  const byKeyboard = document.activeElement?.closest('.note-task, .note-tasks-button') != null;
  const mapping = new Mapping();
  const follow = ({ transaction }: { transaction: { mapping: Mapping } }) => {
    mapping.appendMapping(transaction.mapping);
  };
  editor.on('transaction', follow);
  let ids: (ID | null)[];
  try {
    ids = await create(lines.map((line) => line.text));
  } finally {
    editor.off('transaction', follow);
    creating.delete(editor);
  }
  if (editor.isDestroyed) return;
  // 本文の「1 つ戻す」では外れないようにする（タスクは残るので、札だけ消えると分からなくなる）
  const { tr } = editor.state;
  tr.setMeta('addToHistory', false);
  lines.forEach(({ pos }, index) => {
    const id = ids[index] ?? null;
    const at = mapping.mapResult(pos);
    const node = at.deleted ? null : tr.doc.nodeAt(at.pos);
    if (id === null || node?.type.name !== 'taskItem') return;
    tr.setNodeMarkup(at.pos, undefined, { ...node.attrs, taskId: id });
  });
  if (tr.docChanged) editor.view.dispatch(tr);
  // 押したボタンは消えるので、キーボードの人は、その行の文字の終わりへ移す
  if (byKeyboard) editor.commands.focus(mapping.map(first.pos) + 2 + first.text.length);
}
