import { describe, expect, it } from 'vitest';
import {
  barProps,
  colorLabel,
  hexToHsl,
  hslToHex,
  isCustomColor,
  readableTextColor,
} from './colors';

describe('細かく決めた色', () => {
  it('色相・彩度・輝度と #rrggbb を行き来できる', () => {
    expect(hslToHex(0, 100, 50)).toBe('#ff0000');
    expect(hslToHex(120, 100, 25)).toBe('#008000');
    expect(hslToHex(0, 0, 100)).toBe('#ffffff');
    expect(hexToHsl('#ff0000')).toEqual({ hue: 0, saturation: 100, lightness: 50 });
    expect(hexToHsl('#808080')).toEqual({ hue: 0, saturation: 0, lightness: 50 });
  });

  it('#rrggbb だけを細かく決めた色とみなす', () => {
    expect(isCustomColor('#12abef')).toBe(true);
    expect(isCustomColor('blue')).toBe(false);
    expect(isCustomColor('#12ABEF')).toBe(false);
    expect(isCustomColor('#123')).toBe(false);
  });

  it('文字の色は、明るい背景なら黒、暗い背景なら白', () => {
    expect(readableTextColor('#ffff00')).toBe('#18181b');
    expect(readableTextColor('#000080')).toBe('#ffffff');
  });

  it('帯は、名前の色なら class、細かく決めた色なら style', () => {
    expect(barProps('blue')).toEqual({ className: 'bg-[#2563eb] text-white' });
    expect(barProps('#ffff00')).toEqual({
      className: '',
      style: { backgroundColor: '#ffff00', color: '#18181b' },
    });
    expect(colorLabel('cyan')).toBe('シアン');
    expect(colorLabel('#ffff00')).toBe('カスタム（#ffff00）');
  });
});
