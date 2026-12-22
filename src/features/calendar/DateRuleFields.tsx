import * as Popover from '@radix-ui/react-popover';
import { useEffect, useId, useRef, useState } from 'react';
import { QuestionCircleIcon } from '../../components/icons';
import {
  HOLIDAY_SHIFT_LABELS,
  MONTH_END,
  checkFormula,
  upcomingDates,
  validateDateRule,
} from '../../domain/dateRule';
import { isDomainError } from '../../domain/errors';
import { shortDateLabel } from '../../domain/recurrence';
import { HOLIDAY_SHIFTS, type DateOnly } from '../../domain/types';
import { DEFAULT_CALENDAR_SETTINGS } from '../../domain/workdays';
import { cx } from '../../lib/cx';
import { useCalendarSettings } from '../../state/liveData';
import { ruleOf, type RuleDraft, type RuleKind } from './ruleDraft';

const DAY_PRESETS: { label: string; days: number[] }[] = [
  { label: '5 のつく日', days: [5, 15, 25] },
  { label: '0 のつく日', days: [10, 20, 30] },
  { label: '5・10 日（ごとおび）', days: [5, 10, 15, 20, 25, MONTH_END] },
];

const FORMULA_EXAMPLES = [
  {
    expression: '=D=WORKDAY(DATE(YEAR(D),MONTH(D),16),-2)',
    note: '15 日（休みなら前の営業日）の、前の営業日',
  },
  { expression: '=MOD(DAY(D),10)=5', note: '5 のつく日' },
  { expression: '=AND(WORKDAY(D-1,1)=D,WEEKDAY(D)=6)', note: '営業日の金曜' },
  { expression: '=D=WORKDAY(EOMONTH(D,-1),3)', note: '毎月 第 3 営業日' },
  { expression: '=D=WORKDAY(EOMONTH(D,0)+1,-1)', note: '毎月 最終営業日' },
  { expression: '=AND(ROUNDUP(DAY(D)/7,0)=2,WEEKDAY(D)=3)', note: '第 2 火曜' },
  { expression: '=OR(MOD(DAY(D),10)=5,D=EOMONTH(D,0))', note: '5 のつく日と月末' },
];

const chipClass =
  'inline-flex min-h-8 items-center rounded-md px-2.5 text-xs ring-1 ring-line hover:bg-paper-sunken aria-pressed:bg-ai-soft aria-pressed:text-ink aria-pressed:ring-ai';

/** 選んだルールの細かい設定と、次の回の見本 */
export function DateRuleFields({
  kind,
  draft,
  onChange,
  startDate,
}: {
  kind: RuleKind;
  draft: RuleDraft;
  onChange: (patch: Partial<RuleDraft>) => void;
  startDate: DateOnly;
}) {
  const ids = useId();
  const live = useCalendarSettings();
  const settings = live.status === 'ready' ? live.data : DEFAULT_CALENDAR_SETTINGS;

  let preview: DateOnly[] = [];
  let problem: string | null = null;
  try {
    if (kind === 'formula' && draft.expression.trim() !== '') checkFormula(draft.expression);
    const rule = validateDateRule(ruleOf(kind, draft));
    if (startDate !== '') preview = upcomingDates(rule, startDate, settings, 4);
  } catch (caught: unknown) {
    problem = isDomainError(caught) ? caught.message : null;
  }
  const showProblem = problem !== null && !(kind === 'formula' && draft.expression.trim() === '');

  const toggleDay = (day: number) => {
    onChange({
      days: draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day],
    });
  };

  return (
    <div className="space-y-3 rounded-lg bg-paper-sunken/60 p-3">
      {kind === 'monthDays' && (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="よく使う日">
            {DAY_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  onChange({ days: preset.days });
                }}
                className={chipClass}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="日" className="grid grid-cols-7 gap-1">
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={draft.days.includes(day)}
                onClick={() => {
                  toggleDay(day);
                }}
                className={cx(chipClass, 'justify-center px-0')}
              >
                {day}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={draft.days.includes(MONTH_END)}
              onClick={() => {
                toggleDay(MONTH_END);
              }}
              className={cx(chipClass, 'col-span-2 justify-center')}
            >
              月末
            </button>
          </div>
        </>
      )}

      {kind === 'nthWorkday' && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
          <select
            aria-label="数える向き"
            value={draft.fromEnd ? 'end' : 'start'}
            onChange={(event) => {
              onChange({ fromEnd: event.target.value === 'end' });
            }}
            className="min-h-9 rounded-md border border-line bg-paper-raised px-3 text-sm text-ink"
          >
            <option value="start">月の初めから</option>
            <option value="end">月末から</option>
          </select>
          <input
            type="number"
            aria-label="何番目の営業日"
            min={1}
            max={23}
            value={draft.n}
            onChange={(event) => {
              onChange({ n: Number(event.target.value) });
            }}
            className="min-h-9 w-20 rounded-md border border-line bg-paper-raised px-3 text-sm text-ink"
          />
          <span>番目の営業日</span>
        </div>
      )}

      {kind === 'formula' && (
        <div className="space-y-1.5">
          {/* 式の書き方は、右上の ? にマウスを乗せると出す（2026-12-22 の依頼。欄は式と休みの扱いの 2 つだけ） */}
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={`${ids}-formula`} className="text-xs font-medium text-ink-muted">
              式
            </label>
            <FormulaHelp />
          </div>
          <input
            id={`${ids}-formula`}
            value={draft.expression}
            placeholder="例：=MOD(DAY(D),10)=5"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              onChange({ expression: event.target.value });
            }}
            className="min-h-9 w-full rounded-md border border-line bg-paper-raised px-3 font-mono text-sm text-ink"
          />
        </div>
      )}

      {(kind === 'monthDays' || kind === 'formula') && (
        <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
          <span className="text-xs font-medium text-ink-muted">休みに当たったら</span>
          <select
            value={draft.shift}
            onChange={(event) => {
              const shift = HOLIDAY_SHIFTS.find((value) => value === event.target.value);
              if (shift) onChange({ shift });
            }}
            className="min-h-9 rounded-md border border-line bg-paper-raised px-3 text-sm text-ink"
          >
            {HOLIDAY_SHIFTS.map((shift) => (
              <option key={shift} value={shift}>
                {HOLIDAY_SHIFT_LABELS[shift]}
              </option>
            ))}
          </select>
        </label>
      )}

      <p aria-live="polite" className="text-xs text-ink-muted">
        {showProblem ? (
          <span className="text-red-800">{problem}</span>
        ) : preview.length > 0 ? (
          `次の回：${preview.map((date) => shortDateLabel(date)).join('、')}`
        ) : problem === null ? (
          '1 年のうちに当てはまる日がありません'
        ) : (
          ''
        )}
      </p>
    </div>
  );
}

