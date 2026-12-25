import { describe, expect, it } from 'vitest';
import { createOutbox } from './outbox';

function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => {
      map.clear();
    },
    getItem: (key) => map.get(key) ?? null,
    key: () => null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('outbox', () => {
  it('同じ記録は 1 件にまとめ、送ったあとに変わったものは残す', () => {
    const outbox = createOutbox(storage(), 'k');
    outbox.add('tasks', 'a');
    outbox.add('tasks', 'a');
    const [first] = outbox.pending();
    expect(outbox.pending()).toHaveLength(1);
    // 送っている間にまた変わった
    outbox.add('tasks', 'a');
    outbox.done('tasks', 'a', first?.seq ?? 0);
    expect(outbox.has('tasks', 'a')).toBe(true);
    const [second] = outbox.pending();
    outbox.done('tasks', 'a', second?.seq ?? 0);
    expect(outbox.pending()).toEqual([]);
  });

  it('まとめて入れ、まとめて消せる。送っている間に変わったものは残す', () => {
    const outbox = createOutbox(storage(), 'k');
    outbox.addAll('tasks', ['a', 'b', 'c']);
    const sent = outbox.pending();
    outbox.add('tasks', 'b');
    outbox.doneAll(sent);
    expect(outbox.pending().map((item) => item.id)).toEqual(['b']);
  });

  it('ID に / を含んでも読める', () => {
    const outbox = createOutbox(storage(), 'k');
    outbox.add('notes', 'a/b');
    expect(outbox.pending()[0]).toMatchObject({ table: 'notes', id: 'a/b' });
  });
});
