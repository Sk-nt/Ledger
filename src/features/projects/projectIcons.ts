// JSX を使わない .ts にして、部品以外も書き出せるようにしている（Fast Refresh の lint のため）
import {
  AlarmClock,
  Book,
  BookOpen,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CalendarDays,
  Camera,
  Car,
  ChartColumn,
  CircleCheck,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Code,
  Coffee,
  Dumbbell,
  FileText,
  Flag,
  Folder,
  FolderOpen,
  Gift,
  GraduationCap,
  Heart,
  House,
  Laptop,
  Lightbulb,
  ListChecks,
  ListTodo,
  Mail,
  MessageCircle,
  Music,
  Notebook,
  NotebookPen,
  Palette,
  PiggyBank,
  Pin,
  Plane,
  Rocket,
  ShoppingCart,
  SquareCheckBig,
  Star,
  Tag,
  Target,
  Timer,
  Trophy,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Project } from '../../domain/types';

/**
 * プロジェクトのアイコン（2026-12-21 の依頼）。タスク・カレンダー・ノートでよく使う Lucide のアイコン 50 個から選ぶか、
 * 絵文字を自由に入れる。Project.icon には、Lucide なら「lucide:名前」、絵文字ならその文字を入れる（空ならフォルダ）
 */
export const PROJECT_ICONS: readonly { key: string; label: string; Icon: LucideIcon }[] = [
  { key: 'folder', label: 'フォルダ', Icon: Folder },
  { key: 'folder-open', label: '開いたフォルダ', Icon: FolderOpen },
  { key: 'briefcase', label: '仕事', Icon: Briefcase },
  { key: 'building', label: '会社', Icon: Building2 },
  { key: 'house', label: '家', Icon: House },
  { key: 'list-todo', label: 'やること', Icon: ListTodo },
  { key: 'list-checks', label: 'チェックリスト', Icon: ListChecks },
  { key: 'square-check', label: 'チェック', Icon: SquareCheckBig },
  { key: 'circle-check', label: '完了', Icon: CircleCheck },
  { key: 'clipboard-list', label: '一覧', Icon: ClipboardList },
  { key: 'clipboard-check', label: '確認', Icon: ClipboardCheck },
  { key: 'calendar', label: 'カレンダー', Icon: Calendar },
  { key: 'calendar-days', label: '日程', Icon: CalendarDays },
  { key: 'calendar-clock', label: '予定', Icon: CalendarClock },
  { key: 'clock', label: '時計', Icon: Clock },
  { key: 'alarm-clock', label: '目覚まし', Icon: AlarmClock },
  { key: 'timer', label: 'タイマー', Icon: Timer },
  { key: 'notebook', label: 'ノート', Icon: Notebook },
  { key: 'notebook-pen', label: 'メモ', Icon: NotebookPen },
  { key: 'book', label: '本', Icon: Book },
  { key: 'book-open', label: '読書', Icon: BookOpen },
  { key: 'file-text', label: '文書', Icon: FileText },
  { key: 'bookmark', label: 'しおり', Icon: Bookmark },
  { key: 'tag', label: 'タグ', Icon: Tag },
  { key: 'pin', label: 'ピン', Icon: Pin },
  { key: 'flag', label: '旗', Icon: Flag },
  { key: 'star', label: '星', Icon: Star },
  { key: 'heart', label: 'ハート', Icon: Heart },
  { key: 'target', label: '目標', Icon: Target },
  { key: 'lightbulb', label: 'アイデア', Icon: Lightbulb },
  { key: 'rocket', label: 'ロケット', Icon: Rocket },
  { key: 'trophy', label: 'トロフィー', Icon: Trophy },
  { key: 'chart', label: 'グラフ', Icon: ChartColumn },
  { key: 'graduation-cap', label: '勉強', Icon: GraduationCap },
  { key: 'code', label: 'コード', Icon: Code },
  { key: 'laptop', label: 'パソコン', Icon: Laptop },
  { key: 'mail', label: 'メール', Icon: Mail },
  { key: 'message', label: 'メッセージ', Icon: MessageCircle },
  { key: 'users', label: 'チーム', Icon: Users },
  { key: 'shopping-cart', label: '買い物', Icon: ShoppingCart },
  { key: 'wallet', label: 'お金', Icon: Wallet },
  { key: 'piggy-bank', label: '貯金', Icon: PiggyBank },
  { key: 'gift', label: 'プレゼント', Icon: Gift },
  { key: 'plane', label: '旅行', Icon: Plane },
  { key: 'car', label: '車', Icon: Car },
  { key: 'dumbbell', label: '運動', Icon: Dumbbell },
  { key: 'coffee', label: 'コーヒー', Icon: Coffee },
  { key: 'music', label: '音楽', Icon: Music },
  { key: 'camera', label: 'カメラ', Icon: Camera },
  { key: 'palette', label: 'デザイン', Icon: Palette },
];

const LUCIDE_PREFIX = 'lucide:';

/** Lucide のアイコンを Project.icon に入れる形にする */
export function lucideIconValue(key: string): string {
  return `${LUCIDE_PREFIX}${key}`;
}

/** Project.icon が指す Lucide のアイコン（絵文字なら null。空ならフォルダ） */
export function lucideIconOf(icon: string): (typeof PROJECT_ICONS)[number] | null {
  const fallback = PROJECT_ICONS[0] ?? null;
  if (icon === '') return fallback;
  if (!icon.startsWith(LUCIDE_PREFIX)) return null;
  const key = icon.slice(LUCIDE_PREFIX.length);
  return PROJECT_ICONS.find((item) => item.key === key) ?? fallback;
}

/** 文字だけで出す所（見出し・選択肢・検索）の名前。絵文字なら前に付け、Lucide のアイコンは付けない */
export function projectLabel(project: Pick<Project, 'icon' | 'name'>): string {
  return lucideIconOf(project.icon) === null ? `${project.icon} ${project.name}` : project.name;
}
