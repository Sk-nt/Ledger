/**
 * 保存の前に式の欄を確かめる（2026-12-24 の依頼）。無効な式なら true を返し、欄がシェイクして知らせる。
 * 式の欄がない・空・正しいときは false。
 * 欄は、無効な間だけ setCustomValidity で印を付けている。checkValidity は invalid の合図を出すので、
 * 入力の途中では何も起きず、確定したときだけ欄に伝わる
 */
export function rejectInvalidFormula(root: ParentNode | null): boolean {
  return root?.querySelector<HTMLInputElement>('input[data-formula]')?.checkValidity() === false;
}
