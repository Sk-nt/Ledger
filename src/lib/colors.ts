import type { CSSProperties } from 'react';
import type { ColorToken, ColorValue, CustomColor } from '../domain/types';

/**
 * 色トークンを実際の見た目（Tailwind の class）に変換する。
 * Tailwind は文字列をそのまま探すので、class 名は省略せずに書く。
 * bar はカレンダー・タイムラインの帯、text はプロジェクトのアイコン（2026-12-21）。2026-12-21 の依頼で、くすんだ色をやめて基本の色にした。
 * 文字は、白と黒のうちコントラスト比が 4.5 以上になる方（ダークモードでも同じ色）
 */
export const COLOR_STYLES: Record<
  ColorToken,
  { label: string; chip: string; dot: string; bar: string; text: string }
> = {
  red: {
    label: 'レッド',
    chip: 'bg-red-100 text-red-800',
    dot: 'bg-red-600',
    bar: 'bg-[#dc2626] text-white',
    text: 'text-red-600',
  },
  orange: {
    label: 'オレンジ',
    chip: 'bg-orange-100 text-orange-800',
    dot: 'bg-orange-500',
    bar: 'bg-[#f97316] text-[#18181b]',
    text: 'text-orange-500',
  },
  yellow: {
    label: 'イエロー',
    chip: 'bg-yellow-100 text-yellow-800',
    dot: 'bg-yellow-400',
    bar: 'bg-[#facc15] text-[#18181b]',
    text: 'text-yellow-500',
  },
  green: {
    label: 'グリーン',
    chip: 'bg-green-100 text-green-800',
    dot: 'bg-green-600',
    bar: 'bg-[#16a34a] text-[#18181b]',
    text: 'text-green-600',
  },
  cyan: {
    label: 'シアン',
    chip: 'bg-cyan-100 text-cyan-800',
    dot: 'bg-cyan-500',
    bar: 'bg-[#06b6d4] text-[#18181b]',
    text: 'text-cyan-600',
  },
  blue: {
    label: 'ブルー',
    chip: 'bg-blue-100 text-blue-800',
    dot: 'bg-blue-600',
    bar: 'bg-[#2563eb] text-white',
    text: 'text-blue-600',
  },
  purple: {
    label: 'パープル',
    chip: 'bg-purple-100 text-purple-800',
    dot: 'bg-purple-600',
    bar: 'bg-[#9333ea] text-white',
    text: 'text-purple-600',
  },
  pink: {
    label: 'ピンク',
    chip: 'bg-pink-100 text-pink-800',
    dot: 'bg-pink-500',
    bar: 'bg-[#ec4899] text-[#18181b]',
    text: 'text-pink-500',
  },
  brown: {
    label: 'ブラウン',
    chip: 'bg-amber-100 text-amber-900',
    dot: 'bg-amber-800',
    bar: 'bg-[#92400e] text-white',
    text: 'text-amber-800',
  },
  black: {
    label: 'ブラック',
    chip: 'bg-zinc-200 text-zinc-900',
    dot: 'bg-zinc-800',
    bar: 'bg-[#27272a] text-white',
    text: 'text-ink',
  },
  gray: {
    label: 'グレー',
    chip: 'bg-stone-200/70 text-stone-700',
    dot: 'bg-stone-500',
    bar: 'bg-[#6b7280] text-white',
    text: 'text-stone-500',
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

/** WCAG の相対輝度 */
function luminance(hex: string): number {
  const [r, g, b] = [0, 1, 2].map((i) => {
    const c = channel(hex, i);
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

const DARK_TEXT = '#18181b';
const LIGHT_TEXT = '#ffffff';

/** 背景の色の上で読みやすい文字の色（白と黒のうち、コントラスト比が高い方） */
export function readableTextColor(background: CustomColor): string {
  const bg = luminance(background);
  const withWhite = 1.05 / (bg + 0.05);
  const withDark = (bg + 0.05) / (luminance(DARK_TEXT) + 0.05);
  return withWhite >= withDark ? LIGHT_TEXT : DARK_TEXT;
}

/**
 * 帯の見た目。名前の色は class、細かく決めた色は style で出す
 * （Tailwind は実行時に作った class 名を拾えないため）
 */
export function barProps(color: ColorValue): { className: string; style?: CSSProperties } {
  if (isCustomColor(color)) {
    return {
      className: '',
      style: { backgroundColor: color, color: readableTextColor(color) },
    };
  }
  return { className: COLOR_STYLES[color].bar };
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
