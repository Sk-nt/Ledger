import type { ReactNode } from 'react';
import { CaretDownIcon as CaretDown, PlusIcon as Plus } from '../icons';
import { Button } from './Button';

/**
 * 白い面に「名前と追加のボタン」を載せた欄（2026-12-21 の依頼）。
 * 予定の「ほかの日にも作成」と同じ形で、タスクのサブタスク・関連ノートにも使う
 */
// space-y だと、最後に隠れた行（読み上げ用）があるときに上の行の下に余白が付き、
// 名前とボタンが上に寄って見える。flex の gap なら隠れた行は場所を取らない（2026-12-22）
export const ADD_CARD_CLASS = 'flex flex-col gap-1.5 rounded-xl bg-paper-raised px-3 py-2';

/** 面の上の行：左に名前、右に「＋ 〜を追加」（開いているときは「閉じる」） */
export function AddCardHeader({
  heading,
  open,
  onToggle,
  controls,
  addLabel,
  closeLabel = '閉じる',
  readOnly = false,
}: {
  heading: ReactNode;
  open: boolean;
  onToggle: () => void;
  /** 開いて出す欄の id */
  controls: string;
  addLabel: string;
  closeLabel?: string;
  /** 見るだけの表示（ボタンを出さない） */
  readOnly?: boolean;
}) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-2">
      {heading}
      {!readOnly && (
        <Button
          variant="ghost"
          aria-expanded={open}
          aria-controls={controls}
          onClick={onToggle}
          className="px-2"
        >
          {open ? (
            <CaretDown aria-hidden="true" className="size-4 rotate-180" />
          ) : (
            <Plus aria-hidden="true" className="size-4" />
          )}
          {open ? closeLabel : addLabel}
        </Button>
      )}
    </div>
  );
}
