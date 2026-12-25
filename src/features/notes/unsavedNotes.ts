import type { Repositories } from '../../data/repositories';
import type { ID } from '../../domain/types';

/*
 * 書いたノートの控え（2026-12-25）。
 * 端末のデータベースへの保存は終わるまでに時間がかかり、画面を閉じると途中で打ち切られることがある。
 * localStorage はその場で書き終わるので、保存の前にここへ控え、終わったら消す。残っていれば次に開いたときに戻す
 */
const PREFIX = 'ledger:unsaved-note:';
/** 控えたあとにノートがこれより新しくなっていたら、あとから書いたものとみなして戻さない */
const GRACE_MS = 5_000;
/** 同期している端末で、控えをそのままノートに戻してよい間（読み込み直しや、すぐに開き直したとき） */
const RECENT_MS = 60_000;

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

/**
 * 起動したとき：保存が終わらなかった控えを、ノートに戻す。
 * 同期している端末では、閉じている間にほかの端末で同じノートを書いているかもしれず、まだそれを受け取っていない。
 * 戻すとその内容を上書きしてしまうので、すぐに開き直したときのほかは、別のノートとして残す。
 * 別に残したノートの名前を返す
 */
export async function restoreUnsaved(
  notes: Repositories['notes'],
  synced: boolean,
  storage: Storage = localStorage,
  now: Date = new Date(),
): Promise<string[]> {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter(
    (key): key is string => key?.startsWith(PREFIX) === true,
  );
  const ids = new Set(keys.map((key) => key.slice(key.lastIndexOf(':') + 1)));
  const separated: string[] = [];
  for (const id of ids) {
    const note = await notes.get(id);
    if (note !== undefined && note.deletedAt == null) {
      const savedAt = Date.parse(note.updatedAt);
      const usable = (field: UnsavedField): UnsavedCopy | null => {
        const copy = readCopy(storage.getItem(keyOf(id, field)));
        return copy === null || savedAt > copy.at + GRACE_MS ? null : copy;
      };
      const title = usable('title');
      const body = usable('body');
      const same =
        (title === null || title.value === note.title) &&
        (body === null || body.value === note.body);
      const recent = now.getTime() - Math.max(title?.at ?? 0, body?.at ?? 0) < RECENT_MS;
      if (synced && !recent) {
        if (!same) {
          const name = `${title?.value ?? note.title}（書きかけ）`;
          await notes.create({
            title: name,
            body: body?.value ?? note.body,
            folderId: note.folderId,
            parentId: note.parentId ?? null,
          });
          separated.push(name);
        }
      } else if (!same || (synced && (title !== null || body !== null))) {
        // 中身が同じでも、同期の送る予定に入る前に閉じたかもしれないので、同期しているなら保存し直す。
        // 1 回でまとめて戻す（別々に戻すと、1 つめで更新日時が新しくなり、2 つめを戻せない）
        await notes.update(id, {
          ...(title === null ? {} : { title: title.value }),
          ...(body === null ? {} : { body: body.value }),
        });
      }
    }
    storage.removeItem(keyOf(id, 'title'));
    storage.removeItem(keyOf(id, 'body'));
  }
  return separated;
}
