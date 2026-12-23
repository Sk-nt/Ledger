import { addDays, nextMonday } from 'date-fns';
import { useEffect, useRef, type MouseEvent } from 'react';
import { DatePickerInput } from '../../components/DatePickerInput';
import { Button } from '../../components/ui/Button';
import { shortDateLabel } from '../../domain/recurrence';
import type { DateOnly, Task } from '../../domain/types';
import { parseDateOnly, toDateOnly } from '../../lib/date';
import { useRepositories } from '../../state/repositoriesContext';
import { deleteTaskWithUndo } from '../tasks/taskActions';
import { decideDate, decideLater, moveToNote } from './captureActions';

/** まだ決めていないものを 1 件ずつ出し、「いつやりますか？」とだけ聞く */
export function DecideCard({
  task,
  remaining,
  today,
  onBack,
}: {
  task: Task;
  remaining: number;
  today: DateOnly;
  onBack: () => void;
}) {
  const repositories = useRepositories();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const busyRef = useRef(false);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const base = parseDateOnly(today);
  const dates = [
    { label: '今日', date: today },
    { label: '明日', date: toDateOnly(addDays(base, 1)) },
    { label: '来週', date: toDateOnly(nextMonday(base)) },
  ];

  function run(action: () => Promise<void>) {
    // 保存が終わるまで、同じものに 2 つの答えを付けない
    if (busyRef.current) return;
    busyRef.current = true;
    void action().finally(() => {
      busyRef.current = false;
    });
  }
  // 決めると次の 1 件が同じ場所に出るので、ダブルクリックの 2 回目が次のものに当たらないようにする
  function press(event: MouseEvent, action: () => Promise<void>) {
    if (event.detail <= 1) run(action);
  }

  return (
    <section
      aria-label="いつやるか決める"
      className="rounded-xl bg-paper-raised p-5 ring-1 ring-line"
    >
      <div aria-live="polite">
        <p className="text-sm text-ink-muted">あと {remaining} 件</p>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="mt-1 text-lg font-semibold break-words text-ink focus:outline-none"
        >
          {task.title}
        </h2>
      </div>
      <p className="mt-4 text-sm text-ink">いつやりますか？</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {dates.map(({ label, date }) => (
          <Button
            key={label}
            onClick={(event) => {
              press(event, () => decideDate(repositories, task, date));
            }}
            className="min-h-14 flex-col gap-0"
          >
            <span className="font-medium">{label}</span>
            <span className="text-xs text-ink-muted">{shortDateLabel(date)}</span>
          </Button>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 text-sm text-ink">
        <span aria-hidden="true">日付を選ぶ</span>
        <DatePickerInput
          label="日付を選ぶ"
          value=""
          min={today}
          onChange={(value) => {
            if (value !== '') run(() => decideDate(repositories, task, value));
          }}
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        <Button
          onClick={(event) => {
            press(event, () => decideLater(repositories, task));
          }}
        >
          あとで
        </Button>
        <Button
          onClick={(event) => {
            press(event, () => moveToNote(repositories, task));
          }}
        >
          ノートにする
        </Button>
        <Button
          onClick={(event) => {
            press(event, () => deleteTaskWithUndo(repositories, task));
          }}
        >
          捨てる
        </Button>
        <Button variant="ghost" onClick={onBack} className="ml-auto">
          Inbox に戻る
        </Button>
      </div>
    </section>
  );
}
