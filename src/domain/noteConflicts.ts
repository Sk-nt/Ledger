import type { ID, Note } from './types';

/*
 * 2 台で同じノートの本文を直したときの、もう一方の控え（2026-12-25）。
 * 控えはふつうのノートとして置き、conflictOf で元のノートを指す
 */

const COPY_SUFFIX = '（別の端末の控え）';
const UNTITLED = '無題のノート';

/** 控えのノートの題名。もう付いていたら重ねない */
export function conflictCopyTitle(title: string): string {
  const base = title.trim() === '' ? UNTITLED : title;
  return base.endsWith(COPY_SUFFIX) ? base : `${base}${COPY_SUFFIX}`;
}

/** 控えの題名から「（別の端末の控え）」を外す。書き換えてあって付いていなければ、そのまま返す */
export function titleWithoutConflict(title: string): string {
  const trimmed = title.trimEnd();
  if (!trimmed.endsWith(COPY_SUFFIX)) return title;
  const base = trimmed.slice(0, -COPY_SUFFIX.length);
  return base === UNTITLED ? '' : base;
}

/** そのノートに残っている控え（ゴミ箱に入っていないもの、新しい順） */
export function conflictCopiesOf(id: ID, notes: readonly Note[]): Note[] {
  return notes
    .filter((note) => note.conflictOf === id && note.id !== id && note.deletedAt == null)
    .sort((a, b) => {
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
      return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0;
    });
}
