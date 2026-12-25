import { describe, expect, it } from 'vitest';
import { autoColorOf, ownColor, taskColor } from './taskColor';

const projects = [{ id: 'p1', color: 'green' as const }];
const follows = { id: 'a', color: null, colorFollows: true, projectId: null };

describe('taskColor', () => {
  it('選んだ色があればその色（細かく決めた色も）', () => {
    expect(taskColor({ ...follows, projectId: 'p1', color: 'red' }, projects)).toBe('red');
    expect(taskColor({ ...follows, color: '#12abef' }, projects)).toBe('#12abef');
  });

  it('選んでいなければプロジェクトの色。プロジェクトなし・見つからないときはグレー', () => {
    expect(taskColor({ ...follows, projectId: 'p1' }, projects)).toBe('green');
    expect(taskColor(follows, projects)).toBe('gray');
    expect(taskColor({ ...follows, projectId: 'gone' }, projects)).toBe('gray');
  });

  it('前からある色なしのものは、ID ごとの色のまま', () => {
    const old = { id: 'task-1', color: null, projectId: 'p1' };
    expect(taskColor(old, projects)).toBe(autoColorOf('task-1'));
    expect(ownColor(old)).toBe(autoColorOf('task-1'));
    expect(ownColor(follows)).toBeNull();
    const ids = Array.from({ length: 40 }, (_, i) => `task-${String(i)}`);
    expect(new Set(ids.map(autoColorOf)).size).toBeGreaterThan(3);
  });
});
