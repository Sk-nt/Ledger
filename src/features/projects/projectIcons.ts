// JSX を使わない .ts にして、部品以外も書き出せるようにしている（Fast Refresh の lint のため）
import {
  Activity,
  AlarmClock,
  Apple,
  Archive,
  AtSign,
  Bike,
  Book,
  BookOpen,
  Bookmark,
  Briefcase,
  Building2,
  Bus,
  Calendar,
  CalendarClock,
  CalendarDays,
  Camera,
  Car,
  ChartColumn,
  ClipboardList,
  Clock,
  Code,
  Coffee,
  Dumbbell,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Footprints,
  Gamepad2,
  GraduationCap,
  Heart,
  HeartPulse,
  Hourglass,
  House,
  Inbox,
  Laptop,
  Lightbulb,
  ListChecks,
  ListTodo,
  Luggage,
  Mail,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Moon,
  Mountain,
  Music,
  Notebook,
  Palette,
  PawPrint,
  Phone,
  PiggyBank,
  Pill,
  Pin,
  Plane,
  Presentation,
  Send,
  Shirt,
  ShoppingCart,
  Sprout,
  Sun,
  Tag,
  Tent,
  Timer,
  TrainFront,
  User,
  Users,
  Utensils,
  Video,
  Wallet,
  WashingMachine,
  type LucideIcon,
} from 'lucide-react';
import type { Project } from '../../domain/types';

export interface ProjectIconItem {
  key: string;
  label: string;
  Icon: LucideIcon;
}

/**
 * プロジェクトの印に使う Lucide のアイコン（2026-12-21 の依頼で、ジャンルに分けて選び直した）。
 * Project.icon には「lucide:キー」を入れる
 */
