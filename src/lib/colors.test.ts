import { describe, expect, it } from 'vitest';
import { barStyle, colorLabel, fillStyle, hexToHsl, hslToHex, isCustomColor } from './colors';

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

  it('印は塗り、帯は CSS の変数で色を渡す', () => {
    expect(fillStyle('blue')).toEqual({ backgroundColor: '#2563eb' });
    expect(barStyle('#ffff00')).toEqual({ '--bar-color': '#ffff00' });
    expect(colorLabel('cyan')).toBe('シアン');
    expect(colorLabel('#ffff00')).toBe('カスタム（#ffff00）');
  });
});
