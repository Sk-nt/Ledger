import * as Popover from '@radix-ui/react-popover';
import { useRef, useState, type ReactNode } from 'react';
import {
  EllipsisIcon as Ellipsis,
  NoteIcon as Note,
  RotateCwClockIcon as Later,
  TrashIcon as Trash,
} from '../../components/icons';

/** カードの右上の「…」。押すと「あとで・ノートにする・ゴミ箱」を横に並べて出す（2026-12-23 の依頼） */
export function CaptureCardMenu({
  title,
  onLater,
  onNote,
  onTrash,
  onDone,
}: {
  title: string;
  onLater: () => void;
  onNote: () => void;
  onTrash: () => void;
  /** 選び終わって、入力欄へ戻るとき */
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const chosenRef = useRef(false);

  const items: { label: string; icon: ReactNode; run: () => void }[] = [
    { label: 'あとで', icon: <Later />, run: onLater },
    { label: 'ノートにする', icon: <Note />, run: onNote },
    { label: 'ゴミ箱', icon: <Trash />, run: onTrash },
  ];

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
          className="z-40 rounded-xl bg-paper-raised p-2 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <ul className="flex gap-2">
            {items.map(({ label, icon, run }) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => {
                    chosenRef.current = true;
                    setOpen(false);
                    run();
                  }}
                  className="flex min-h-14 w-24 flex-col items-center justify-center gap-1 rounded-xl border border-ink/20 text-xs text-ink hover:border-ink/40 hover:bg-paper-sunken [&_svg]:size-5"
                >
                  <span aria-hidden="true">{icon}</span>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
