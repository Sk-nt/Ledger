import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  EDIT_DIALOG_FACE_CLASS,
  EDIT_DIALOG_FOOTER_CLASS,
  EDIT_DIALOG_NAME_INPUT_CLASS,
  EDIT_DIALOG_PLACE_CLASS,
  EDIT_DIALOG_TITLE_CLASS,
} from '../../../components/ui/dialogClasses';
import { Button } from '../../../components/ui/Button';
import { ErrorState, LoadingState } from '../../../components/ui/States';
import { Toaster } from '../../../components/ui/Toaster';
import type { TaskPatch } from '../../../domain/task';
import type { StatusDef, Tag, Task } from '../../../domain/types';
import { useProjects, useStatuses, useTags, useTasks } from '../../../state/liveData';
import { useRepositories } from '../../../state/repositoriesContext';
import {
  clearEditRequest,
  restorePanelFocus,
  useTaskPanel,
  wantsEditOnOpen,
} from '../../../state/taskPanel';
import { rejectInvalidFormula } from '../../calendar/formulaCheck';
import { cx } from '../../../lib/cx';
import { deleteTaskWithUndo, saveTaskPatchOrThrow } from '../taskActions';
import { isDomainError } from '../../../domain/errors';
import { MemoField } from './MemoField';
import { RelatedNotes } from './RelatedNotes';
import { SubtaskSection } from './SubtaskSection';
import { TaskProperties } from './TaskProperties';
import { TaskView } from './TaskView';
import { ColorPicker } from '../../../components/ColorPicker';
import { ownColor, projectColor } from '../../../domain/taskColor';

/**
 * タスクの詳細（小窓。予定の小窓と同じ形、2026-12-17 の依頼）。まず見るだけの表示で開き、
 * 右上の鉛筆で編集に切り替える（2026-12-18 の依頼）。編集の「保存」は見るだけの表示に戻り、
 * 「キャンセル」は小窓ごと閉じる（2026-12-21 の依頼）
 */
