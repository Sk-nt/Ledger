import * as Popover from '@radix-ui/react-popover';
import { useRef } from 'react';
import type { DateOnly, Task } from '../../domain/types';
import { captureCardId, type OrganizeActions } from './captureActions';
import { CaptureOrganizePanel } from './CaptureOrganizePanel';
import { ORGANIZE_POPOVER_CLASS } from './organizePopover';

/** 右クリックした場所と、操作するカード */
export interface CaptureMenuTarget {
  /** 右クリックした場所（大きさのない四角） */
  point: { getBoundingClientRect: () => DOMRect };
  /** 右クリックしたカード（閉じたとき、フォーカスを戻す） */
  task: Task;
  /** 操作するカード。選んだ中の 1 枚を右クリックしたら、選んだものすべて */
  tasks: readonly Task[];
}

/**
 * Inbox のカードの右クリックで、マウスの位置に出す面（2026-12-24 の依頼）。
 * 中身はカードの「…」と同じで、1 枚のときは編集も選べる。複数選んでいるときは、まとめて整理する
 */
export function CaptureContextMenu({
  target,
  today,
  actions,
  onEdit,
  onClose,
  onDone,
}: {
  target: CaptureMenuTarget;
  today: DateOnly;
  actions: OrganizeActions;
  onEdit: () => void;
  onClose: () => void;
  /** 選び終わって、入力欄へ戻るとき */
  onDone: () => void;
}) {
  /** 閉じたあとのフォーカス：入力欄へ（整理した）・そのまま（編集の窓を開く、外を押した）・カードへ（Esc） */
  const afterCloseRef = useRef<'input' | 'keep' | 'card'>('card');
  const count = target.tasks.length;
  const many = count > 1;

  return (
    <Popover.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Popover.Anchor virtualRef={{ current: target.point }} />
      <Popover.Portal>
        <Popover.Content
          data-capture-menu
          aria-label={
            many ? `選んだ ${String(count)} 件を整理する` : `「${target.task.title}」を整理する`
          }
          align="start"
          sideOffset={2}
          collisionPadding={8}
          onInteractOutside={() => {
            afterCloseRef.current = 'keep';
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (afterCloseRef.current === 'input') onDone();
            else if (afterCloseRef.current === 'card') {
              document.getElementById(captureCardId(target.task.id))?.focus();
            }
          }}
          className={ORGANIZE_POPOVER_CLASS}
        >
          <CaptureOrganizePanel
            heading={many ? `選んだ ${String(count)} 件を、いつやりますか？` : undefined}
            today={today}
            actions={actions}
            onEdit={
              many
                ? undefined
                : () => {
                    afterCloseRef.current = 'keep';
                    onEdit();
                  }
            }
            onChoose={(run) => {
              afterCloseRef.current = 'input';
              onClose();
              run();
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
