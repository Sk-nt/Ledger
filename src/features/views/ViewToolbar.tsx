import { useProjects, useStatuses, useTags } from '../../state/liveData';
import { CompactBar, FilterBar, SortBar } from './query/QueryBars';
import type { ViewSettings } from './viewSettings';

/**
 * フィルターの行と、その下の並び替えの行（並び替えはボードだけ。カレンダー・タイムラインは日付で並ぶので
 * 出さない。2026-12-17 の依頼）。欄の幅が狭いときは 1 行にまとめ、入りきらないものはフィルターと
 * 並び替えのアイコンから操作する（2026-12-24 の依頼）。画面ではなく欄の幅で切り替えるので、
 * 左右のパネルで狭くなったときも崩れない
 */
export function ViewToolbar({
  settings,
  onChange,
}: {
  settings: ViewSettings;
  onChange: (settings: ViewSettings) => void;
}) {
  const statuses = useStatuses();
  const tags = useTags();
  const projects = useProjects();
  const { query } = settings;
  const filterProps = {
    filters: query.filters,
    statuses: statuses.status === 'ready' ? statuses.data : [],
    tags: tags.status === 'ready' ? tags.data : [],
    projects: projects.status === 'ready' ? projects.data : [],
    onChange: (filters: ViewSettings['query']['filters']) => {
      onChange({ ...settings, query: { ...query, filters } });
    },
  };
  const sortProps =
    settings.layout === 'board'
      ? {
          sorts: query.sorts,
          onChange: (sorts: ViewSettings['query']['sorts']) => {
            onChange({ ...settings, query: { ...query, sorts } });
          },
        }
      : null;

  return (
    <div role="group" aria-label="表示の設定" className="@container mb-3">
      <div className="hidden space-y-2 @xl:block">
        <FilterBar {...filterProps} />
        {sortProps && <SortBar {...sortProps} />}
      </div>
      <div className="@xl:hidden">
        <CompactBar filter={filterProps} sort={sortProps} />
      </div>
    </div>
  );
}
