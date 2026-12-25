import * as Popover from '@radix-ui/react-popover';
import { useId, useRef, useState } from 'react';
import { COLOR_TOKENS, type ColorToken } from '../../domain/types';
import { COLOR_STYLES, fillStyle } from '../../lib/colors';
import { cx } from '../../lib/cx';
import { ProjectIcon } from './ProjectIcon';
import { PROJECT_ICON_GROUPS, lucideIconValue, projectMarkOf } from './projectIcons';

const SWATCH = 'relative block size-7 cursor-pointer rounded-full';
const SWATCH_INPUT =
  'peer absolute inset-0 z-10 cursor-pointer appearance-none rounded-full focus-visible:outline-none';
const SWATCH_MARK =
  'pointer-events-none absolute inset-0 rounded-full peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-paper-raised peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ai';

/** いまの印の名前（ボタンの読み上げ） */
function markLabel(icon: string, color: ColorToken): string {
  const mark = projectMarkOf(icon);
  if (mark.kind === 'lucide') return mark.item.label;
  if (mark.kind === 'emoji') return `絵文字 ${mark.text}`;
  return `色 ${COLOR_STYLES[color].label}`;
}

/**
 * プロジェクトの印を選ぶボタン（名前の左。2026-12-21 の依頼）。
 * 印は「色の丸」「Lucide のアイコン（8 つのジャンル）」「絵文字」のどれか 1 つ。
 * 色の丸を選ぶとプロジェクトの色も変わる（帯などの色）。Lucide のアイコンには色を付けない
 */
export function ProjectIconPicker({
  icon,
  color,
  onChange,
}: {
  icon: string;
  color: ColorToken;
  onChange: (next: { icon: string; color: ColorToken }) => void;
}) {
  const [open, setOpen] = useState(false);
  // マウスで選んで閉じたときは、ボタンに戻すフォーカスの枠を出さない（2026-12-21 の依頼：枠不要）。
  // キーボードで選んだときは、どこにいるか分かるよう枠を出す
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pointerRef = useRef(false);
  const name = useId();
  const emojiId = useId();
  const hintId = useId();
  const mark = projectMarkOf(icon);
  const label = markLabel(icon, color);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`アイコン：${label}`}
          title={`アイコン：${label}`}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-lg text-ink hover:bg-paper-sunken"
        >
          <ProjectIcon project={{ icon, color }} className="size-5 text-lg" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          aria-label="アイコンを選ぶ"
          onPointerDown={() => {
            pointerRef.current = true;
          }}
          onKeyDown={() => {
            pointerRef.current = false;
          }}
          onCloseAutoFocus={(event) => {
            if (!pointerRef.current) return;
            pointerRef.current = false;
            event.preventDefault();
            triggerRef.current?.focus({ focusVisible: false });
          }}
          // 小窓（z-50）の上に出す。中身が多いので、画面より高いときは中でスクロールする
          className="z-[60] max-h-[min(32rem,var(--radix-popover-content-available-height))] w-[19rem] overflow-y-auto rounded-xl bg-paper-raised p-3 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <p aria-hidden="true" className="mb-1.5 text-xs text-ink-muted">
            色
          </p>
          <div role="radiogroup" aria-label="色" className="grid grid-cols-8 gap-2">
            {COLOR_TOKENS.map((token) => (
              <label key={token} title={COLOR_STYLES[token].label} className={SWATCH}>
                <input
                  type="radio"
                  name={name}
                  checked={mark.kind === 'color' && color === token}
                  aria-label={COLOR_STYLES[token].label}
                  onChange={() => {
                    onChange({ icon: '', color: token });
                    setOpen(false);
                  }}
                  className={SWATCH_INPUT}
                />
                <span
                  aria-hidden="true"
                  style={fillStyle(token)}
                  className="absolute inset-0 rounded-full"
                />
                <span className={SWATCH_MARK} />
              </label>
            ))}
          </div>
          {PROJECT_ICON_GROUPS.map((group) => (
            <div key={group.label} className="mt-3">
              <p aria-hidden="true" className="mb-1 text-xs text-ink-muted">
                {group.label}
              </p>
              <div role="group" aria-label={group.label} className="grid grid-cols-8 gap-1">
                {group.icons.map(({ key, label: iconLabel, Icon }) => {
                  const selected = mark.kind === 'lucide' && mark.item.key === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={iconLabel}
                      title={iconLabel}
                      aria-pressed={selected}
                      onClick={() => {
                        onChange({ icon: lucideIconValue(key), color });
                        setOpen(false);
                      }}
                      className={cx(
                        'inline-flex size-8 items-center justify-center rounded-md text-ink hover:bg-paper-sunken',
                        selected && 'bg-paper-sunken ring-2 ring-ink',
                      )}
                    >
                      <Icon aria-hidden="true" size="1em" strokeWidth={1.75} className="size-4" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="mt-3 space-y-1 border-t border-line pt-3">
            <label htmlFor={emojiId} className="text-xs text-ink-muted">
              絵文字（自由に入力）
            </label>
            <input
              id={emojiId}
              value={mark.kind === 'emoji' ? mark.text : ''}
              autoComplete="off"
              aria-describedby={hintId}
              placeholder="📦"
              onChange={(event) => {
                // 空にしたら色の丸に戻す
                onChange({ icon: event.target.value.trim(), color });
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
