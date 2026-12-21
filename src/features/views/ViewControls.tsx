import { cx } from '../../lib/cx';
import { useDisplayPrefs } from '../../state/displayPrefs';
import type { TaskLayout } from '../../state/displayPrefsSchema';

// 文字だけで並べる（2026-12-18 の依頼でアイコンを外した）
const LAYOUTS: { value: TaskLayout; label: string }[] = [
  { value: 'board', label: 'ボード' },
  { value: 'calendar', label: 'カレンダー' },
  { value: 'timeline', label: 'タイムライン' },
];

/**
 * 表示形式（ボード／カレンダー／タイムライン）の切り替え。セグメンテッドコントロール
 * （2026-12-18 の依頼で、下線のタブから変えた）。くぼんだ台の上に、選んでいる 1 つだけ白い札を浮かせる
 */
export function LayoutSwitcher({
  value,
  onChange,
}: {
  value: TaskLayout;
  onChange: (layout: TaskLayout) => void;
}) {
  const index = Math.max(
    0,
    LAYOUTS.findIndex((layout) => layout.value === value),
  );
  return (
    <div
      role="group"
      aria-label="表示形式"
      // 3 つを同じ幅に並べ、白い札は CSS の transform だけで選んだ所へすべらせる（2026-12-21 の依頼）
      className="relative inline-grid shrink-0 grid-cols-3 rounded-lg bg-paper-sunken p-0.5 ring-1 ring-line"
    >
      <span
        aria-hidden="true"
        style={{ transform: `translateX(${String(index * 100)}%)` }}
        className="absolute inset-y-0.5 left-0.5 w-[calc((100%_-_0.25rem)/3)] rounded-md bg-paper-raised shadow-sm ring-1 ring-line transition-transform duration-200 ease-out"
      />
      {LAYOUTS.map(({ value: layout, label }) => {
        const selected = value === layout;
        return (
          <button
            key={layout}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              onChange(layout);
            }}
            className={cx(
              'relative inline-flex min-h-8 items-center justify-center rounded-md px-3 text-sm transition-colors',
              selected ? 'font-medium text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * タスクの画面の見出しの右（丸い＋の左）に置く、表示形式の切り替え（2026-12-18 の依頼で上のバーから移した）。
 * 選んだ表示形式は、すべてのタスク・期限切れ・完了・プロジェクトで共通
 */
export function TaskLayoutSwitcher() {
  const prefs = useDisplayPrefs();
  return (
    <LayoutSwitcher
      value={prefs.layout ?? 'board'}
      onChange={(layout) => {
        prefs.setLayout(layout);
      }}
    />
  );
}
