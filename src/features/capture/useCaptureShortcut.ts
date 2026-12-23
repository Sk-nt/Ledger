import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { usePlainShortcut } from '../shortcuts/usePlainShortcut';

/** 入力欄の外で W キーを押すと、Inbox の画面を開く（ほかのダイアログが開いているときは除く） */
export function useCaptureShortcut(): void {
  const navigate = useNavigate();
  const open = useCallback(() => {
    void navigate('/inbox');
  }, [navigate]);
  usePlainShortcut('w', open);
}
