import type { SyncRecord } from './tables';

/** Firestore の 1 回のまとめ書きの上限（500 件）より少し少なくする */
export const BATCH_SIZE = 400;
/**
 * クラウドの中身を確かめながら書くとき（トランザクション）の件数。1 件ずつ読み直すうえ、
 * 途中でほかの端末が書くと全部やり直しになるので、まとめ書きより少なくする
 */
export const TRANSACTION_SIZE = 50;
/**
 * 1 回のまとめ書きの大きさの目安（Firestore の上限は 10 MiB）。
 * ノートの写真・PDF は 1 件 1MB 近くあるので、件数だけでなく大きさでも区切る
 */
export const BATCH_BYTES = 8 * 1024 * 1024;

const encoder = new TextEncoder();

/** 記録を送るときのおおよその大きさ（バイト）。日本語は 1 文字 3 バイトなので、文字数では数えない */
export function bytesOf(record: SyncRecord): number {
  return encoder.encode(JSON.stringify(record)).length;
}

/** 送る中身を、件数と大きさの上限に収まるまとまりに分ける */
export function splitBatches<T>(
  items: readonly T[],
  sizeOf: (item: T) => number,
  maxItems = BATCH_SIZE,
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  for (const item of items) {
    const size = sizeOf(item);
    if (current.length > 0 && (current.length >= maxItems || bytes + size > BATCH_BYTES)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}
