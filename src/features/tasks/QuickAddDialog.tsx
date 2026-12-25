import * as Dialog from '@radix-ui/react-dialog';
import { XIcon as X } from '../../components/icons';
import { SubtaskAddInput } from './detail/SubtaskAddInput';
import { ADD_CARD_CLASS, AddCardHeader } from '../../components/ui/AddCard';
import { useId, useMemo, useRef, useState, type KeyboardEvent, type SubmitEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { LoadingState } from '../../components/ui/States';
import { isDomainError } from '../../domain/errors';
import { applyTaskPatch, buildTask, type TaskPatch } from '../../domain/task';
import type { Task } from '../../domain/types';
import { useNotes, useProjects, useStatuses, useTags } from '../../state/liveData';
import { useRepositories } from '../../state/repositoriesContext';
import {
  setQuickAddOpen,
  useQuickAddDraft,
  useQuickAddDueDate,
  useQuickAddOpen,
  useQuickAddProjectId,
} from '../../state/quickAddStore';
import { showToast } from '../../state/toastStore';
import { rejectInvalidFormula } from '../calendar/formulaCheck';
import { TaskProperties } from './detail/TaskProperties';
import { MemoField } from './detail/MemoField';
import { RelatedNotesField } from './detail/RelatedNotes';
import { sortNotes } from '../../domain/notes';
import { ColorPicker } from '../../components/ColorPicker';
import { EDIT_DIALOG_NAME_INPUT_CLASS } from '../../components/ui/dialogClasses';
import { reportActionError } from './taskActions';
import { projectColor } from '../../domain/taskColor';

/** 下書きの仮の値（画面には出さない。保存するときは使わない） */
const DRAFT_ID = 'draft';
const DRAFT_TITLE = '下書き';
const DRAFT_TIME = '1970-01-01T00:00:00.000Z';

/** 追加する前に入れておくサブタスクの名前の一覧 */
function DraftSubtasks({
  titles,
  onChange,
}: {
  titles: readonly string[];
  onChange: (titles: string[]) => void;
}) {
  const headingId = useId();
  const [draft, setDraft] = useState('');
  const [inputOpen, setInputOpen] = useState(false);
  const inputId = useId();

  function add() {
    const trimmed = draft.trim();
    if (trimmed === '') return;
    onChange([...titles, trimmed]);
    setDraft('');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.key !== 'Enter') return;
    // フォーム全体を送らず、サブタスクを 1 つ足すだけにする
    event.preventDefault();
    add();
  }

  return (
    // 予定の「ほかの日にも作成」と同じ形（2026-12-21 の依頼）。「サブタスクを追加」で名前の欄を出す
    <section aria-labelledby={headingId} className={ADD_CARD_CLASS}>
      <AddCardHeader
        heading={
          <h3 id={headingId} className="text-sm text-ink">
            サブタスク
          </h3>
        }
        open={inputOpen}
        onToggle={() => {
          setInputOpen((open) => !open);
        }}
        controls={inputId}
        addLabel="サブタスクを追加"
      />
      {inputOpen && (
        <div id={inputId}>
          <SubtaskAddInput
            value={draft}
            onChange={setDraft}
            onKeyDown={handleKeyDown}
            onBlur={add}
          />
        </div>
      )}
      {titles.length > 0 && (
        <ul aria-labelledby={headingId} className="divide-y divide-line/60 border-y border-line/60">
          {titles.map((title, index) => (
            <li key={`${String(index)}-${title}`} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{title}</span>
              <button
                type="button"
                aria-label={`サブタスク「${title}」を外す`}
                onClick={() => {
                  onChange(titles.filter((_, i) => i !== index));
                }}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-paper-sunken hover:text-ink"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * タスクを追加するフォーム。詳細パネルと同じ項目（ステータス・日付・繰り返し・色・
 * プロジェクト・タグ）とメモ・サブタスクを、まだ保存していない下書きに入れていく。
 * タイトル以外はすべて任意
 */
function QuickAddForm() {
  const repositories = useRepositories();
  const statuses = useStatuses();
  const tags = useTags();
  const titleId = useId();
  const errorId = useId();
  const notes = useNotes();
  const allNotes = notes.status === 'ready' ? notes.data : [];
  // ノートの選んだ文字から開いたときは、タイトル・メモ・関連ノートを入れておく
  const prefill = useQuickAddDraft();
  const [noteIds, setNoteIds] = useState<string[]>(prefill?.noteIds ?? []);
  const linkedNotes = noteIds.flatMap((id) => allNotes.filter((note) => note.id === id));
  const initialDueDate = useQuickAddDueDate();
  const initialProjectId = useQuickAddProjectId();
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [body, setBody] = useState(prefill?.body ?? '');
  const [subtasks, setSubtasks] = useState<string[]>([]);
  const [edited, setEdited] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const projects = useProjects();

  // 項目の初期値（既定のステータス・カレンダーで選んだ日・開いているプロジェクト）
  const initial = useMemo(
    () =>
      statuses.status === 'ready'
        ? buildTask(
            // リマインドの既定は「しない」（2026-12-21 の依頼）
            {
              title: DRAFT_TITLE,
              dueDate: initialDueDate,
              projectId: initialProjectId,
              reminders: [],
            },
            { id: DRAFT_ID, now: DRAFT_TIME, order: 0, statuses: statuses.data },
          )
        : null,
    [statuses, initialDueDate, initialProjectId],
  );
  const draft = edited ?? initial;
  const canSubmit = title.trim() !== '' && draft !== null && !saving;

  function change(patch: TaskPatch) {
    if (draft === null || statuses.status !== 'ready') return;
    try {
      setEdited(applyTaskPatch(draft, patch, statuses.data, DRAFT_TIME));
    } catch (caught: unknown) {
      reportActionError(caught, 'その値は設定できません');
    }
  }

  async function save() {
    const trimmed = title.trim();
    if (trimmed === '' || draft === null) return;
    setSaving(true);
    let task: Task;
    try {
      task = await repositories.tasks.create({
        title: trimmed,
        statusId: draft.statusId,
        dueDate: draft.dueDate,
        dueTime: draft.dueTime,
        startDate: draft.startDate,
        startTime: draft.startTime,
        tagIds: draft.tagIds,
        projectId: draft.projectId,
        body,
        recurrence: draft.recurrence,
        dateRule: draft.dateRule ?? null,
        reminders: draft.reminders ?? null,
        // 選んでいなければ、プロジェクトの色（2026-12-25）
        color: draft.color,
      });
    } catch (caught: unknown) {
      setError(
        isDomainError(caught) ? caught.message : '追加できませんでした。もう一度お試しください',
      );
      setSaving(false);
      return;
    }
    // タスクはもうできた。ここから先で失敗しても小窓は閉じ、足りない所だけ知らせる
    // （押し直してタスクが 2 つできないように。2026-12-21）
    try {
      for (const note of linkedNotes) {
        await repositories.notes.update(note.id, { taskIds: [...note.taskIds, task.id] });
      }
      for (const subtask of subtasks) {
        await repositories.tasks.create({
          title: subtask,
          parentId: task.id,
          projectId: task.projectId,
        });
      }
      showToast({ message: `「${trimmed}」を追加しました` });
    } catch (caught: unknown) {
      reportActionError(
        caught,
        `「${trimmed}」は追加しましたが、サブタスクかノートの紐づけの一部ができませんでした`,
      );
    }
    setQuickAddOpen(false);
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // 無効な式のまま追加すると、繰り返しなしのタスクになってしまうので止める（2026-12-24）
    if (canSubmit && !rejectInvalidFormula(event.currentTarget)) void save();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      {/* 入力欄だけをスクロールし、見出しと下のボタンは固定する（2026-12-25。予定の小窓と同じ作り）。
          右の余白は、細いスクロールバーの分（場所は出ていないときも空けておく）を引いてそろえる */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto [scrollbar-gutter:stable] [scrollbar-width:thin] pr-2.5 pb-4 pl-5 sm:pr-3.5 sm:pl-6">
        <div>
          <label htmlFor={titleId} className="sr-only">
            タイトル
          </label>
          {/* タイトルの欄は予定の小窓と同じ形（下線だけ）。色はタイトルの左の丸から選ぶ（2026-12-21 の依頼） */}
          <div className="flex items-end gap-2">
            <ColorPicker
              value={draft?.color ?? null}
              placeColor={projectColor(
                draft?.projectId ?? null,
                projects.status === 'ready' ? projects.data : [],
              )}
              onChange={(color) => {
                change({ color });
              }}
            />
            <input
              id={titleId}
              data-autofocus
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setError(null);
              }}
              placeholder="タイトルを追加"
              autoComplete="off"
              aria-required="true"
              aria-invalid={error !== null}
              aria-describedby={error === null ? undefined : errorId}
              className={EDIT_DIALOG_NAME_INPUT_CLASS}
            />
          </div>
          {error !== null && (
            <p id={errorId} role="alert" className="mt-1.5 text-sm text-red-800">
              {error}
            </p>
          )}
        </div>

        {draft === null || statuses.status !== 'ready' || tags.status !== 'ready' ? (
          <LoadingState />
        ) : (
          <TaskProperties
            task={draft}
            statuses={statuses.data}
            tags={tags.data}
            onChange={change}
          />
        )}

        {/* 項目 → サブタスク → 関連ノート → メモの順（2026-12-21 の依頼。タスクの編集と同じ） */}
        <DraftSubtasks titles={subtasks} onChange={setSubtasks} />

        {/* 関連ノート。追加したときに、選んだノートへ紐づける */}
        <RelatedNotesField
          related={linkedNotes}
          others={sortNotes(allNotes.filter((note) => !noteIds.includes(note.id)))}
          draft
          onLink={(noteId) => {
            setNoteIds((ids) => [...ids, noteId]);
          }}
          onUnlink={(noteId) => {
            setNoteIds((ids) => ids.filter((id) => id !== noteId));
          }}
        />

        <MemoField value={body} onChange={setBody} />
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 pt-3 pb-4 sm:px-6">
        <Dialog.Close asChild>
          <Button variant="ghost">キャンセル</Button>
        </Dialog.Close>
        {/* タイトルを入れるまでは、グレーの面で押せない。入れたら青くなる */}
        <Button
          type="submit"
          variant="primary"
          disabled={!canSubmit}
          className="disabled:bg-line disabled:text-ink-muted disabled:opacity-100"
        >
          追加する
        </Button>
      </div>
    </form>
  );
}

/** どの画面からでも開けるタスクの追加ダイアログ（Q キー・＋ボタン） */
export function QuickAddDialog() {
  const open = useQuickAddOpen();
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={setQuickAddOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-scrim-in fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // 開いたらすぐにタイトルを打てるよう、閉じるボタンではなくタイトル欄にフォーカスする
            const titleInput =
              contentRef.current?.querySelector<HTMLInputElement>('input[data-autofocus]');
            if (titleInput) {
              event.preventDefault();
              titleInput.focus();
            }
          }}
          // タスク・予定のほかの小窓と同じく、少し上がりながらフェードで出す（2026-12-24 の依頼）
          className="animate-dialog-in fixed top-[4vh] left-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 flex-col overflow-hidden rounded-2xl bg-paper-sunken shadow-2xl ring-1 ring-line focus:outline-none"
        >
          <div className="flex shrink-0 items-center justify-between px-5 pt-4 pb-2.5 sm:px-6">
            <Dialog.Title className="text-base font-semibold text-ink">タスクを追加</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" aria-label="閉じる" className="-mr-2 px-2">
                <X aria-hidden="true" className="size-4" />
              </Button>
            </Dialog.Close>
          </div>
          <QuickAddForm />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