/**
 * 式の書き方の説明（2026-12-22 の依頼）。? にマウスを乗せるか、キーで ? に移ると出る。
 * 説明の上にマウスを移しても消えず、Esc で閉じる（WCAG 1.4.13）。タッチでは押すと開く
 */
function FormulaHelp() {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const show = () => {
    cancelClose();
    setOpen(true);
  };
  // ? から説明へマウスを移す間に消えないよう、少し待ってから閉じる
  const hideSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
    }, 150);
  };
  useEffect(() => cancelClose, []);

  // 開いている間は、マウスが ? と説明のどちらの上にもなければ閉じる。
  // 予定の小窓の中では、? から離れたという知らせ（mouseleave）が届かないことがあるため（2026-12-22）
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onMove = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || contentRef.current?.contains(target)) {
        cancelClose();
        return;
      }
      // キーで ? に移って開いたときは、マウスが動いても閉じない（Esc か、ほかへ移ると閉じる）。
      // マウスで押してフォーカスが残っているだけのときは :focus-visible にならないので閉じる
      if (triggerRef.current?.matches(':focus-visible')) return;
      hideSoon();
    };
    // 小窓の中で伝わるのを止められても受け取れるよう、捕捉の段階で聞く
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('mousemove', onMove, true);
    return () => {
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('mousemove', onMove, true);
    };
  });

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        ref={triggerRef}
        type="button"
        aria-label="式の書き方"
        onMouseEnter={show}
        onMouseLeave={hideSoon}
        onFocus={show}
        onBlur={hideSoon}
        // 押したときは開くだけにする（フォーカスで開いた直後に、押した分で閉じてしまわないように）
        onClick={(event) => {
          event.preventDefault();
          show();
        }}
        className="inline-flex size-7 items-center justify-center rounded-full text-ink-muted hover:bg-paper-sunken hover:text-ink"
      >
        <QuestionCircleIcon aria-hidden="true" className="size-5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={contentRef}
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={12}
          aria-label="式の書き方"
          // 開いても入力の場所から動かさない（マウスを乗せただけで欄から外れないように）
          onOpenAutoFocus={(event) => {
            event.preventDefault();
          }}
          onMouseEnter={show}
          onMouseLeave={hideSoon}
          className="z-50 max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-lg bg-paper-raised p-4 text-sm leading-relaxed text-ink shadow-xl ring-1 ring-line focus:outline-none"
        >
          <p className="font-medium">式の書き方</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <code className="font-mono">D</code> はカレンダーの 1 日 1 日です。
            </li>
            <li>
              式が <strong>TRUE</strong> になった日に予定を入れます。
            </li>
            <li>
              日付を出す式は <code className="font-mono">=D=</code> で始めて、その日と比べます。
            </li>
            <li>営業日は、設定の「営業日・休み」で数えます。</li>
          </ul>

          <p className="mt-4 font-medium">例</p>
          <dl className="mt-2 space-y-2">
            {FORMULA_EXAMPLES.map((example) => (
              <div key={example.expression}>
                <dt className="text-xs text-ink-muted">{example.note}</dt>
                <dd className="font-mono text-xs break-all">{example.expression}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-4 font-medium">使える関数</p>
          <p className="mt-1 font-mono text-xs break-words text-ink-muted">
            DATE・DAY・MONTH・YEAR・WEEKDAY・EOMONTH・EDATE・DAYS・WORKDAY・NETWORKDAYS・ISHOLIDAY・AND・OR・NOT・IF・MOD・INT・ROUND・ROUNDUP・ROUNDDOWN・ABS・MIN・MAX
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            関数ごとの説明は、設定の「日付の式」にあります。
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