export const PROJECT_ICON_GROUPS: readonly { label: string; icons: readonly ProjectIconItem[] }[] =
  [
    {
      label: '生活',
      icons: [
        { key: 'house', label: '家', Icon: House },
        { key: 'shopping-cart', label: '買い物', Icon: ShoppingCart },
        { key: 'utensils', label: '料理', Icon: Utensils },
        { key: 'shirt', label: '服', Icon: Shirt },
        { key: 'washing-machine', label: '洗濯', Icon: WashingMachine },
        { key: 'paw-print', label: 'ペット', Icon: PawPrint },
        { key: 'wallet', label: 'お金', Icon: Wallet },
        { key: 'piggy-bank', label: '貯金', Icon: PiggyBank },
      ],
    },
    {
      label: '仕事・学習',
      icons: [
        { key: 'briefcase', label: '仕事', Icon: Briefcase },
        { key: 'building', label: '会社', Icon: Building2 },
        { key: 'laptop', label: 'パソコン', Icon: Laptop },
        { key: 'code', label: 'コード', Icon: Code },
        { key: 'presentation', label: '発表', Icon: Presentation },
        { key: 'chart', label: 'グラフ', Icon: ChartColumn },
        { key: 'graduation-cap', label: '勉強', Icon: GraduationCap },
        { key: 'book-open', label: '読書', Icon: BookOpen },
        { key: 'lightbulb', label: 'アイデア', Icon: Lightbulb },
      ],
    },
    {
      label: '健康',
      icons: [
        { key: 'heart-pulse', label: '健康', Icon: HeartPulse },
        { key: 'dumbbell', label: '筋トレ', Icon: Dumbbell },
        { key: 'bike', label: '自転車', Icon: Bike },
        { key: 'footprints', label: '散歩', Icon: Footprints },
        { key: 'activity', label: '運動', Icon: Activity },
        { key: 'apple', label: '食事', Icon: Apple },
        { key: 'pill', label: '薬', Icon: Pill },
        { key: 'moon', label: '睡眠', Icon: Moon },
      ],
    },
    {
      label: 'コミュニケーション',
      icons: [
        { key: 'mail', label: 'メール', Icon: Mail },
        { key: 'message', label: 'メッセージ', Icon: MessageCircle },
        { key: 'phone', label: '電話', Icon: Phone },
        { key: 'video', label: 'ビデオ通話', Icon: Video },
        { key: 'send', label: '送信', Icon: Send },
        { key: 'at-sign', label: 'アカウント', Icon: AtSign },
        { key: 'user', label: '人', Icon: User },
        { key: 'users', label: 'チーム', Icon: Users },
      ],
    },
    {
      label: '整理',
      icons: [
        { key: 'folder', label: 'フォルダ', Icon: Folder },
        { key: 'folder-open', label: '開いたフォルダ', Icon: FolderOpen },
        { key: 'archive', label: '保管', Icon: Archive },
        { key: 'inbox', label: '受け箱', Icon: Inbox },
        { key: 'list-todo', label: 'やること', Icon: ListTodo },
        { key: 'list-checks', label: 'チェックリスト', Icon: ListChecks },
        { key: 'clipboard-list', label: '一覧', Icon: ClipboardList },
        { key: 'file-text', label: '文書', Icon: FileText },
        { key: 'notebook', label: 'ノート', Icon: Notebook },
        { key: 'tag', label: 'タグ', Icon: Tag },
        { key: 'bookmark', label: 'しおり', Icon: Bookmark },
        { key: 'pin', label: 'ピン', Icon: Pin },
      ],
    },
    {
      label: '時間',
      icons: [
        { key: 'calendar', label: 'カレンダー', Icon: Calendar },
        { key: 'calendar-days', label: '日程', Icon: CalendarDays },
        { key: 'calendar-clock', label: '予定', Icon: CalendarClock },
        { key: 'clock', label: '時計', Icon: Clock },
        { key: 'alarm-clock', label: '目覚まし', Icon: AlarmClock },
        { key: 'timer', label: 'タイマー', Icon: Timer },
        { key: 'hourglass', label: '砂時計', Icon: Hourglass },
        { key: 'sun', label: '毎日', Icon: Sun },
      ],
    },
    {
      label: '趣味',
      icons: [
        { key: 'music', label: '音楽', Icon: Music },
        { key: 'camera', label: '写真', Icon: Camera },
        { key: 'palette', label: '絵', Icon: Palette },
        { key: 'gamepad', label: 'ゲーム', Icon: Gamepad2 },
        { key: 'film', label: '映画', Icon: Film },
        { key: 'book', label: '本', Icon: Book },
        { key: 'coffee', label: 'カフェ', Icon: Coffee },
        { key: 'sprout', label: '園芸', Icon: Sprout },
        { key: 'heart', label: '好きなこと', Icon: Heart },
      ],
    },
    {
      label: 'お出かけ',
      icons: [
        { key: 'plane', label: '飛行機', Icon: Plane },
        { key: 'train', label: '電車', Icon: TrainFront },
        { key: 'bus', label: 'バス', Icon: Bus },
        { key: 'car', label: '車', Icon: Car },
        { key: 'map-pin', label: '場所', Icon: MapPin },
        { key: 'map', label: '地図', Icon: MapIcon },
        { key: 'luggage', label: '旅行', Icon: Luggage },
        { key: 'tent', label: 'キャンプ', Icon: Tent },
        { key: 'mountain', label: '山', Icon: Mountain },
      ],
    },
  ];

const ALL_ICONS = PROJECT_ICON_GROUPS.flatMap((group) => group.icons);

const LUCIDE_PREFIX = 'lucide:';

/** Lucide のアイコンを Project.icon に入れる形にする */
export function lucideIconValue(key: string): string {
  return `${LUCIDE_PREFIX}${key}`;
}

/**
 * プロジェクトの印の種類（2026-12-21）：Project.icon が空なら色の丸（Project.color）、
 * 「lucide:キー」なら Lucide のアイコン、それ以外は絵文字。知らないキーの Lucide は色の丸にする
 */
export type ProjectMark =
  | { kind: 'color' }
  | { kind: 'lucide'; item: ProjectIconItem }
  | { kind: 'emoji'; text: string };

export function projectMarkOf(icon: string): ProjectMark {
  if (icon === '') return { kind: 'color' };
  if (!icon.startsWith(LUCIDE_PREFIX)) return { kind: 'emoji', text: icon };
  const key = icon.slice(LUCIDE_PREFIX.length);
  const item = ALL_ICONS.find((candidate) => candidate.key === key);
  return item ? { kind: 'lucide', item } : { kind: 'color' };
}

/** 文字だけで出す所（見出し・選択肢・検索）の名前。絵文字なら前に付け、色の丸・Lucide は付けない */
export function projectLabel(project: Pick<Project, 'icon' | 'name'>): string {
  const mark = projectMarkOf(project.icon);
  return mark.kind === 'emoji' ? `${mark.text} ${project.name}` : project.name;
}
