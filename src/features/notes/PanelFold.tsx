import { useId, type ReactNode } from 'react';
import {
  CaretDownIcon as ChevronDown,
  CaretRightIcon as ChevronRight,
} from '../../components/icons';
import { toggleNotePanelFold, useNotePanelFold, type NotePanelFold } from '../../state/notePanel';

/**
 * ノートの右のパネルの、折りたためる項目（フォルダ・関連タスク。2026-12-25 の依頼）。
 * 閉じていても中身の見当がつくよう、見出しの右に今の値（フォルダの名前・件数）を出す
 */
export function PanelFold({
  name,
  title,
  summary,
  children,
}: {
  name: NotePanelFold;
  title: string;
  summary: string;
  children: ReactNode;
}) {
  const open = useNotePanelFold(name);
  const id = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section aria-labelledby={`${id}-title`}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => {
            toggleNotePanelFold(name);
          }}
          className="-mx-2 flex min-h-9 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-paper-sunken"
        >
          <span id={`${id}-title`} className="shrink-0 font-medium text-ink">
            {title}
          </span>
          <span title={summary} className="ml-auto min-w-0 truncate text-xs text-ink-muted">
            {summary}
          </span>
          <Chevron aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
        </button>
      </h2>
      {open && (
        <div id={`${id}-body`} className="space-y-2 pt-1 pb-3">
          {children}
        </div>
      )}
    </section>
  );
}
