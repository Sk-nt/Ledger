import { useId, type ReactNode } from 'react';
import { DatePickerInput } from '../../components/DatePickerInput';
import {
  CalendarDotsIcon as Calendar,
  NoteIcon as Note,
  PencilLineIcon as Pencil,
  RotateCwClockIcon as Later,
  TrashIcon as Trash,
} from '../../components/icons';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly } from '../../domain/types';
import { cx } from '../../lib/cx';
import { quickDates, type OrganizeActions } from './captureActions';

const TILE_CLASS =
  'min-h-14 w-full rounded-xl border border-ink/20 text-xs text-ink hover:border-ink/40 hover:bg-paper-sunken';
const TILE_FACE_CLASS = 'flex flex-col items-center justify-center gap-1';

/**
 * 右クリックで出す、整理する面（2026-12-24 の依頼）。上に「いつやりますか？」（今日・明日・来週・日付を選ぶ）、
 * 下に「編集・1 週間後に聞く・ノートにする・ゴミ箱」を並べる
 */
export function CaptureOrganizePanel({
  heading = 'いつやりますか？',
  today,
  actions,
  onEdit,
  onChoose,
}: {
  heading?: string | undefined;
  today: DateOnly;
  actions: OrganizeActions;
  /** 渡すと、下の段のはじめに「編集」を出す */
  onEdit?: (() => void) | undefined;
  /** 選んだ操作を動かす（面を閉じてから） */
  onChoose: (run: () => void) => void;
}) {
  const headingId = useId();
  const items: { label: string; icon: ReactNode; run: () => void }[] = [
    ...(onEdit ? [{ label: '編集', icon: <Pencil />, run: onEdit }] : []),
    { label: '1 週間後に聞く', icon: <Later />, run: actions.later },
    { label: 'ノートにする', icon: <Note />, run: actions.note },
    { label: 'ゴミ箱', icon: <Trash />, run: actions.trash },
  ];

  return (
    <>
      <p id={headingId} className="mb-2 text-sm font-medium text-ink">
        {heading}
      </p>
      <ul aria-labelledby={headingId} className="grid grid-cols-4 gap-2">
        {quickDates(today).map(({ label, date }) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => {
                onChoose(() => {
                  actions.date(date);
                });
              }}
              className={`${TILE_CLASS} ${TILE_FACE_CLASS}`}
            >
              <span className="font-medium">{label}</span>
              <span className="text-ink-muted">{shortDateLabel(date)}</span>
            </button>
          </li>
        ))}
        <li>
          <DatePickerInput
            label="日付を選ぶ"
            value=""
            min={today}
            onChange={(value) => {
              if (value === '') return;
              onChoose(() => {
                actions.date(value);
              });
            }}
            className={`${TILE_CLASS} justify-center`}
            face={
              <span className={`${TILE_FACE_CLASS} [&_svg]:size-4`}>
                <span className="font-medium">日付を選ぶ</span>
                <Calendar />
              </span>
            }
          />
        </li>
      </ul>
      <ul
        className={cx(
          'mt-4 grid gap-2 border-t border-line pt-4',
          onEdit ? 'grid-cols-4' : 'grid-cols-3',
        )}
      >
        {items.map(({ label, icon, run }) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => {
                onChoose(run);
              }}
              className={`${TILE_CLASS} ${TILE_FACE_CLASS} [&_svg]:size-5`}
            >
              <span aria-hidden="true">{icon}</span>
              {label}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
