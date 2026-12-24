import { useState } from 'react';

/**
 * 横のパネルを動かす向き。開け閉めしたあとだけ 'in'・'out' になり、画面を開いたときは null（動かさない）。
 * パネルは閉じていても描いたまま隠しておき、押した瞬間に見せる（2026-12-24 の依頼）
 */
export function usePanelMotion(open: boolean): 'in' | 'out' | null {
  const [initial] = useState(open);
  const [moved, setMoved] = useState(false);
  if (open !== initial && !moved) setMoved(true);
  if (!moved && open === initial) return null;
  return open ? 'in' : 'out';
}
