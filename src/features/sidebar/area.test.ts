import { describe, expect, it } from 'vitest';
import { areaOf } from './area';

describe('areaOf', () => {
  it('ノート・カレンダー・設定の画面を見分け、ほかはタスクにする', () => {
    expect(areaOf('/notes')).toBe('notes');
    expect(areaOf('/notes/folders/abc')).toBe('notes');
    expect(areaOf('/calendar')).toBe('calendar');
    expect(areaOf('/')).toBe('tasks');
    expect(areaOf('/projects/p1')).toBe('tasks');
    expect(areaOf('/settings')).toBe('settings');
    expect(areaOf('/settings/tags')).toBe('settings');
    expect(areaOf('/inbox')).toBe('capture');
    expect(areaOf('/capture')).toBe('capture');
    expect(areaOf('/notebook')).toBe('tasks');
  });
});
