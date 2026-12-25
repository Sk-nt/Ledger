import { describe, expect, it } from 'vitest';
import {
  childFolders,
  folderDescendantIds,
  folderLabel,
  folderPath,
  isHtmlBody,
  noteBodyText,
  noteTitle,
  notesForTask,
  notesOfPreviousRun,
  pagesOf,
  rootNoteOf,
  sortNotes,
  topLevelNotes,
} from './notes';
import type { Note, NoteFolder } from './types';

function folder(id: string, parentId: string | null, order = 1): NoteFolder {
  return {
    id,
    name: id,
    parentId,
    order,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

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

// 仕事 ─ 会議 ─ 週次、仕事 ─ 資料、私用
const folders = [
  folder('仕事', null, 1),
  folder('私用', null, 2),
  folder('会議', '仕事', 1),
  folder('資料', '仕事', 2),
  folder('週次', '会議', 1),
];

describe('前の回のノート', () => {
  const run = (id: string, recurrenceSourceId: string | null) => ({ id, recurrenceSourceId });
  const tasks = [run('10月', null), run('11月', '10月'), run('12月', '11月')];

  it('いちばん近い、ノートのある回のものを返す', () => {
    const notes = [note('手順書', { taskIds: ['10月'] }), note('無関係', { taskIds: ['別'] })];
    expect(notesOfPreviousRun(notes, tasks, run('12月', '11月')).map((n) => n.id)).toEqual([
      '手順書',
    ]);
    const newer = [...notes, note('11月の記録', { taskIds: ['11月'] })];
    expect(notesOfPreviousRun(newer, tasks, run('12月', '11月')).map((n) => n.id)).toEqual([
      '11月の記録',
    ]);
  });

  it('今の回にも紐づいているノートと、はじめての回では出さない', () => {
    const notes = [note('手順書', { taskIds: ['11月', '12月'] })];
    expect(notesOfPreviousRun(notes, tasks, run('12月', '11月'))).toEqual([]);
    expect(notesOfPreviousRun(notes, tasks, run('10月', null))).toEqual([]);
  });
});

describe('フォルダ', () => {
  it('中のフォルダを孫まで集める', () => {
    expect(folderDescendantIds('仕事', folders).sort()).toEqual(['会議', '資料', '週次'].sort());
    expect(folderDescendantIds('私用', folders)).toEqual([]);
  });

  it('最上位からのパスを返す', () => {
    expect(folderPath('週次', folders).map((f) => f.id)).toEqual(['仕事', '会議', '週次']);
  });

  it('すぐ下のフォルダを並び順で返す', () => {
    expect(childFolders(null, folders).map((f) => f.id)).toEqual(['仕事', '私用']);
    expect(childFolders('仕事', folders).map((f) => f.id)).toEqual(['会議', '資料']);
  });
});

describe('ノート', () => {
  it('タイトルが空なら「無題のノート」', () => {
    expect(noteTitle(note('a', { title: '  ' }))).toBe('無題のノート');
  });

  it('タスクを紐づけたノートを、更新が新しい順に返す', () => {
    const notes = [
      note('古い', { taskIds: ['t1'], updatedAt: '2026-12-01T00:00:00.000Z' }),
      note('関係なし', { taskIds: ['t2'] }),
      note('新しい', { taskIds: ['t1', 't2'], updatedAt: '2026-12-05T00:00:00.000Z' }),
    ];
    expect(notesForTask(notes, 't1').map((n) => n.id)).toEqual(['新しい', '古い']);
  });
  it('ピン留めしたノートを先に、その中は更新が新しい順に並べる', () => {
    const notes = [
      note('新しい', { updatedAt: '2026-12-05T00:00:00.000Z' }),
      note('ピン・古い', { pinned: true, updatedAt: '2026-12-01T00:00:00.000Z' }),
      note('ピン・新しい', { pinned: true, updatedAt: '2026-12-03T00:00:00.000Z' }),
      note('外した', { pinned: false, updatedAt: '2026-12-04T00:00:00.000Z' }),
    ];
    expect(sortNotes(notes).map((n) => n.id)).toEqual([
      'ピン・新しい',
      'ピン・古い',
      '新しい',
      '外した',
    ]);
  });
});

describe('本文の文字', () => {
  it('書式つき（HTML）の本文はタグを落とし、文字の参照を戻す', () => {
    const body = '<h2>議題</h2><p><strong>予算</strong> &amp; 日程 &lt;仮&gt;</p>';
    expect(isHtmlBody(body)).toBe(true);
    expect(noteBodyText(body)).toBe('議題 予算 & 日程 <仮>');
  });

  it('前に Markdown で書いた本文は、記号を落とす', () => {
    expect(isHtmlBody('# 議題\n- 予算')).toBe(false);
    expect(noteBodyText('# 議題\n- **予算**')).toBe('議題 予算');
  });
});

describe('フォルダの名前', () => {
  it('上の階層から「 / 」でつなぐ', () => {
    const at = '2026-12-15T00:00:00.000Z';
    const folders: NoteFolder[] = [
      { id: 'a', name: '仕事', parentId: null, order: 1, createdAt: at, updatedAt: at },
      { id: 'b', name: '会議', parentId: 'a', order: 1, createdAt: at, updatedAt: at },
    ];
    expect(folderLabel('b', folders)).toBe('仕事 / 会議');
  });
});

describe('ページ', () => {
  const root = note('root');
  const second = note('p2', { parentId: 'root', createdAt: '2026-12-03T00:00:00.000Z' });
  const first = note('p1', { parentId: 'root', createdAt: '2026-12-02T00:00:00.000Z' });
  const other = note('other');
  const all = [root, second, first, other];

  it('ページはノートの一覧に出さない', () => {
    expect(topLevelNotes(all).map((n) => n.id)).toEqual(['root', 'other']);
  });

  it('ノートのページを、作った順に並べる', () => {
    expect(pagesOf('root', all).map((n) => n.id)).toEqual(['p1', 'p2']);
    expect(pagesOf('other', all)).toEqual([]);
  });

  it('ページの親のノートを探す（ふつうのノートはそれ自身）', () => {
    expect(rootNoteOf(first, all)?.id).toBe('root');
    expect(rootNoteOf(other, all)?.id).toBe('other');
    expect(rootNoteOf(note('lost', { parentId: 'gone' }), all)).toBeUndefined();
  });
});
