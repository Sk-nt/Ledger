import * as Popover from '@radix-ui/react-popover';
import { useId, useState } from 'react';
import { COLOR_TOKENS, type ColorToken, type ColorValue } from '../domain/types';
import {
  COLOR_STYLES,
  barProps,
  colorLabel,
  hexToHsl,
  hslToHex,
  isCustomColor,
} from '../lib/colors';
import { cx } from '../lib/cx';

/** レインボーの丸（細かく色を決めるボタン） */
const RAINBOW =
  'conic-gradient(#ef4444, #f97316, #facc15, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444)';

const SWATCH =
  'relative block size-7 cursor-pointer rounded-full ring-1 ring-ink/15 ring-offset-2 ring-offset-paper-raised';
const SWATCH_INPUT =
  'peer absolute inset-0 z-10 cursor-pointer appearance-none rounded-full focus-visible:outline-none';
const SWATCH_MARK =
  'pointer-events-none absolute inset-0 rounded-full peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-paper-raised peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ai';

/** 細かく色を決めるときの初めの色（いまの色が細かく決めた色ならその色） */
const DEFAULT_CUSTOM = { hue: 210, saturation: 80, lightness: 50 };

/**
 * タスク・予定の色を選ぶ丸いボタン（タイトルの左に置く。2026-12-21 の依頼）。
 * 押すと色の丸だけの一覧（自動・11 色・レインボー）を出す。
 * レインボーを押すと、色相・彩度・輝度のスライダーで色を細かく決められる
 */
export function ColorPicker({
  value,
  autoColor,
  onChange,
}: {
  /** null は自動 */
  value: ColorValue | null;
  /** 自動のときの色（まだ作っていない予定などで決まっていなければ null） */
  autoColor: ColorToken | null;
  onChange: (value: ColorValue | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const name = useId();
  const shown = value ?? autoColor;
  const currentLabel =
    value === null
      ? autoColor === null
        ? '自動'
        : `自動（${colorLabel(autoColor)}）`
      : colorLabel(value);
  const bar = shown === null ? null : barProps(shown);
  const hsl = value !== null && isCustomColor(value) ? hexToHsl(value) : DEFAULT_CUSTOM;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // 開くたびに、細かく決めた色ならスライダーから見せる
        if (next) setCustom(value !== null && isCustomColor(value));
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`色：${currentLabel}`}
          title={`色：${currentLabel}`}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-paper-sunken"
        >
          <span
            aria-hidden="true"
            style={bar?.style}
            className={cx(
              'size-5 rounded-full ring-1 ring-ink/20',
              bar === null ? 'border border-dashed border-ink-muted bg-paper' : bar.className,
            )}
          />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label="色を選ぶ"
          // 小窓（z-50）の上に出す
          className="z-[60] w-64 rounded-xl bg-paper-raised p-3 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <div role="radiogroup" aria-label="色" className="grid grid-cols-6 gap-2.5">
            <label title="自動" className={SWATCH}>
              <input
                type="radio"
                name={name}
                checked={value === null}
                aria-label={autoColor === null ? '自動' : `自動（${colorLabel(autoColor)}）`}
                onChange={() => {
                  onChange(null);
                  setOpen(false);
                }}
                className={SWATCH_INPUT}
              />
              <span
                aria-hidden="true"
                className={cx(
                  'absolute inset-0 rounded-full',
                  // 自動は、自動で決まる色の丸に点線の縁（まだ決まっていなければ点線の丸だけ）
                  autoColor === null
                    ? 'border border-dashed border-ink-muted bg-paper'
                    : cx('border-2 border-dashed border-paper-raised', COLOR_STYLES[autoColor].bar),
                )}
              />
              <span className={SWATCH_MARK} />
            </label>
            {COLOR_TOKENS.map((token) => (
              <label key={token} title={COLOR_STYLES[token].label} className={SWATCH}>
                <input
                  type="radio"
                  name={name}
                  checked={value === token}
                  aria-label={COLOR_STYLES[token].label}
                  onChange={() => {
                    onChange(token);
                    setOpen(false);
                  }}
                  className={SWATCH_INPUT}
                />
                <span
                  aria-hidden="true"
                  className={cx('absolute inset-0 rounded-full', COLOR_STYLES[token].bar)}
                />
                <span className={SWATCH_MARK} />
              </label>
            ))}
            {/* レインボー：押すとスライダーを出す（細かく決めた色を選んでいるときは丸に枠） */}
            <button
              type="button"
              aria-label="色を細かく決める"
              title="色を細かく決める"
              aria-expanded={custom}
              onClick={() => {
                setCustom((on) => !on);
              }}
              style={{ background: RAINBOW }}
              className={cx(
                'size-7 rounded-full ring-1 ring-ink/15 ring-offset-2 ring-offset-paper-raised',
                value !== null && isCustomColor(value) && 'ring-2 ring-ink',
              )}
            />
          </div>
          {custom && (
            <CustomColorFields
              initial={hsl}
              onChange={(color) => {
                onChange(color);
              }}
            />
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** 色相・彩度・輝度のスライダー（動かすとすぐに色が変わる） */
function CustomColorFields({
  initial,
  onChange,
}: {
  initial: { hue: number; saturation: number; lightness: number };
  onChange: (color: `#${string}`) => void;
}) {
  const [hsl, setHsl] = useState(initial);
  const ids = useId();
  const color = hslToHex(hsl.hue, hsl.saturation, hsl.lightness);

  function set(key: keyof typeof hsl, value: number) {
    const next = { ...hsl, [key]: value };
    setHsl(next);
    onChange(hslToHex(next.hue, next.saturation, next.lightness));
  }

  const sliders = [
    {
      key: 'hue' as const,
      label: '色相',
      max: 360,
      track: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
    },
    {
      key: 'saturation' as const,
      label: '彩度',
      max: 100,
      track: `linear-gradient(to right, ${hslToHex(hsl.hue, 0, hsl.lightness)}, ${hslToHex(hsl.hue, 100, hsl.lightness)})`,
    },
    {
      key: 'lightness' as const,
      label: '輝度',
      max: 100,
      track: `linear-gradient(to right, #000, ${hslToHex(hsl.hue, hsl.saturation, 50)}, #fff)`,
    },
  ];

  return (
    <div className="mt-3 space-y-2.5 border-t border-line pt-3">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          style={{ backgroundColor: color }}
          className="size-6 shrink-0 rounded-full ring-1 ring-ink/20"
        />
        <span className="text-xs text-ink-muted tabular-nums">{color}</span>
      </div>
      {sliders.map((slider) => (
        <div key={slider.key} className="space-y-1">
          <label
            htmlFor={`${ids}-${slider.key}`}
            className="flex justify-between text-xs text-ink-muted"
          >
            <span>{slider.label}</span>
            <span className="tabular-nums">{hsl[slider.key]}</span>
          </label>
          <input
            id={`${ids}-${slider.key}`}
            type="range"
            min={0}
            max={slider.max}
            value={hsl[slider.key]}
            onChange={(event) => {
              set(slider.key, Number(event.target.value));
            }}
            style={{ background: slider.track }}
            className="h-2 w-full cursor-pointer appearance-none rounded-full accent-ink"
          />
        </div>
      ))}
    </div>
  );
}
