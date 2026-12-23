/** キーボードショートカット一覧に出す内容 */
export interface ShortcutEntry {
  /** 押すキー。配列の中は同時に押すキー、外側の配列は「または」 */
  keys: string[][];
  description: string;
}

export interface ShortcutGroup {
  title: string;
  entries: ShortcutEntry[];
}

/** Ctrl / Cmd のように OS で変わる修飾キーの表示 */
const MOD_KEY = 'Ctrl / ⌘';

/** マウスの操作（一覧ではマウスのアイコンで出す。2026-12-17） */
export const MOUSE_CLICK = 'mouse:click';
export const MOUSE_DOUBLE_CLICK = 'mouse:double-click';
export const MOUSE_RIGHT_CLICK = 'mouse:right-click';
export const MOUSE_DRAG = 'mouse:drag';

/** マウスの操作の読み上げ（と、ダブルクリック・ドラッグの見える文字） */
export const MOUSE_LABELS: Record<string, string> = {
  [MOUSE_CLICK]: 'クリック',
  [MOUSE_DOUBLE_CLICK]: 'ダブルクリック',
  [MOUSE_RIGHT_CLICK]: '右クリック',
  [MOUSE_DRAG]: 'ドラッグ',
};

/**
 * 一覧の中身（2026-12-17 に全体を見直し：実際に動く操作と照らし合わせ、抜けていたタイムライン・
 * ノートの本文・コマンドパレットの先頭／末尾・マウスの操作を足した）。
 * 2026-12-21：右クリックのメニューのキー・コマンドパレット・完了の Space・カードを持ち上げる操作を外した
 */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'どこでも',
    entries: [
      { keys: [[MOD_KEY, 'K']], description: 'コマンドパレットを開く（検索・移動・追加）' },
      { keys: [['Q']], description: 'タスクを追加する（入力欄の外で）' },
      { keys: [['W']], description: 'Inbox を開く（入力欄の外で）' },
      { keys: [[MOD_KEY, '/'], ['?']], description: 'この一覧を開く（? は入力欄の外で）' },
      { keys: [[MOD_KEY, ',']], description: '設定を開く' },
      { keys: [['Esc']], description: 'ダイアログ・パネル・メニューを閉じる' },
      { keys: [['Tab'], ['Shift', 'Tab']], description: '次／前の操作できる部品へ移る' },
    ],
  },
  {
    title: 'Inbox',
    entries: [
      { keys: [['Enter']], description: '書いたものをカードにする' },
      { keys: [['Shift', 'Enter']], description: 'メモの中で改行する' },
      { keys: [[MOUSE_CLICK]], description: 'カードを選ぶ' },
      { keys: [[MOD_KEY, MOUSE_CLICK]], description: 'カードを 1 枚ずつ選ぶ・外す' },
      { keys: [['Shift', MOUSE_CLICK]], description: '前に選んだカードからの範囲を選ぶ' },
      { keys: [[MOD_KEY, 'A']], description: 'すべてのカードを選ぶ（入力欄の外で）' },
      { keys: [[MOUSE_DOUBLE_CLICK]], description: 'カードを編集する' },
      {
        keys: [['Delete'], ['Backspace']],
        description: '選んだカードをゴミ箱に入れる（「元に戻す」で戻せる）',
      },
      { keys: [['Esc']], description: '選択を外す' },
    ],
  },
  {
    title: 'タスク',
    entries: [
      {
        keys: [[MOUSE_CLICK]],
        description: 'タスクの詳細を見る（ボード・カレンダー・タイムライン）',
      },
      {
        keys: [[MOUSE_DOUBLE_CLICK]],
        description: 'タスクを編集で開く（ボード・カレンダー・タイムライン）',
      },
      { keys: [['F2']], description: '選んだタスクの名前を変える' },
      { keys: [[MOD_KEY, 'Enter']], description: 'タスクの詳細を保存して閉じる' },
      { keys: [['Esc']], description: 'タスクの詳細の変更を取り消して閉じる' },
    ],
  },
  {
    title: 'タスクのタイムライン',
    entries: [
      {
        keys: [
          ['Alt', '←'],
          ['Alt', '→'],
        ],
        description: '帯を 1 日ずつ動かす',
      },
      {
        keys: [
          ['Alt', '↑'],
          ['Alt', '↓'],
        ],
        description: '帯を上下のプロジェクトへ移す',
      },
      { keys: [['←'], ['→']], description: '帯の端のつまみで、開始日・期日を 1 日ずつ変える' },
      { keys: [[MOUSE_DRAG]], description: '帯を動かす（端のつまみで開始日・期日を変える）' },
    ],
  },
  {
    title: 'カレンダー（予定）',
    entries: [
      { keys: [[MOUSE_CLICK]], description: '予定を見る' },
      { keys: [[MOUSE_DOUBLE_CLICK]], description: '予定を編集で開く' },
      { keys: [[MOUSE_DRAG]], description: '予定を別の日・時刻へ移動する' },
      { keys: [[MOD_KEY, MOUSE_DRAG]], description: '予定を複写する（押したまま落とす）' },
      {
        keys: [[MOUSE_RIGHT_CLICK]],
        description: '予定のメニュー（開く・複製・コピー・色・削除）',
      },
      {
        keys: [[MOUSE_RIGHT_CLICK]],
        description: '日の空いた所：コピーした予定を貼り付ける・予定を作成',
      },
      { keys: [[MOUSE_CLICK]], description: '月の表示の日の空いた所：その日の一覧を開く' },
      { keys: [[MOUSE_DRAG]], description: '週・日の表示の空いた所：時間を選んで予定を作成' },
    ],
  },
  {
    title: 'ノートの一覧',
    entries: [
      { keys: [[MOD_KEY, 'A']], description: 'すべてのノートを選ぶ' },
      { keys: [[MOD_KEY, 'C']], description: '選んだノートをコピーする' },
      { keys: [[MOD_KEY, 'X']], description: '選んだノートを切り取る' },
      {
        keys: [[MOD_KEY, 'V']],
        description: '開いているフォルダへ貼り付ける（コピーは複製、切り取りは移動）',
      },
      {
        keys: [['Delete'], ['Backspace']],
        description: '選んだノートを削除する（「元に戻す」で戻せる）',
      },
      { keys: [['Enter']], description: '選んだ 1 件のノートを開く' },
      { keys: [['F2']], description: '選んだノート・フォルダの名前を変える' },
      { keys: [['Esc']], description: '選択を外す' },
      { keys: [[MOUSE_CLICK]], description: 'ノートを選ぶ' },
      { keys: [[MOUSE_DOUBLE_CLICK]], description: 'ノートを開く' },
      { keys: [[MOD_KEY, MOUSE_CLICK]], description: 'ノートを 1 件ずつ選ぶ・外す' },
      { keys: [['Shift', MOUSE_CLICK]], description: '前に選んだノートからの範囲を選ぶ' },
      { keys: [[MOUSE_DRAG]], description: '空いた所から四角で囲んで選ぶ' },
    ],
  },
  {
    title: 'ノートのページ（右のパネル）',
    entries: [
      { keys: [[MOUSE_CLICK]], description: 'ページを開く' },
      { keys: [[MOD_KEY, MOUSE_CLICK]], description: 'ページを 1 件ずつ選ぶ・外す' },
      { keys: [['Shift', MOUSE_CLICK]], description: '前に選んだページからの範囲を選ぶ' },
      { keys: [[MOD_KEY, 'A']], description: 'すべてのページを選ぶ' },
      { keys: [[MOD_KEY, 'C']], description: '選んだページをコピーする' },
      { keys: [[MOD_KEY, 'X']], description: '選んだページを切り取る' },
      {
        keys: [[MOD_KEY, 'V']],
        description: '開いているノートへ貼り付ける（コピーは複製、切り取りは移動）',
      },
      {
        keys: [['Delete'], ['Backspace']],
        description: '選んだページをゴミ箱に移す（「元に戻す」で戻せる）',
      },
      { keys: [['F2']], description: '選んだページの名前を変える' },
      { keys: [['Esc']], description: 'ページの選択を外す' },
    ],
  },
  {
    title: 'ノートの本文',
    entries: [
      { keys: [[MOD_KEY, 'B']], description: '太字' },
      { keys: [[MOD_KEY, 'I']], description: '斜体' },
      { keys: [[MOD_KEY, 'U']], description: '下線' },
      { keys: [[MOD_KEY, 'Shift', 'S']], description: '取り消し線' },
      {
        keys: [
          [MOD_KEY, 'Alt', '3'],
          [MOD_KEY, 'Alt', '4'],
          [MOD_KEY, 'Alt', '5'],
        ],
        description: '大見出し／中見出し／小見出し',
      },
      { keys: [[MOD_KEY, 'Alt', '0']], description: '本文の大きさに戻す' },
      { keys: [[MOD_KEY, 'Shift', '8']], description: '箇条書き' },
      { keys: [[MOD_KEY, 'Shift', '7']], description: '番号付きリスト' },
      { keys: [[MOD_KEY, 'Shift', 'B']], description: '引用' },
      {
        keys: [
          [MOD_KEY, 'Shift', 'L'],
          [MOD_KEY, 'Shift', 'E'],
          [MOD_KEY, 'Shift', 'R'],
        ],
        description: '左／中央／右にそろえる',
      },
      { keys: [['Shift', 'Enter']], description: '段落を分けずに改行する' },
      { keys: [[MOD_KEY, 'Z']], description: '元に戻す' },
      {
        keys: [
          [MOD_KEY, 'Shift', 'Z'],
          [MOD_KEY, 'Y'],
        ],
        description: 'やり直す',
      },
    ],
  },
];
