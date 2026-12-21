import type { TaskField } from './types';

/** 項目の表示名（絞り込み・並び替えのメニューで使う） */
export const COLUMN_LABELS: Record<TaskField, string> = {
  title: 'タイトル',
  status: 'ステータス',
  dueDate: '期日',
  startDate: '開始日',
  tags: 'タグ',
  project: 'プロジェクト',
  createdAt: '作成日時',
  updatedAt: '更新日時',
  completedAt: '完了日時',
};
