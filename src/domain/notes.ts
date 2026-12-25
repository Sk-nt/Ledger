import { sortByOrder } from './order';
import type { ID, Note, NoteFolder, Task } from './types';

/** 一覧や見出しに出すノートの名前（タイトルが空なら「無題のノート」） */
export function noteTitle(note: Note): string {
  return note.title.trim() === '' ? '無題のノート' : note.title;
}

/** そのフォルダの中にある、すべてのフォルダの ID（孫以下も含む。自分は含まない） */
export function folderDescendantIds(id: ID, folders: readonly NoteFolder[]): ID[] {
  const result: ID[] = [];
  const queue = [id];
  const seen = new Set<ID>([id]);
  while (queue.length > 0) {
    const current = queue.shift();
    for (const folder of folders) {
      if (folder.parentId === current && !seen.has(folder.id)) {
        seen.add(folder.id);
        result.push(folder.id);
        queue.push(folder.id);
      }
    }
  }
  return result;
}

/** 最上位からそのフォルダまでのフォルダ（パンくずに使う）。見つからなければ空 */
export function folderPath(id: ID, folders: readonly NoteFolder[]): NoteFolder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: NoteFolder[] = [];
  const seen = new Set<ID>();
  let current = byId.get(id);
  while (current !== undefined && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return path;
}

/** すぐ下のフォルダ（並び順）。parentId が null なら最上位のフォルダ */
export function childFolders(parentId: ID | null, folders: readonly NoteFolder[]): NoteFolder[] {
  return sortByOrder(folders.filter((folder) => folder.parentId === parentId));
}

/** ピン留めしたノートが先、その中は更新が新しい順 */
export function sortNotes(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => {
    const pinned = Number(b.pinned === true) - Number(a.pinned === true);
    if (pinned !== 0) return pinned;
    return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0;
  });
}

/** そのタスクを紐づけたノート（更新が新しい順） */
export function notesForTask(notes: readonly Note[], taskId: ID): Note[] {
  return sortNotes(notes.filter((note) => note.taskIds.includes(taskId)));
}

/**
 * 繰り返しのタスクの、前の回に紐づけたノート（2026-12-25）。いちばん近い、ノートのある回のもの。
 * ノートの側は書き換えず、次回分に残っている「元の回の ID」をたどって見つける
 */
export function notesOfPreviousRun(
  notes: readonly Note[],
  tasks: readonly Pick<Task, 'id' | 'recurrenceSourceId'>[],
  task: Pick<Task, 'id' | 'recurrenceSourceId'>,
): Note[] {
  const sources = new Map(tasks.map((item) => [item.id, item.recurrenceSourceId]));
  const seen = new Set([task.id]);
  let source = task.recurrenceSourceId;
  while (source !== null && !seen.has(source)) {
    const found = notesForTask(notes, source).filter((note) => !note.taskIds.includes(task.id));
    if (found.length > 0) return found;
    seen.add(source);
    source = sources.get(source) ?? null;
  }
  return [];
}

/**
 * ノートの本文が HTML か（書式つきの編集画面で保存したもの）。
 * それより前に Markdown で書いた本文は、開いて書き直すまで Markdown のまま残っている
 */
export function isHtmlBody(body: string): boolean {
  return body.trimStart().startsWith('<');
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

/** 本文の文字だけ（検索と一覧の書き出しに使う）。HTML ならタグを、Markdown なら記号を軽く落とす */
export function noteBodyText(body: string): string {
  const text = isHtmlBody(body)
    ? body
        .replace(/<[^>]*>/g, ' ')
        .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    : body.replace(/[#>*_`[\]~-]+/g, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

/** フォルダ選びの候補に出す名前（上の階層から「 / 」でつなぐ） */
export function folderLabel(id: ID, folders: readonly NoteFolder[]): string {
  return folderPath(id, folders)
    .map((folder) => folder.name)
    .join(' / ');
}

/** ページ（親のノートの中に作ったもの）か */
export function isPage(note: Pick<Note, 'parentId'>): boolean {
  return note.parentId != null;
}

/** ページを除いた、ふつうのノート（一覧・フォルダ・件数に出すもの） */
export function topLevelNotes(notes: readonly Note[]): Note[] {
  return notes.filter((note) => !isPage(note));
}

/** そのノートのページ（作った順） */
export function pagesOf(rootId: ID, notes: readonly Note[]): Note[] {
  return notes
    .filter((note) => note.parentId === rootId)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
}

/** ページを開いているときは親のノート、ふつうのノートならそれ自身（見つからなければ undefined） */
export function rootNoteOf(note: Note, notes: readonly Note[]): Note | undefined {
  if (note.parentId == null) return note;
  return notes.find((other) => other.id === note.parentId);
}

/**
 * 本文から、どのタスクにした行かの印を外す（複製やテンプレートに、前のタスクの札が付かないように）
 */
export function withoutTaskIds(body: string): string {
  return body.replace(/ data-task-id="[^"]*"/g, '');
}
