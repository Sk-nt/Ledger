import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TOAST_DURATION_MS,
  MAX_TOASTS,
  createToastStore,
  showToast,
  showUndoToast,
  toastStore,
  undoLatest,
} from './toastStore';

function setup() {
  let counter = 0;
  return createToastStore(() => {
    counter += 1;
    return `toast-${String(counter)}`;
  });
}

describe('toastStore', () => {
  it('表示すると既定値つきで追加され、ID が返る', () => {
    const store = setup();
    const id = store.getState().show({ message: '保存しました' });
    expect(store.getState().toasts).toEqual([
      {
        id,
        message: '保存しました',
        tone: 'info',
        action: null,
        durationMs: DEFAULT_TOAST_DURATION_MS,
      },
    ]);
  });

  it('閉じると消える', () => {
    const store = setup();
    const first = store.getState().show({ message: '1' });
    store.getState().show({ message: '2' });
    store.getState().dismiss(first);
    expect(store.getState().toasts.map((t) => t.message)).toEqual(['2']);
  });

  it(`同時に表示するのは ${String(MAX_TOASTS)} 件まで（古いものから消える）`, () => {
    const store = setup();
    for (let i = 1; i <= MAX_TOASTS + 2; i += 1) {
      store.getState().show({ message: String(i) });
    }
    expect(store.getState().toasts.map((t) => t.message)).toEqual(['3', '4', '5']);
  });

  it('すべて消せる', () => {
    const store = setup();
    store.getState().show({ message: '1' });
    store.getState().clear();
    expect(store.getState().toasts).toEqual([]);
  });
});

describe('undoLatest', () => {
  it('出ている「元に戻す」を、新しいものから 1 つずつ押す', () => {
    toastStore.getState().clear();
    const undone: string[] = [];
    showUndoToast('古い操作', () => {
      undone.push('古い');
    });
    showUndoToast('新しい操作', () => {
      undone.push('新しい');
    });
    showToast({ message: 'ただの知らせ' });
    expect(undoLatest()).toBe(true);
    expect(undone).toEqual(['新しい']);
    expect(undoLatest()).toBe(true);
    expect(undone).toEqual(['新しい', '古い']);
    expect(undoLatest()).toBe(false);
    expect(toastStore.getState().toasts.map((toast) => toast.message)).toEqual(['ただの知らせ']);
  });
});
