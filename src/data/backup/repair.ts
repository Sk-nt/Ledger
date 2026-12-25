import { createDefaultStatuses } from '../../domain/defaults';
import { MAX_SUBTASK_DEPTH } from '../../domain/hierarchy';
import { nextOrder, sortByOrder } from '../../domain/order';
import type { ID } from '../../domain/types';
import { createId } from '../../lib/id';
import type { BackupData } from '../repositories';

export interface RepairResult {
  data: BackupData;
  /** 直したところの説明（画面に出す文）。食い違いがなければ空 */
  fixes: string[];
}

interface TreeNode {
  id: ID;
  parentId?: ID | null;
}

/** 親をたどって自分に戻ってくるか */
function isInCycle(node: TreeNode, byId: ReadonlyMap<ID, TreeNode>): boolean {
  const seen = new Set<ID>();
  let current = node.parentId ?? null;
  while (current !== null && !seen.has(current)) {
    if (current === node.id) return true;
    seen.add(current);
    current = byId.get(current)?.parentId ?? null;
  }
  return false;
}

/** 親の数（循環を直したあとに使う） */
function depthIn(node: TreeNode, byId: ReadonlyMap<ID, TreeNode>): number {
  let depth = 0;
  let current = node.parentId ?? null;
  while (current !== null) {
    depth += 1;
    current = byId.get(current)?.parentId ?? null;
  }
  return depth;
}

/**
 * データどうしのつながりの食い違いを直す（2026-12-25。前は 1 件でもあると、ファイル全体を断っていた）。
 * 記録そのものは消さず、なくなった相手を指している所だけを外す。元のデータは変えない
 */
export function repairBackupData(source: BackupData, makeId: () => ID = createId): RepairResult {
  const counts = new Map<string, number>();
  /** text の「#」が件数になる */
  const fix = (text: string) => counts.set(text, (counts.get(text) ?? 0) + 1);

  function unique<T extends { id: ID }>(items: readonly T[]): T[] {
    const byId = new Map<ID, T>();
    for (const item of items) {
      if (byId.has(item.id)) fix('同じ ID が重なっていた # 件は、先にある方だけを残しました');
      else byId.set(item.id, { ...item });
    }
    return [...byId.values()];
  }

  const data: BackupData = {
    tasks: unique(source.tasks),
    statuses: unique(source.statuses),
    tags: unique(source.tags),
    projects: unique(source.projects),
    notes: unique(source.notes),
    noteFolders: unique(source.noteFolders),
    events: unique(source.events),
    calendarSettings: unique(source.calendarSettings),
    calendarLists: unique(source.calendarLists),
    noteFiles: unique(source.noteFiles),
    localNoteFiles: unique(source.localNoteFiles),
    noteTemplates: unique(source.noteTemplates),
  };

  const defaults = createDefaultStatuses(makeId);
  if (data.statuses.length === 0) {
    data.statuses = defaults;
    fix('ステータスがなかったので、はじめの # 組を入れました');
  } else if (!data.statuses.some((status) => status.category === 'done')) {
    const order = nextOrder(data.statuses);
    for (const status of defaults) {
      if (status.category === 'done') data.statuses.push({ ...status, order });
    }
    fix('「完了」のステータスがなかったので、# つ足しました');
  }

  const statuses = sortByOrder(data.statuses);
  const statusIds = new Set(statuses.map((status) => status.id));
  const openStatus =
    statuses.find((status) => status.category === 'todo') ??
    statuses.find((status) => status.category !== 'done');
  const doneStatus = statuses.find((status) => status.category === 'done');
  const tagIds = new Set(data.tags.map((tag) => tag.id));
  const projectIds = new Set(data.projects.map((project) => project.id));
  const tasks = new Map(data.tasks.map((task) => [task.id, task]));

  for (const task of data.tasks) {
    if (!statusIds.has(task.statusId)) {
      const substitute = (task.completedAt === null ? openStatus : doneStatus) ?? statuses[0];
      if (substitute) task.statusId = substitute.id;
      fix('ステータスがなくなっていたタスク # 件を、未着手か完了にしました');
    }
    if (task.tagIds.some((id) => !tagIds.has(id))) {
      task.tagIds = task.tagIds.filter((id) => tagIds.has(id));
      fix('タスク # 件から、なくなっていたタグを外しました');
    }
    if (task.projectId !== null && !projectIds.has(task.projectId)) {
      task.projectId = null;
      fix('プロジェクトがなくなっていたタスク # 件を、プロジェクトなしにしました');
    }
    if (task.parentId !== null && !tasks.has(task.parentId)) {
      task.parentId = null;
      fix('親のタスクがなくなっていたサブタスク # 件を、ふつうのタスクにしました');
    }
  }
  for (const task of data.tasks) {
    if (!isInCycle(task, tasks)) continue;
    task.parentId = null;
    fix('互いに親になっていたタスク # 件を、親から外しました');
  }
  for (const task of data.tasks) {
    if (depthIn(task, tasks) <= MAX_SUBTASK_DEPTH) continue;
    while (task.parentId !== null && depthIn(task, tasks) > MAX_SUBTASK_DEPTH) {
      task.parentId = tasks.get(task.parentId)?.parentId ?? null;
    }
    fix('階層が深すぎたサブタスク # 件を、上の階層に移しました');
  }

  const folders = new Map(data.noteFolders.map((folder) => [folder.id, folder]));
  for (const folder of data.noteFolders) {
    const lost = folder.parentId !== null && !folders.has(folder.parentId);
    if (!lost && !isInCycle(folder, folders)) continue;
    folder.parentId = null;
    fix('親のフォルダがたどれなかったフォルダ # 件を、いちばん上に出しました');
  }
  const noteIds = new Set(data.notes.map((note) => note.id));
  for (const note of data.notes) {
    if (note.folderId !== null && !folders.has(note.folderId)) {
      note.folderId = null;
      fix('フォルダがなくなっていたノート # 件を、フォルダなしにしました');
    }
    if (note.parentId != null && !noteIds.has(note.parentId)) {
      note.parentId = null;
      fix('親のノートがなくなっていたページ # 件を、ふつうのノートにしました');
    }
    if (note.conflictOf != null && !noteIds.has(note.conflictOf)) {
      note.conflictOf = null;
      fix('元のノートがなくなっていた控え # 件を、ふつうのノートにしました');
    }
  }

  return { data, fixes: [...counts].map(([text, count]) => text.replace('#', String(count))) };
}
