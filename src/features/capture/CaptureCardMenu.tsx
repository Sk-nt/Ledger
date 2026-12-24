import * as Popover from '@radix-ui/react-popover';
import { useRef, useState } from 'react';
import { EllipsisIcon as Ellipsis } from '../../components/icons';
import type { DateOnly } from '../../domain/types';
import type { OrganizeActions } from './captureActions';
import { CaptureOrganizePanel } from './CaptureOrganizePanel';
import { ORGANIZE_POPOVER_CLASS } from './organizePopover';

/** カードの右上の「…」。押すと、整理する面を出す（2026-12-23 の依頼） */
export function CaptureCardMenu({
  title,
  today,
  actions,
  onDone,
}: {
  title: string;
  today: DateOnly;
  actions: OrganizeActions;
  /** 選び終わって、入力欄へ戻るとき */
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const chosenRef = useRef(false);

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        chosenRef.current = false;
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`「${title}」を整理する`}
          title="整理する"
          className="relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-paper-sunken hover:text-ink data-[state=open]:bg-paper-sunken data-[state=open]:text-ink"
        >
          <Ellipsis aria-hidden="true" className="size-5" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={`「${title}」を整理する`}
          align="end"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            // 選ぶとカードごと消えるので、「…」ではなく入力欄へ戻る
            if (!chosenRef.current) return;
            event.preventDefault();
            onDone();
          }}
          className={ORGANIZE_POPOVER_CLASS}
        >
          <CaptureOrganizePanel
            today={today}
            actions={actions}
            onChoose={(run) => {
              chosenRef.current = true;
              setOpen(false);
              run();
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
