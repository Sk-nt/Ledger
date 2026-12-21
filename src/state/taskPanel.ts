import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import type { ID } from '../domain/types';

/** 開いているタスクを URL（?task=ID）に残す。リロードしても同じタスクが開いたままになる */
export const TASK_PARAM = 'task';

/** タスクの詳細を、見るだけの表示と編集のどちらで開くか */
export type TaskOpenMode = 'view' | 'edit';

/** 編集で開くように頼まれたタスク（ダブルクリック。2026-12-21 の依頼）。開いた小窓が読んで消す */
let editRequestId: ID | null = null;

/** このタスクを編集で開くように頼まれているか */
export function wantsEditOnOpen(id: ID): boolean {
  return editRequestId === id;
}

/** 編集で開く頼みを消す（小窓が開いたあと） */
export function clearEditRequest(): void {
  editRequestId = null;
}

/** パネルを開いた要素。閉じたときにフォーカスを戻すために控えておく */
let opener: { taskId: ID; element: HTMLElement | null } | null = null;

/**
 * パネルを開いた要素にフォーカスを戻す。戻せたら true。
 * 一覧が描き直されて元の要素がなくなっていたら、同じタスクの「開く」ボタン（data-task-opener）を探す
 */
export function restorePanelFocus(): boolean {
  const saved = opener;
  opener = null;
  if (!saved) return false;
  const target = saved.element?.isConnected
    ? saved.element
    : document.querySelector<HTMLElement>(`[data-task-opener="${CSS.escape(saved.taskId)}"]`);
  if (!target) return false;
  target.focus();
  return true;
}

export interface TaskPanelControls {
  openTaskId: string | null;
  openTask: (id: ID, mode?: TaskOpenMode) => void;
  closeTask: () => void;
}

export function useTaskPanel(): TaskPanelControls {
  const [params, setParams] = useSearchParams();
  const openTaskId = params.get(TASK_PARAM);

  // 開くときは履歴に積む（ブラウザの「戻る」で閉じられる）
  const openTask = useCallback(
    (id: ID, mode: TaskOpenMode = 'view') => {
      editRequestId = mode === 'edit' ? id : null;
      const active = document.activeElement;
      opener = { taskId: id, element: active instanceof HTMLElement ? active : null };
      setParams((previous) => {
        const next = new URLSearchParams(previous);
        next.set(TASK_PARAM, id);
        return next;
      });
    },
    [setParams],
  );

  // 閉じるときは履歴を置き換える（「戻る」でまた開いてしまわないように）
  const closeTask = useCallback(() => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete(TASK_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [setParams]);

  return { openTaskId, openTask, closeTask };
}
