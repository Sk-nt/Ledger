import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { ID } from '../domain/types';

/** 開いているタスクを URL（?task=ID）に残す。リロードしても同じタスクが開いたままになる */
export const TASK_PARAM = 'task';

/** タスクの詳細を、見るだけの表示と編集のどちらで開くか */
export type TaskOpenMode = 'view' | 'edit';

/** 編集で開くように頼まれたタスク（ダブルクリック。2026-12-21 の依頼）。開いた小窓が読んで消す */
const editRequest = createStore<{ id: ID | null }>()(() => ({ id: null }));

/** このタスクを編集で見せるように頼まれているか（見るだけの表示で開いたあとに頼まれることもある） */
export function useEditRequested(id: ID): boolean {
  return useStore(editRequest, (state) => state.id === id);
}

/** 編集で見せる頼みを消す（小窓が編集になったあと） */
export function clearEditRequest(): void {
  editRequest.setState({ id: null });
}

/** このタスクの小窓が、もう開いているか（HashRouter なので、? のあとも # の中にある） */
function isTaskOpen(id: ID): boolean {
  const query = window.location.hash.split('?')[1] ?? '';
  return new URLSearchParams(query).get(TASK_PARAM) === id;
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
      editRequest.setState({ id: mode === 'edit' ? id : null });
      // ダブルクリックの 2 回目：1 回目で開いた小窓を編集に切り替えるだけにする（履歴を 2 つ積まない）
      if (isTaskOpen(id)) return;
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
