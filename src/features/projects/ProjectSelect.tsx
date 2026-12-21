import { activeProjects } from '../../domain/projects';
import type { Project } from '../../domain/types';
import { useProjects } from '../../state/liveData';
import { projectLabel } from './projectIcons';

interface ProjectSelectProps {
  value: string | null;
  onChange: (projectId: string | null) => void;
  id?: string;
  label?: string;
  className?: string;
  /** 未設定の選択肢の表示 */
  noneLabel?: string;
}

function optionLabel(project: Project): string {
  const name = projectLabel(project);
  return project.archived ? `${name}（アーカイブ）` : name;
}

/** プロジェクトを選ぶ。アーカイブしたものは、選ばれているときだけ出す */
export function ProjectSelect({
  value,
  onChange,
  id,
  label,
  className,
  noneLabel = 'なし',
}: ProjectSelectProps) {
  const projects = useProjects();
  const all = projects.status === 'ready' ? projects.data : [];
  const current = all.find((project) => project.id === value);
  const options = activeProjects(all);
  if (current?.archived) options.push(current);

  return (
    <select
      id={id}
      aria-label={label}
      value={value ?? ''}
      onChange={(event) => {
        onChange(event.target.value === '' ? null : event.target.value);
      }}
      className={className}
    >
      <option value="">{noneLabel}</option>
      {options.map((project) => (
        <option key={project.id} value={project.id}>
          {optionLabel(project)}
        </option>
      ))}
    </select>
  );
}
