import { describe, expect, it } from 'vitest';
import {
  MAIN_LIST,
  eventColor,
  eventListId,
  knownListId,
  nextListColor,
  shownEvents,
  shownTasks,
} from './calendarLists';
import { autoColorOf } from './taskColor';
import type { CalendarList } from './types';

const work: CalendarList = { ...MAIN_LIST, id: 'work', name: '仕事', color: 'green', order: 1 };
const lists = [MAIN_LIST, work];

describe('カレンダーのリスト', () => {
  it('リストを決めていない予定はメイン', () => {
    expect(eventListId({})).toBe('main');
    expect(eventListId({ listId: null })).toBe('main');
    expect(eventListId({ listId: 'work' })).toBe('work');
  });

  it('予定の色は、選んだ色があればそれ、なければリストの色', () => {
    const event = { id: 'a', color: null, colorFollows: true };
    expect(eventColor({ ...event, color: 'red' }, lists)).toBe('red');
    expect(eventColor({ ...event, listId: 'work' }, lists)).toBe('green');
    // 決めていない・消えたリストは、メインの色
    expect(eventColor(event, lists)).toBe('blue');
    expect(eventColor({ ...event, listId: 'gone' }, lists)).toBe('blue');
    // 前からある色なしの予定は、ID ごとの色のまま
    expect(eventColor({ id: 'a', color: null, listId: 'work' }, lists)).toBe(autoColorOf('a'));
  });

  it('消えたリストはメインとして扱う', () => {
    expect(knownListId('gone', lists)).toBe('main');
    expect(knownListId('work', lists)).toBe('work');
  });

  it('隠したリストの予定・タスクを除く', () => {
    const events = [{ listId: null }, { listId: 'work' }, { listId: 'gone' }];
    expect(shownEvents(events, lists, ['work'])).toEqual([{ listId: null }, { listId: 'gone' }]);
    expect(shownEvents(events, lists, ['main'])).toEqual([{ listId: 'work' }]);
    const tasks = [{ calendarListId: 'work' }, {}];
    expect(shownTasks(tasks, lists, ['work'])).toEqual([{}]);
  });

  it('新しいリストには、まだ使っていない色を選ぶ', () => {
    expect(nextListColor(lists)).not.toBe('green');
    expect(nextListColor(lists)).not.toBe(MAIN_LIST.color);
  });
});
