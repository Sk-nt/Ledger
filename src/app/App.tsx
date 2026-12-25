import { lazy, Suspense, use, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { Button } from '../components/ui/Button';
import { ErrorState, LoadingState } from '../components/ui/States';
import { loadOrReload } from '../lib/loadOrReload';
import { AppErrorBoundary } from './AppErrorBoundary';
import { AppLayout } from './AppLayout';
import { LoginPage } from './pages/LoginPage';
import { getAppServices } from './bootstrap';
import { AllTasksPage } from './pages/AllTasksPage';
import { CapturePage } from './pages/CapturePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProjectPage } from './pages/ProjectPage';
import { SmartViewPage } from './pages/SmartViewPage';
import { RepositoriesProvider } from './RepositoriesProvider';

// 設定（バックアップの読み書きを含む）は開いたときに読み込む
const SettingsPage = lazy(() =>
  loadOrReload(() => import('./pages/SettingsPage')).then((m) => ({ default: m.SettingsPage })),
);
// ノートの画面も開いたときに読み込む
const NotesPage = lazy(() =>
  loadOrReload(() => import('./pages/NotesPage')).then((m) => ({ default: m.NotesPage })),
);
const CalendarPage = lazy(() =>
  loadOrReload(() => import('./pages/CalendarPage')).then((m) => ({ default: m.CalendarPage })),
);
const NotePage = lazy(() =>
  loadOrReload(() => import('./pages/NotePage')).then((m) => ({ default: m.NotePage })),
);

/** 遅れて読み込む画面を、読み込み中の表示で包む */
function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingState />}>{children}</Suspense>;
}

function FullScreen({ children }: { children: ReactNode }) {
  return <div className="flex min-h-dvh items-center justify-center px-6">{children}</div>;
}

function AppRoutes() {
  const { repositories } = use(getAppServices());
  return (
    <RepositoriesProvider repositories={repositories}>
      <HashRouter>
        <Routes>
          {/* ログインの画面は、アプリの枠（サイドバーなど）の外に置く別のページ */}
          <Route path="login" element={<LoginPage />} />
          <Route element={<AppLayout />}>
            <Route index element={<AllTasksPage />} />
            <Route path="inbox" element={<CapturePage />} />
            <Route path="capture" element={<Navigate to="/inbox" replace />} />
            {/* 「今日」「今週」はカレンダーの 1 日・週に移したので、前のアドレスは「すべてのタスク」へ */}
            <Route path="today" element={<Navigate to="/" replace />} />
            <Route path="week" element={<Navigate to="/" replace />} />
            {/* 「未完了」は「すべてのタスク」が完了を隠すようになったので、そちらへ */}
            <Route path="open" element={<Navigate to="/" replace />} />
            <Route path="overdue" element={<SmartViewPage key="overdue" view="overdue" />} />
            <Route path="done" element={<SmartViewPage key="done" view="done" />} />
            <Route path="projects/:projectId" element={<ProjectPage />} />
            <Route
              path="notes"
              element={
                <Lazy>
                  <NotesPage />
                </Lazy>
              }
            />
            <Route
              path="notes/folders/:folderId"
              element={
                <Lazy>
                  <NotesPage />
                </Lazy>
              }
            />
            <Route
              path="notes/:noteId"
              element={
                <Lazy>
                  <NotePage />
                </Lazy>
              }
            />
            <Route
              path="calendar"
              element={
                <Lazy>
                  <CalendarPage />
                </Lazy>
              }
            />
            {/* すべての予定は、カレンダーの画面の「スケジュール」にまとめた（2026-12-17） */}
            <Route path="calendar/events" element={<Navigate to="/calendar" replace />} />
            <Route
              path="settings"
              element={
                <Suspense fallback={<LoadingState />}>
                  <SettingsPage />
                </Suspense>
              }
            />
            <Route
              path="settings/:section"
              element={
                <Suspense fallback={<LoadingState />}>
                  <SettingsPage />
                </Suspense>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </HashRouter>
    </RepositoriesProvider>
  );
}

export function App() {
  return (
    <AppErrorBoundary
      fallback={() => (
        <FullScreen>
          <ErrorState
            title="データを読み込めませんでした"
            description="このブラウザでは、データの保存領域（IndexedDB）が使えない可能性があります。プライベートウィンドウや、サイトデータの保存を禁止する設定では使えないことがあります。"
            action={
              <Button
                variant="primary"
                onClick={() => {
                  window.location.reload();
                }}
              >
                再読み込みする
              </Button>
            }
          />
        </FullScreen>
      )}
    >
      <Suspense
        fallback={
          <FullScreen>
            <LoadingState label="データを準備しています…" />
          </FullScreen>
        }
      >
        <AppRoutes />
      </Suspense>
    </AppErrorBoundary>
  );
}