function TaskDetailBody({
  task,
  allTasks,
  statuses,
  tags,
  onClose,
  onDirtyChange,
}: {
  task: Task;
  allTasks: readonly Task[];
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const repositories = useRepositories();
  // ダブルクリックで開いたときは、はじめから編集（2026-12-21 の依頼）
  const [mode, setMode] = useState<'view' | 'edit'>(() =>
    wantsEditOnOpen(task.id) ? 'edit' : 'view',
  );
  useEffect(() => {
    clearEditRequest();
  }, []);
  if (mode === 'view') {
    return (
      <TaskView
        task={task}
        allTasks={allTasks}
        statuses={statuses}
        tags={tags}
        onEdit={() => {
          setMode('edit');
        }}
        onRemove={() => {
          onClose();
          void deleteTaskWithUndo(repositories, task);
        }}
      />
    );
  }
  return (
    <TaskDetail
      task={task}
      allTasks={allTasks}
      statuses={statuses}
      tags={tags}
      onClose={onClose}
      // 保存したら、見るだけの表示に戻らず小窓ごと閉じる（2026-12-21 の依頼。キャンセルと同じ）
      onDone={() => {
        onDirtyChange(false);
        onClose();
      }}
      onDirtyChange={onDirtyChange}
    />
  );
}

/**
 * タスクの編集。見出し「タスクを編集」の下に、タイトル・項目・メモを下書きとして編集し、
 * 下に固定した「保存」でまとめて保存する（「キャンセル」で捨てる）。
 * サブタスクと関連ノートは別のものなので、その場で保存する
 */
function TaskDetail({
  task,
  allTasks,
  statuses,
  tags,
  onClose,
  onDone,
  onDirtyChange,
}: {
  task: Task;
  allTasks: readonly Task[];
  statuses: readonly StatusDef[];
  tags: readonly Tag[];
  onClose: () => void;
  /** 保存のあと（小窓を閉じる） */
  onDone: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const repositories = useRepositories();
  const projects = useProjects();
  const [patch, setPatch] = useState<TaskPatch>({});
  const [title, setTitle] = useState(task.title);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const view: Task = { ...task, ...patch };
  const titleChanged = title.trim() !== task.title;
  const dirty = titleChanged || Object.keys(patch).length > 0;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  function change(next: TaskPatch) {
    setPatch((current) => ({ ...current, ...next }));
  }

  /**
   * 保存が終わるのを待ってから閉じる（2026-12-21。タスクの追加・予定の小窓と同じ）。
   * 保存できなければ小窓は閉じず、入力を残したまま中にエラーを出す
   */
  async function save() {
    if (saving) return;
    const nextTitle = title.trim();
    if (nextTitle === '') {
      setError('タイトルを入力してください');
      return;
    }
    // 無効な式のまま保存すると、繰り返しが黙って消えてしまうので止める（2026-12-24）
    if (rejectInvalidFormula(rootRef.current)) return;
    const full: TaskPatch = titleChanged ? { ...patch, title: nextTitle } : patch;
    if (Object.keys(full).length === 0) {
      onDone();
      return;
    }
    setSaving(true);
    try {
      await saveTaskPatchOrThrow(repositories, task.id, full);
      onDone();
    } catch (caught: unknown) {
      console.error(caught);
      setError(
        isDomainError(caught) ? caught.message : '保存できませんでした。もう一度お試しください',
      );
      setSaving(false);
    }
  }

  return (
    // サブタスクの追加欄が form なので、ここは form にしない（入れ子にしない）
    <div
      ref={rootRef}
      // Ctrl＋Enter（Mac は ⌘＋Enter）でどこからでも保存する
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          void save();
        }
      }}
      className="flex min-h-0 flex-col"
    >
      <Dialog.Title className={EDIT_DIALOG_TITLE_CLASS}>タスクを編集</Dialog.Title>
      {/* 追加の画面と同じ形・同じ並び（2026-12-21 の依頼）：タイトル → 項目 → サブタスク → 関連ノート → メモ */}
      <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1">
        {/* タイトルの欄は予定の小窓と同じ形。色はタイトルの左の丸から選ぶ（2026-12-21 の依頼） */}
        <div className="flex items-end gap-2">
          <ColorPicker
            value={patch.color === undefined ? ownColor(task) : patch.color}
            placeColor={projectColor(
              view.projectId,
              projects.status === 'ready' ? projects.data : [],
            )}
            onChange={(color) => {
              change({ color });
            }}
          />
          <input
            value={title}
            aria-label="タイトル"
            placeholder="タイトルを追加"
            autoComplete="off"
            // 鉛筆で編集に切り替えたら、すぐ入力できるように
            autoFocus
            onChange={(event) => {
              setTitle(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              // タイトルで Enter を押したら保存する（予定の小窓と同じ）
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void save();
              }
            }}
            className={EDIT_DIALOG_NAME_INPUT_CLASS}
          />
        </div>
        <section aria-label="タスクの設定">
          <TaskProperties task={view} statuses={statuses} tags={tags} onChange={change} />
        </section>
        <SubtaskSection task={task} allTasks={allTasks} statuses={statuses} />
        <RelatedNotes task={task} />
        <MemoField
          value={view.body}
          onChange={(body) => {
            change({ body });
          }}
        />
      </div>
      {error !== null && (
        <p role="alert" className="mt-3 shrink-0 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className={EDIT_DIALOG_FOOTER_CLASS}>
        <Button
          variant="ghost"
          className="text-red-700"
          onClick={() => {
            onDirtyChange(false);
            onClose();
            void deleteTaskWithUndo(repositories, task);
          }}
        >
          削除
        </Button>
        <span className="flex-1" />
        {/* キャンセルは見るだけの表示に戻らず、小窓ごと閉じる（2026-12-21 の依頼） */}
        <Button
          variant="ghost"
          onClick={() => {
            onDirtyChange(false);
            onClose();
          }}
        >
          キャンセル
        </Button>
        <Button
          variant="primary"
          disabled={saving}
          onClick={() => {
            void save();
          }}
        >
          保存
        </Button>
      </div>
    </div>
  );
}

/** 読み込み中・見つからないときの中身（見出しと「閉じる」） */
function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <Dialog.Title className={EDIT_DIALOG_TITLE_CLASS}>{title}</Dialog.Title>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      <div className={EDIT_DIALOG_FOOTER_CLASS}>
        <span className="flex-1" />
        <Dialog.Close asChild>
          <Button variant="ghost">閉じる</Button>
        </Dialog.Close>
      </div>
    </>
  );
}

