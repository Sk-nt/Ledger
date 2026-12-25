import type { Repositories } from '../../data/repositories';
import type { ID } from '../../domain/types';

/*
 * 閉じる直前に書いたノートの控え（2026-12-25）。
 * 端末のデータベースへの保存は終わるまでに時間がかかり、画面を閉じると途中で打ち切られることがある。
 * localStorage はその場で書き終わるので、ここに控えておき、保存が終わっていなければ次に開いたときに戻す
 */
const PREFIX = 'ledger:unsaved-note:';
/** 控えたあとにノートがこれより新しくなっていたら、ほかの端末で書いたものとみなして戻さない */
const GRACE_MS = 5_000;

export type UnsavedField = 'title' | 'body';

const keyOf = (id: ID, field: UnsavedField) => `${PREFIX}${field}:${id}`;

export function keepUnsaved(
  id: ID,
  field: UnsavedField,
  value: string,
  storage: Storage = localStorage,
  now: Date = new Date(),
): void {
  try {
    storage.setItem(keyOf(id, field), JSON.stringify({ value, at: now.getTime() }));
  } catch (error: unknown) {
    // 大きすぎて入らないときは、ふつうの保存が間に合うのに任せる
    console.error('書きかけのノートを控えられませんでした', error);
  }
}

/** 保存が終わったら控えを消す。そのあとに書いた分の控えなら、まだ保存していないので残す */
export function dropUnsaved(
  id: ID,
  field: UnsavedField,
  saved: string,
  storage: Storage = localStorage,
): void {
  const key = keyOf(id, field);
  if (readCopy(storage.getItem(key))?.value === saved) storage.removeItem(key);
}

interface UnsavedCopy {
  value: string;
  /** 控えた時刻（ミリ秒） */
  at: number;
}

function readCopy(raw: string | null): UnsavedCopy | null {
  if (raw === null) return null;
  try {
    const copy: unknown = JSON.parse(raw);
    if (
      typeof copy === 'object' &&
      copy !== null &&
      'value' in copy &&
      'at' in copy &&
      typeof copy.value === 'string' &&
      typeof copy.at === 'number'
    ) {
      return { value: copy.value, at: copy.at };
    }
  } catch {
    // 読めない控えは捨てる
  }
  return null;
}

/** 起動したとき：保存が間に合わなかった控えを、ノートに戻す */
export async function restoreUnsaved(
  notes: Repositories['notes'],
  storage: Storage = localStorage,
): Promise<void> {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => key?.startsWith(PREFIX) === true,
  );
  const ids = new Set(keys.map((key) => key.slice(key.lastIndexOf(':') + 1)));
  for (const id of ids) {
    const note = await notes.get(id);
    if (note !== undefined && note.deletedAt == null) {
      const savedAt = Date.parse(note.updatedAt);
      const usable = (field: UnsavedField): string | undefined => {
        const copy = readCopy(storage.getItem(keyOf(id, field)));
        if (copy === null || copy.value === note[field]) return undefined;
        return savedAt > copy.at + GRACE_MS ? undefined : copy.value;
      };
      const title = usable('title');
      const body = usable('body');
      // 1 回でまとめて戻す（別々に戻すと、1 つめで更新日時が新しくなり、2 つめを戻せない）
      if (title !== undefined || body !== undefined) {
        await notes.update(id, {
          ...(title === undefined ? {} : { title }),
          ...(body === undefined ? {} : { body }),
        });
      }
    }
    storage.removeItem(keyOf(id, 'title'));
    storage.removeItem(keyOf(id, 'body'));
  }
}
