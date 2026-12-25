import type { CSSProperties } from 'react';
import type { ColorToken, ColorValue, CustomColor } from '../domain/types';

/**
 * 色トークンを実際の見た目に変換する。
 * Tailwind は文字列をそのまま探すので、class 名は省略せずに書く。
 * hex はタスク・予定の色（丸い印と帯）。2026-12-21 の依頼で、くすんだ色をやめて基本の色にした
 */
export const COLOR_STYLES: Record<
  ColorToken,
  { label: string; chip: string; dot: string; hex: CustomColor }
> = {
  red: {
    label: 'レッド',
    chip: 'bg-red-100 text-red-800',
    dot: 'bg-red-600',
    hex: '#dc2626',
  },
  orange: {
    label: 'オレンジ',
    chip: 'bg-orange-100 text-orange-800',
    dot: 'bg-orange-500',
    hex: '#f97316',
  },
  yellow: {
    label: 'イエロー',
    chip: 'bg-yellow-100 text-yellow-800',
    dot: 'bg-yellow-400',
    hex: '#facc15',
  },
  green: {
    label: 'グリーン',
    chip: 'bg-green-100 text-green-800',
    dot: 'bg-green-600',
    hex: '#16a34a',
  },
  cyan: {
    label: 'シアン',
    chip: 'bg-cyan-100 text-cyan-800',
    dot: 'bg-cyan-500',
    hex: '#06b6d4',
  },
  blue: {
    label: 'ブルー',
    chip: 'bg-blue-100 text-blue-800',
    dot: 'bg-blue-600',
    hex: '#2563eb',
  },
  purple: {
    label: 'パープル',
    chip: 'bg-purple-100 text-purple-800',
    dot: 'bg-purple-600',
    hex: '#9333ea',
  },
  pink: {
    label: 'ピンク',
    chip: 'bg-pink-100 text-pink-800',
    dot: 'bg-pink-500',
    hex: '#ec4899',
  },
  brown: {
    label: 'ブラウン',
    chip: 'bg-amber-100 text-amber-900',
    dot: 'bg-amber-800',
    hex: '#92400e',
  },
  black: {
    label: 'ブラック',
    chip: 'bg-zinc-200 text-zinc-900',
    dot: 'bg-zinc-800',
    hex: '#27272a',
  },
  gray: {
    label: 'グレー',
    chip: 'bg-stone-200/70 text-stone-700',
    dot: 'bg-stone-500',
    hex: '#6b7280',
  },
};

const CUSTOM_COLOR_PATTERN = /^#[0-9a-f]{6}$/;

/** 利用者が細かく決めた色（#rrggbb の小文字）か */
export function isCustomColor(value: string): value is CustomColor {
  return CUSTOM_COLOR_PATTERN.test(value);
}

function channel(hex: string, index: number): number {
  return Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
}

function hexOf(color: ColorValue): CustomColor {
  return isCustomColor(color) ? color : COLOR_STYLES[color].hex;
}

/** 丸い印・細い印・色の見本を、その色で塗る */
export function fillStyle(color: ColorValue): CSSProperties {
  return { backgroundColor: hexOf(color) };
}

/** 帯の色。class の color-bar と一緒に使う（薄い塗りと左の線。値は styles/index.css） */
export function barStyle(color: ColorValue): CSSProperties {
  return { '--bar-color': hexOf(color) } as CSSProperties;
}

/** 色の読み上げの名前 */
export function colorLabel(color: ColorValue): string {
  return isCustomColor(color) ? `カスタム（${color}）` : COLOR_STYLES[color].label;
}

/** 色相（0〜360）・彩度・輝度（0〜100）を #rrggbb にする */
export function hslToHex(hue: number, saturation: number, lightness: number): CustomColor {
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** #rrggbb を色相・彩度・輝度にする（スライダーの初めの位置に使う） */
export function hexToHsl(hex: CustomColor): { hue: number; saturation: number; lightness: number } {
  const r = channel(hex, 0);
  const g = channel(hex, 1);
  const b = channel(hex, 2);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return {
    hue: Math.round((h * 60 + 360) % 360),
    saturation: Math.round(s * 100),
    lightness: Math.round(l * 100),
  };
}
