import { afterEach, describe, expect, it } from 'vitest';
import { reportNoteConflict } from './syncConflicts';
import { toastStore } from './toastStore';

afterEach(() => {
  toastStore.getState().clear();
});

describe('reportNoteConflict', () => {
  it('ノートの名前と「控えを開く」を出す。題名がなければ「無題のノート」', () => {
    reportNoteConflict({ id: 'n1', title: '議事録' }, 'c1');
    reportNoteConflict({ id: 'n2', title: ' ' }, 'c2');
    const { toasts } = toastStore.getState();
    expect(toasts.map((toast) => toast.message)).toEqual([
      '「議事録」を 2 台で直していました。もう一方は控えのノートに残しました',
      '「無題のノート」を 2 台で直していました。もう一方は控えのノートに残しました',
    ]);
    expect(toasts[0]?.action?.label).toBe('控えを開く');
  });
});
