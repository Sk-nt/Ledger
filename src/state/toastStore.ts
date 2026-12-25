import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { createId as defaultCreateId, type ID } from '../lib/id';

/** 削除の「元に戻す」トーストを表示しておく時間 */
export const UNDO_TOAST_DURATION_MS = 8000;
export const DEFAULT_TOAST_DURATION_MS = 5000;
/** 同時に表示するトーストの上限。超えたら古いものから消す */
export const MAX_TOASTS = 3;
const UNDO_LABEL = '元に戻す';

export interface ToastAction {
  label: string;
  onAction: () => void | Promise<void>;
}

export type ToastTone = 'info' | 'error';

export interface Toast {
  id: ID;
  message: string;
  tone: ToastTone;
  action: ToastAction | null;
  durationMs: number;
}

export interface ShowToastInput {
  message: string;
  tone?: ToastTone;
  action?: ToastAction | null;
  durationMs?: number;
}

export interface ToastState {
  toasts: Toast[];
  show: (input: ShowToastInput) => ID;
  dismiss: (id: ID) => void;
  clear: () => void;
}

export function createToastStore(createId: () => ID = defaultCreateId) {
  return createStore<ToastState>()((set) => ({
    toasts: [],
    show: (input) => {
      const toast: Toast = {
        id: createId(),
        message: input.message,
        tone: input.tone ?? 'info',
        action: input.action ?? null,
        durationMs: input.durationMs ?? DEFAULT_TOAST_DURATION_MS,
      };
      set((state) => ({ toasts: [...state.toasts, toast].slice(-MAX_TOASTS) }));
      return toast.id;
    },
    dismiss: (id) => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    },
    clear: () => {
      set({ toasts: [] });
    },
  }));
}

/** アプリ全体で 1 つのトースト置き場 */
export const toastStore = createToastStore();

export function useToasts(): Toast[] {
  return useStore(toastStore, (state) => state.toasts);
}

export function showToast(input: ShowToastInput): ID {
  return toastStore.getState().show(input);
}

export function dismissToast(id: ID): void {
  toastStore.getState().dismiss(id);
}

/** 知らせのボタンを押したときの動き。知らせを消してから行い、失敗したら知らせる */
export function runToastAction(toast: Toast): void {
  const { action } = toast;
  if (!action) return;
  dismissToast(toast.id);
  // 途中で投げても、待っている間に失敗しても、同じように知らせる
  void (async () => {
    try {
      await action.onAction();
    } catch (error: unknown) {
      console.error(error);
      showToast({ message: '操作に失敗しました。もう一度お試しください', tone: 'error' });
    }
  })();
}

/** 出ている知らせのうち、いちばん新しい「元に戻す」を押す。なければ false（Ctrl＋Z） */
export function undoLatest(): boolean {
  const toast = toastStore.getState().toasts.findLast((item) => item.action?.label === UNDO_LABEL);
  if (!toast) return false;
  runToastAction(toast);
  return true;
}

/** 「元に戻す」ボタン付きのトーストを出す（削除の直後などに使う） */
export function showUndoToast(message: string, undo: () => void | Promise<void>): ID {
  return showToast({
    message,
    action: { label: UNDO_LABEL, onAction: undo },
    durationMs: UNDO_TOAST_DURATION_MS,
  });
}
