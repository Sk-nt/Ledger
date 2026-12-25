import * as Popover from '@radix-ui/react-popover';
import { useId, useRef, useState } from 'react';
import { COLOR_TOKENS, type ColorToken, type ColorValue } from '../domain/types';
import {
  COLOR_STYLES,
  colorLabel,
  fillStyle,
  hexToHsl,
  hslToHex,
  isCustomColor,
} from '../lib/colors';
import { cx } from '../lib/cx';

/** レインボーの丸（細かく色を決めるボタン） */
const RAINBOW =
  'conic-gradient(#ef4444, #f97316, #facc15, #22c55e, #06b6d4, #3b82f6, #a855f7, #ec4899, #ef4444)';

const SWATCH = 'relative block size-7 cursor-pointer rounded-full';
const SWATCH_INPUT =
  'peer absolute inset-0 z-10 cursor-pointer appearance-none rounded-full focus-visible:outline-none';
/** 選んでいる色は黒い枠（2026-12-21 の依頼で、ほかの縁取りはなくした） */
const SWATCH_MARK =
  'pointer-events-none absolute inset-0 rounded-full peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-paper-raised peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ai';

/** 細かく決めるときの初めの色（いまの色が細かく決めた色ならその色） */
const DEFAULT_CUSTOM = { hue: 210, saturation: 80, lightness: 50 };

/**
 * タスク・予定・プロジェクトの色を選ぶ丸いボタン（タイトルの左に置く。2026-12-21 の依頼）。
 * ボタンはいまの色で塗った丸だけ（破線・影・枠は付けない）。押すと色の丸だけの一覧（11 色・レインボー）を出す。
 * 色を選んでいなければ（null）、置き場所（プロジェクト・リスト）の色を一覧の中で選んだ形で見せる。
 * 置き場所と同じ色を選ぶと null に戻り、また置き場所の色に合わせる（「自動」の丸は置かない）。
 * レインボーを押すと、色相・彩度・輝度のスライダーで色を細かく決められる
 */
export function ColorPicker({
  value,
  placeColor,
  onChange,
  allowCustom = true,
}: {
  /** null は置き場所の色（placeColor） */
  value: ColorValue | null;
  /** 置き場所（プロジェクト・カレンダーのリスト）の色 */
  placeColor: ColorToken;
  onChange: (value: ColorValue | null) => void;
  /** レインボー（細かく決める色）を出すか（プロジェクトは名前の色だけ） */
  allowCustom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // マウスで選んで閉じたときは、ボタンに戻すフォーカスの枠を出さない（2026-12-21 の依頼：枠不要）。
  // キーボードで選んだときは、どこにいるか分かるよう枠を出す
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pointerRef = useRef(false);
  const [custom, setCustom] = useState(false);
  const name = useId();
  const shown: ColorValue = value ?? placeColor;
  const hsl = isCustomColor(shown) ? hexToHsl(shown) : DEFAULT_CUSTOM;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // 開くたびに、細かく決めた色ならスライダーから見せる
        if (next) setCustom(isCustomColor(shown));
      }}
    >
      <Popover.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`色：${colorLabel(shown)}`}
          title={`色：${colorLabel(shown)}`}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-paper-sunken"
        >
          <span aria-hidden="true" style={fillStyle(shown)} className="size-5 rounded-full" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          aria-label="色を選ぶ"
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
          // 小窓（z-50）の上に出す
          className="z-[60] w-64 rounded-xl bg-paper-raised p-3 shadow-xl ring-1 ring-line focus:outline-none"
        >
          <div role="radiogroup" aria-label="色" className="grid grid-cols-6 gap-2.5">
            {COLOR_TOKENS.map((token) => (
              <label key={token} title={COLOR_STYLES[token].label} className={SWATCH}>
                <input
                  type="radio"
                  name={name}
                  checked={shown === token}
                  aria-label={COLOR_STYLES[token].label}
                  onChange={() => {
                    onChange(token === placeColor ? null : token);
                    setOpen(false);
                  }}
                  onClick={() => {
                    // もう選ばれている丸を押したときは onChange が起きないので、ここで受ける
                    if (shown !== token) return;
                    if (value !== null && token === placeColor) onChange(null);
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
            {allowCustom && (
              // レインボー：押すとスライダーを出す（細かく決めた色を選んでいるときは黒い枠）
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
                  'size-7 rounded-full',
                  isCustomColor(shown) && 'ring-2 ring-ink ring-offset-2 ring-offset-paper-raised',
                )}
              />
            )}
          </div>
          {allowCustom && custom && <CustomColorFields initial={hsl} onChange={onChange} />}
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
          className="size-6 shrink-0 rounded-full"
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
