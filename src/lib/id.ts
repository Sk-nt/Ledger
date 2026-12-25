/** アプリ内で使う ID（UUID v4 形式の文字列） */
export type ID = string;

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** 新しい ID を作る。ブラウザ標準の crypto.randomUUID() を使う */
export function createId(): ID {
  return crypto.randomUUID();
}

/**
 * もとになる ID から、いつも同じ ID を作る。2 台が相談しなくても、同じものを同じ ID で作れるように使う。
 * データベースの処理の途中で使うので、待たずに計算する（crypto.subtle は使えない）。
 * 計算のしかたを変えると、前の版の端末と ID が合わなくなるので、変えない
 */
export function derivedId(...sources: readonly ID[]): ID {
  let a = 1779033703;
  let b = 3144134277;
  let c = 1013904242;
  let d = 2773480762;
  for (const char of sources.join('/')) {
    const code = char.charCodeAt(0);
    a = b ^ Math.imul(a ^ code, 597399067);
    b = c ^ Math.imul(b ^ code, 2869860233);
    c = d ^ Math.imul(c ^ code, 951274213);
    d = a ^ Math.imul(d ^ code, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  a ^= b ^ c ^ d;
  b ^= a;
  c ^= a;
  d ^= a;
  const hex = [a, b, c, d].map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('');
  // UUID v4 の形にそろえる（決まった位置の 4 と、8・9・a・b のどれか）
  const variant = '89ab'.charAt(parseInt(hex.charAt(16), 16) % 4);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20),
  ].join('-');
}

/** 文字列がこのアプリの ID として正しい形式かを調べる（インポート時の検証などに使う） */
export function isId(value: unknown): value is ID {
  return typeof value === 'string' && UUID_V4_PATTERN.test(value);
}
