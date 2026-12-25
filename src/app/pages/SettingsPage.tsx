import type { ReactNode } from 'react';
import { Navigate, useParams } from 'react-router';
import { PageHeader } from '../../components/PageHeader';
import { BackupSettings } from '../../features/settings/BackupSettings';
import { CalendarSettings } from '../../features/settings/CalendarSettings';
import { FormulaGuide } from '../../features/settings/FormulaGuide';
import { ProjectSettings } from '../../features/settings/ProjectSettings';
import { settingsSectionOf, type SettingsSectionId } from '../../features/settings/sections';
import { StatusSettings } from '../../features/settings/StatusSettings';
import { SyncSettings } from '../../features/settings/SyncSettings';
import { TagSettings } from '../../features/settings/TagSettings';
import { ColorSettings } from '../../features/settings/ColorSettings';
import { ThemeSettings } from '../../features/settings/ThemeSettings';
import { NotificationSettings } from '../../features/settings/NotificationSettings';
import { TrashSettings } from '../../features/settings/TrashSettings';
import { PageContainer } from './PageContainer';

const BODIES: Record<SettingsSectionId, () => ReactNode> = {
  account: () => <SyncSettings />,
  theme: () => (
    <div className="space-y-8">
      <ThemeSettings />
      <ColorSettings />
    </div>
  ),
  statuses: () => <StatusSettings />,
  tags: () => <TagSettings />,
  projects: () => <ProjectSettings />,
  workdays: () => <CalendarSettings />,
  formulas: () => <FormulaGuide />,
  backup: () => <BackupSettings />,
  trash: () => <TrashSettings />,
  notifications: () => <NotificationSettings />,
};

/**
 * 設定の画面。左のサイドパネルで区分を選び、1 つずつ開く（#/settings/<区分>）。
 * #/settings だけなら最初の区分（アカウント）を開く
 */
export function SettingsPage() {
  const params = useParams();
  const section = settingsSectionOf(params.section ?? 'account');
  if (section === null) return <Navigate to="/settings" replace />;
  return (
    <PageContainer>
      <PageHeader title="設定" />
      <section
        aria-labelledby="settings-section-heading"
        className="max-w-3xl border-t border-line py-6"
      >
        <h2 id="settings-section-heading" className="text-base font-medium text-ink">
          {section.title}
        </h2>
        <div className="mt-3">{BODIES[section.id]()}</div>
      </section>
    </PageContainer>
  );
}
