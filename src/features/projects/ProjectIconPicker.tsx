import * as Popover from '@radix-ui/react-popover';
import { useId, useState } from 'react';
import type { ColorToken } from '../../domain/types';
import { cx } from '../../lib/cx';
import { ProjectIcon } from './ProjectIcon';
import { PROJECT_ICONS, lucideIconOf, lucideIconValue } from './projectIcons';

/**
 * プロジェクトのアイコンを選ぶボタン（色の丸の右、名前の左。2026-12-21 の依頼）。
 * 押すと Lucide のアイコン 50 個の一覧と、絵文字を自由に入れる欄を出す
 */
export function ProjectIconPicker({
  icon,
  color,
  onChange,
}: {
  icon: string;
  color: ColorToken;
  onChange: (icon: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const emojiId = useId();
  const hintId = useId();
  const lucide = lucideIconOf(icon);
  const current = lucide === null ? `絵文字 ${icon}` : lucide.label;
  // 絵文字の欄には、いま絵文字を選んでいればそれを出す
  const emoji = lucide === null ? icon : '';

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`アイコン：${current}`}
          title={`アイコン：${current}`}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-lg hover:bg-paper-sunken"
        >
          <ProjectIcon project={{ icon, color }} className="size-5 text-lg" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label="アイコンを選ぶ"
          // 小窓（z-50）の上に出す
          className="z-[60] w-80 rounded-xl bg-paper-raised p-3 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <div role="group" aria-label="アイコン" className="grid grid-cols-10 gap-1">
            {PROJECT_ICONS.map(({ key, label, Icon }) => {
              const selected = lucide?.key === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={selected}
                  onClick={() => {
                    onChange(lucideIconValue(key));
                    setOpen(false);
                  }}
                  className={cx(
                    'inline-flex size-7 items-center justify-center rounded-md text-ink hover:bg-paper-sunken',
                    selected && 'bg-paper-sunken ring-2 ring-ink',
                  )}
                >
                  <Icon aria-hidden="true" size="1em" strokeWidth={1.75} className="size-4" />
                </button>
              );
            })}
          </div>
          <div className="mt-3 space-y-1 border-t border-line pt-3">
            <label htmlFor={emojiId} className="text-xs text-ink-muted">
              絵文字（自由に入力）
            </label>
            <input
              id={emojiId}
              value={emoji}
              autoComplete="off"
              aria-describedby={hintId}
              placeholder="📦"
              onChange={(event) => {
                const text = event.target.value.trim();
                // 空にしたら、はじめのフォルダのアイコンに戻す
                onChange(text);
              }}
              className="min-h-8 w-24 rounded-md border border-ink/20 bg-paper-raised px-2 text-center text-base text-ink hover:border-ink/40 focus:border-ai"
            />
            <p id={hintId} className="text-xs text-ink-muted">
              Windows は「Win + .」で絵文字を選べます
            </p>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