function TaskDetailContent({
  taskId,
  onClose,
  onDirtyChange,
}: {
  taskId: string;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const tasks = useTasks();
  const statuses = useStatuses();
  const tags = useTags();

  if (tasks.status === 'error' || statuses.status === 'error' || tags.status === 'error') {
    return (
      <Notice title="タスクを表示できません">
        <ErrorState
          title="タスクを読み込めませんでした"
          description="ページを再読み込みしてください。"
        />
      </Notice>
    );
  }
  if (tasks.status === 'loading' || statuses.status === 'loading' || tags.status === 'loading') {
    return (
      <Notice title="タスクを編集">
        <LoadingState />
      </Notice>
    );
  }

  const task = tasks.data.find((t) => t.id === taskId);
  if (!task) {
    return (
      <Notice title="タスクが見つかりません">
        <p className="text-sm text-ink-muted">削除されたか、URL が正しくない可能性があります。</p>
      </Notice>
    );
  }

  // タスクが切り替わったら、見るだけの表示から作り直す
  return (
    <TaskDetailBody
      key={task.id}
      task={task}
      allTasks={tasks.data}
      statuses={statuses.data}
      tags={tags.data}
      onClose={onClose}
      onDirtyChange={onDirtyChange}
    />
  );
}

/** タスクの詳細の小窓（ブラウザの「戻る」か、閉じるボタン・Esc・小窓の外を押すと一覧へ戻る） */
export function TaskDetailPanel() {
  const { openTaskId, closeTask } = useTaskPanel();
  // 保存していない変更があるときは、小窓の外を押しても閉じない（Esc とキャンセルでは閉じる）
  const dirtyRef = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);
  return (
    <Dialog.Root
      open={openTaskId !== null}
      onOpenChange={(open) => {
        if (!open) closeTask();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="animate-scrim-in fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          // 開いたらタイトルの欄の末尾にカーソルを置く（Radix の既定は欄の文字を全部選ぶため、
          // ダブルクリックで開いたときに文字が選ばれて見える）。見るだけの表示では小窓そのものへ
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const content = contentRef.current;
            const input = content?.querySelector<HTMLInputElement>('input[aria-label="タイトル"]');
            if (input) {
              input.focus();
              input.setSelectionRange(input.value.length, input.value.length);
            } else {
              content?.focus();
            }
          }}
          onPointerDownOutside={(event) => {
            if (dirtyRef.current) event.preventDefault();
          }}
          // 通知の「元に戻す」を押しても、フォーカスが通知へ移っても閉じない
          onInteractOutside={(event) => {
            if (event.target instanceof Element && event.target.closest('[data-toaster]')) {
              event.preventDefault();
            }
          }}
          onCloseAutoFocus={(event) => {
            // 開いたカードへフォーカスを戻す（キーボードで続けて操作できるように）
            if (restorePanelFocus()) event.preventDefault();
          }}
          className={EDIT_DIALOG_PLACE_CLASS}
        >
          {/* 少し上がりながらフェードで出す（2026-12-24 の依頼）。動かすのは面だけにして、下の通知は動かさない */}
          {openTaskId !== null && (
            <div className={cx(EDIT_DIALOG_FACE_CLASS, 'animate-dialog-in')}>
              <TaskDetailContent taskId={openTaskId} onClose={closeTask} onDirtyChange={setDirty} />
            </div>
          )}
          {/* 部品としては小窓の中に置く（外に置くと、通知を押したときに小窓の外の操作とみなされて閉じる）。
              見た目は、ほかの画面と同じ画面の右下に出る */}
          <Toaster />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
