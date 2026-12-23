/** サイドバーの左端のアイコンで切り替える、アプリの種類（設定は ≡ のメニュー、Inbox は上のロゴから開く） */
export type AppArea = 'tasks' | 'notes' | 'calendar' | 'settings' | 'capture';

/** いまの画面がどの種類か */
export function areaOf(pathname: string): AppArea {
  if (pathname === '/settings' || pathname.startsWith('/settings/')) return 'settings';
  if (pathname === '/notes' || pathname.startsWith('/notes/')) return 'notes';
  if (pathname === '/calendar' || pathname.startsWith('/calendar/')) return 'calendar';
  // /capture は Inbox の前のアドレス（App.tsx で /inbox へ移す）
  if (pathname === '/inbox' || pathname === '/capture') return 'capture';
  return 'tasks';
}
