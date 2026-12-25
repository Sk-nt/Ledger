// JSX を使わない .ts にして、部品以外も書き出せるようにしている（Fast Refresh の lint のため）
import {
  Archive as LuArchive,
  ArchiveArrowUp as LuArchiveArrowUp,
  ArrowDown as LuArrowDown,
  ArrowLeft as LuArrowLeft,
  ArrowRight as LuArrowRight,
  ArrowUp as LuArrowUp,
  ArrowUpDown as LuArrowUpDown,
  Bell as LuBell,
  BookOpen as LuBookOpen,
  Calendar as LuCalendar,
  CalendarCheck as LuCalendarCheck,
  CalendarDays as LuCalendarDays,
  CalendarPlus as LuCalendarPlus,
  CalendarX as LuCalendarX,
  Check as LuCheck,
  ClipboardCopy as LuClipboardCopy,
  ClipboardPaste as LuClipboardPaste,
  CloudOff as LuCloudOff,
  Copy as LuCopy,
  ChevronDown as LuChevronDown,
  ChevronLeft as LuChevronLeft,
  ChevronRight as LuChevronRight,
  ChevronUp as LuChevronUp,
  Circle as LuCircle,
  CircleCheck as LuCircleCheck,
  CircleCheckBig as LuCircleCheckBig,
  CircleExclamationPoint as LuCircleExclamationPoint,
  CircleQuestionMark as LuCircleQuestionMark,
  Clock as LuClock,
  Compass as LuCompass,
  CornerLeftUp as LuCornerLeftUp,
  Download as LuDownload,
  Eye as LuEye,
  EyeOff as LuEyeOff,
  Ellipsis as LuEllipsis,
  EllipsisVertical as LuEllipsisVertical,
  FileText as LuFileText,
  Folder as LuFolder,
  FolderOpen as LuFolderOpen,
  Funnel as LuFunnel,
  Highlighter as LuHighlighter,
  Italic as LuItalic,
  Keyboard as LuKeyboard,
  LayoutGrid as LuLayoutGrid,
  LayoutTemplate as LuLayoutTemplate,
  LetterB as LuLetterB,
  Link as LuLink,
  List as LuList,
  ListChecks as LuListChecks,
  ListCollapse as LuListCollapse,
  ListOrdered as LuListOrdered,
  ListTodo as LuListTodo,
  LoaderCircle as LuLoaderCircle,
  Menu as LuMenu,
  Monitor as LuMonitor,
  Moon as LuMoon,
  MouseLeft as LuMouseLeft,
  MouseRight as LuMouseRight,
  ClockExclamationPoint as LuClockExclamationPoint,
  PanelLeft as LuPanelLeft,
  Paperclip as LuPaperclip,
  PartyPopper as LuPartyPopper,
  Pencil as LuPencil,
  PencilLine as LuPencilLine,
  Pin as LuPin,
  PinOff as LuPinOff,
  Plus as LuPlus,
  Repeat as LuRepeat,
  RotateCcw as LuRotateCcw,
  RotateCwClock as LuRotateCwClock,
  Scissors as LuScissors,
  Search as LuSearch,
  SearchX as LuSearchX,
  Settings as LuSettings,
  Redo2 as LuRedo2,
  Square as LuSquare,
  SquareArrowUpRightExit as LuSquareArrowUpRightExit,
  SquareFunction as LuSquareFunction,
  Strikethrough as LuStrikethrough,
  Sun as LuSun,
  Table as LuTable,
  Tag as LuTag,
  TextAlignCenter as LuTextAlignCenter,
  TextAlignEnd as LuTextAlignEnd,
  TextAlignStart as LuTextAlignStart,
  TextQuote as LuTextQuote,
  Trash as LuTrash,
  Type as LuType,
  Underline as LuUnderline,
  Undo2 as LuUndo2,
  Upload as LuUpload,
  UserRound as LuUserRound,
  X as LuX,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';
import { createElement, forwardRef } from 'react';

/**
 * アプリで使うアイコン（Lucide。https://lucide.dev/ 2026-12-16 に Phosphor から置き換え）。
 * 名前はアプリの中で使ってきたもののまま（使う側を変えずに済むように）。
 * 大きさは文字と同じ 1em を基本にして、使う側の size-4 などで決める
 */
/**
 * 線の太さは、どの大きさでも画面上で同じ太さにそろえる（nonScalingStroke）。
 * 2026-12-16 に、よく使う 18 個のアイコンを 14〜24px・線 1〜2px の組み合わせで描き、
 * 縁が中間色になる画素の割合（にじみ）を測って決めた：
 * - 16px：線 2px で 47%、1.5px で 73%（Lucide そのままの 1.33px と同じくらい）、1px で 91%
 * - 24px：線 2px で 30%
 * 利用者の希望で、ふだんは細めの 1.5px にする（1px まで細くすると大きくにじむ）。
 * 左のアイコンの列（24px）だけは 2px（ActivityRail.tsx の RAIL_STROKE）
 */
function icon(Base: LucideIcon, name: string): LucideIcon {
  const Sized = forwardRef<SVGSVGElement, LucideProps>((props, ref) =>
    createElement(Base, { ref, size: '1em', strokeWidth: 1.5, nonScalingStroke: true, ...props }),
  );
  Sized.displayName = name;
  return Sized;
}

/** クラウドにつながっていない・同期が止まっている */
export const CloudSlashIcon = /*#__PURE__*/ icon(LuCloudOff, 'CloudSlashIcon');

/** タイムラインのタブ */
export const ArchiveIcon = /*#__PURE__*/ icon(LuArchive, 'ArchiveIcon');
export const ArrowCounterClockwiseIcon = /*#__PURE__*/ icon(
  LuRotateCcw,
  'ArrowCounterClockwiseIcon',
);
export const ArrowDownIcon = /*#__PURE__*/ icon(LuArrowDown, 'ArrowDownIcon');
export const ArrowElbowLeftUpIcon = /*#__PURE__*/ icon(LuCornerLeftUp, 'ArrowElbowLeftUpIcon');
export const ArrowLeftIcon = /*#__PURE__*/ icon(LuArrowLeft, 'ArrowLeftIcon');
export const ArrowRightIcon = /*#__PURE__*/ icon(LuArrowRight, 'ArrowRightIcon');
export const ArrowSquareOutIcon = /*#__PURE__*/ icon(
  LuSquareArrowUpRightExit,
  'ArrowSquareOutIcon',
);
export const ArrowUpIcon = /*#__PURE__*/ icon(LuArrowUp, 'ArrowUpIcon');
export const BoxArrowUpIcon = /*#__PURE__*/ icon(LuArchiveArrowUp, 'BoxArrowUpIcon');
/** カレンダー（左のアイコンの列） */
export const CalendarBlankIcon = /*#__PURE__*/ icon(LuCalendar, 'CalendarBlankIcon');
export const CalendarCheckIcon = /*#__PURE__*/ icon(LuCalendarCheck, 'CalendarCheckIcon');
export const CalendarDotsIcon = /*#__PURE__*/ icon(LuCalendarDays, 'CalendarDotsIcon');
export const CalendarPlusIcon = /*#__PURE__*/ icon(LuCalendarPlus, 'CalendarPlusIcon');
export const CalendarXIcon = /*#__PURE__*/ icon(LuCalendarX, 'CalendarXIcon');
/** ボードのタブ */
export const CardsIcon = /*#__PURE__*/ icon(LuLayoutGrid, 'CardsIcon');
export const CaretDownIcon = /*#__PURE__*/ icon(LuChevronDown, 'CaretDownIcon');
export const CaretLeftIcon = /*#__PURE__*/ icon(LuChevronLeft, 'CaretLeftIcon');
export const CaretRightIcon = /*#__PURE__*/ icon(LuChevronRight, 'CaretRightIcon');
export const CaretUpIcon = /*#__PURE__*/ icon(LuChevronUp, 'CaretUpIcon');
/** ノートの書式のボタン（2026-12-24） */
export const HighlighterIcon = /*#__PURE__*/ icon(LuHighlighter, 'HighlighterIcon');
export const LayoutTemplateIcon = /*#__PURE__*/ icon(LuLayoutTemplate, 'LayoutTemplateIcon');
export const ListChecksIcon = /*#__PURE__*/ icon(LuListChecks, 'ListChecksIcon');
export const ListCollapseIcon = /*#__PURE__*/ icon(LuListCollapse, 'ListCollapseIcon');
export const ScissorsIcon = /*#__PURE__*/ icon(LuScissors, 'ScissorsIcon');
export const TableIcon = /*#__PURE__*/ icon(LuTable, 'TableIcon');
export const CheckCircleIcon = /*#__PURE__*/ icon(LuCircleCheck, 'CheckCircleIcon');
export const CheckIcon = /*#__PURE__*/ icon(LuCheck, 'CheckIcon');
export const ClipboardCopyIcon = /*#__PURE__*/ icon(LuClipboardCopy, 'ClipboardCopyIcon');
export const ClipboardPasteIcon = /*#__PURE__*/ icon(LuClipboardPaste, 'ClipboardPasteIcon');
export const CopyIcon = /*#__PURE__*/ icon(LuCopy, 'CopyIcon');
/** タスク（左のアイコンの列） */
export const CheckSquareIcon = /*#__PURE__*/ icon(LuCircleCheckBig, 'CheckSquareIcon');
/** 書式のチェックボックス */
export const SquareIcon = /*#__PURE__*/ icon(LuSquare, 'SquareIcon');
export const UndoIcon = /*#__PURE__*/ icon(LuUndo2, 'UndoIcon');
export const RedoIcon = /*#__PURE__*/ icon(LuRedo2, 'RedoIcon');
export const CircleIcon = /*#__PURE__*/ icon(LuCircle, 'CircleIcon');
export const CircleNotchIcon = /*#__PURE__*/ icon(LuLoaderCircle, 'CircleNotchIcon');
export const ClockIcon = /*#__PURE__*/ icon(LuClock, 'ClockIcon');
export const CompassIcon = /*#__PURE__*/ icon(LuCompass, 'CompassIcon');
export const ConfettiIcon = /*#__PURE__*/ icon(LuPartyPopper, 'ConfettiIcon');
export const DownloadSimpleIcon = /*#__PURE__*/ icon(LuDownload, 'DownloadSimpleIcon');
export const FileTextIcon = /*#__PURE__*/ icon(LuFileText, 'FileTextIcon');
export const PaperclipIcon = /*#__PURE__*/ icon(LuPaperclip, 'PaperclipIcon');
export const FolderOpenIcon = /*#__PURE__*/ icon(LuFolderOpen, 'FolderOpenIcon');
export const FolderSimpleIcon = /*#__PURE__*/ icon(LuFolder, 'FolderSimpleIcon');
export const FunnelIcon = /*#__PURE__*/ icon(LuFunnel, 'FunnelIcon');
export const GearSixIcon = /*#__PURE__*/ icon(LuSettings, 'GearSixIcon');
export const LinkIcon = /*#__PURE__*/ icon(LuLink, 'LinkIcon');
/** 並び替え */
export const ArrowUpDownIcon = /*#__PURE__*/ icon(LuArrowUpDown, 'ArrowUpDownIcon');
export const KeyboardIcon = /*#__PURE__*/ icon(LuKeyboard, 'KeyboardIcon');
export const ListBulletsIcon = /*#__PURE__*/ icon(LuList, 'ListBulletsIcon');
/** すべてのタスク */
export const ListDashesIcon = /*#__PURE__*/ icon(LuListTodo, 'ListDashesIcon');
/** ≡ のメニュー */
export const ListIcon = /*#__PURE__*/ icon(LuMenu, 'ListIcon');
export const ListNumbersIcon = /*#__PURE__*/ icon(LuListOrdered, 'ListNumbersIcon');
export const MagnifyingGlassIcon = /*#__PURE__*/ icon(LuSearch, 'MagnifyingGlassIcon');
export const MagnifyingGlassMinusIcon = /*#__PURE__*/ icon(LuSearchX, 'MagnifyingGlassMinusIcon');
export const MonitorIcon = /*#__PURE__*/ icon(LuMonitor, 'MonitorIcon');
export const MouseLeftIcon = /*#__PURE__*/ icon(LuMouseLeft, 'MouseLeftIcon');
export const MouseRightIcon = /*#__PURE__*/ icon(LuMouseRight, 'MouseRightIcon');
export const MoonIcon = /*#__PURE__*/ icon(LuMoon, 'MoonIcon');
/** ノート（一覧・検索・関連ノート） */
export const NoteIcon = /*#__PURE__*/ icon(LuBookOpen, 'NoteIcon');
/** ノート（左のアイコンの列） */
export const NotebookIcon = /*#__PURE__*/ icon(LuBookOpen, 'NotebookIcon');
/** あとで（Inbox のカードのメニュー） */
export const RotateCwClockIcon = /*#__PURE__*/ icon(LuRotateCwClock, 'RotateCwClockIcon');
/** 三点リーダー（カードのメニュー） */
export const EllipsisIcon = /*#__PURE__*/ icon(LuEllipsis, 'EllipsisIcon');
export const EllipsisVerticalIcon = /*#__PURE__*/ icon(LuEllipsisVertical, 'EllipsisVerticalIcon');
export const EyeIcon = /*#__PURE__*/ icon(LuEye, 'EyeIcon');
export const EyeOffIcon = /*#__PURE__*/ icon(LuEyeOff, 'EyeOffIcon');
export const FunctionIcon = /*#__PURE__*/ icon(LuSquareFunction, 'FunctionIcon');
export const TagIcon = /*#__PURE__*/ icon(LuTag, 'TagIcon');
export const UserRoundIcon = /*#__PURE__*/ icon(LuUserRound, 'UserRoundIcon');
export const PinIcon = /*#__PURE__*/ icon(LuPin, 'PinIcon');
export const BellIcon = /*#__PURE__*/ icon(LuBell, 'BellIcon');
export const PinOffIcon = /*#__PURE__*/ icon(LuPinOff, 'PinOffIcon');
export const PencilSimpleIcon = /*#__PURE__*/ icon(LuPencil, 'PencilSimpleIcon');
export const PencilLineIcon = /*#__PURE__*/ icon(LuPencilLine, 'PencilLineIcon');
export const PlusIcon = /*#__PURE__*/ icon(LuPlus, 'PlusIcon');
export const QuotesIcon = /*#__PURE__*/ icon(LuTextQuote, 'QuotesIcon');
export const RepeatIcon = /*#__PURE__*/ icon(LuRepeat, 'RepeatIcon');
export const SidebarSimpleIcon = /*#__PURE__*/ icon(LuPanelLeft, 'SidebarSimpleIcon');
/** 色の「自動」 */
export const SunIcon = /*#__PURE__*/ icon(LuSun, 'SunIcon');
export const TextAlignCenterIcon = /*#__PURE__*/ icon(LuTextAlignCenter, 'TextAlignCenterIcon');
export const TextAlignLeftIcon = /*#__PURE__*/ icon(LuTextAlignStart, 'TextAlignLeftIcon');
export const TextAlignRightIcon = /*#__PURE__*/ icon(LuTextAlignEnd, 'TextAlignRightIcon');
/** 文字色ボタン（下の色の線は別に描く） */
export const TextAIcon = /*#__PURE__*/ icon(LuType, 'TextAIcon');
export const TextBIcon = /*#__PURE__*/ icon(LuLetterB, 'TextBIcon');
export const TextItalicIcon = /*#__PURE__*/ icon(LuItalic, 'TextItalicIcon');
export const TextStrikethroughIcon = /*#__PURE__*/ icon(LuStrikethrough, 'TextStrikethroughIcon');
export const TextUnderlineIcon = /*#__PURE__*/ icon(LuUnderline, 'TextUnderlineIcon');
export const TrashIcon = /*#__PURE__*/ icon(LuTrash, 'TrashIcon');
export const UploadSimpleIcon = /*#__PURE__*/ icon(LuUpload, 'UploadSimpleIcon');
export const WarningCircleIcon = /*#__PURE__*/ icon(LuCircleExclamationPoint, 'WarningCircleIcon');
export const QuestionCircleIcon = /*#__PURE__*/ icon(LuCircleQuestionMark, 'QuestionCircleIcon');
/** 期限切れ */
export const WarningOctagonIcon = /*#__PURE__*/ icon(LuClockExclamationPoint, 'WarningOctagonIcon');
export const XIcon = /*#__PURE__*/ icon(LuX, 'XIcon');
