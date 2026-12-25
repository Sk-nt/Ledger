import { describe, expect, it } from 'vitest';
import { conflictCopiesOf, conflictCopyTitle, titleWithoutConflict } from './noteConflicts';
import type { Note } from './types';

function note(id: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    title: id,
    body: '',
    folderId: null,
    taskIds: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('控えの題名', () => {
  it('「（別の端末の控え）」を付け、もう付いていたら重ねない', () => {
    expect(conflictCopyTitle('議事録')).toBe('議事録（別の端末の控え）');
    expect(conflictCopyTitle('議事録（別の端末の控え）')).toBe('議事録（別の端末の控え）');
  });

  it('題名が空なら「無題のノート」の控えにする', () => {
    expect(conflictCopyTitle('')).toBe('無題のノート（別の端末の控え）');
    expect(conflictCopyTitle('  ')).toBe('無題のノート（別の端末の控え）');
  });

  it('外すと元の題名に戻り、書き換えた題名はそのまま', () => {
    expect(titleWithoutConflict('議事録（別の端末の控え）')).toBe('議事録');
    expect(titleWithoutConflict('無題のノート（別の端末の控え）')).toBe('');
    expect(titleWithoutConflict('書き換えた題名')).toBe('書き換えた題名');
  });
});

describe('conflictCopiesOf', () => {
  it('ゴミ箱に入っていない控えを、新しい順に返す', () => {
    const notes = [
      note('元'),
      note('古い', { conflictOf: '元', createdAt: '2026-12-02T00:00:00.000Z' }),
      note('新しい', { conflictOf: '元', createdAt: '2026-12-03T00:00:00.000Z' }),
      note('ゴミ箱', { conflictOf: '元', deletedAt: '2026-12-04T00:00:00.000Z' }),
      note('ほかの控え', { conflictOf: '別' }),
      note('ふつう', { conflictOf: null }),
    ];
    expect(conflictCopiesOf('元', notes).map((copy) => copy.id)).toEqual(['新しい', '古い']);
    expect(conflictCopiesOf('ふつう', notes)).toEqual([]);
  });
});
