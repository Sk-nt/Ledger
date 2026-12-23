import { openQuickAdd } from '../../state/quickAddStore';
import { usePlainShortcut } from '../shortcuts/usePlainShortcut';

function open(): void {
  openQuickAdd();
}

/** 入力欄の外で Q キーを押すと、クイック追加を開く（ほかのダイアログが開いているときは除く） */
export function useQuickAddShortcut(): void {
  usePlainShortcut('q', open);
}
