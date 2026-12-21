/**
 * リマインドの並びを整える（2026-12-21）。task.ts から使うので、reminders.ts（task.ts を読む）とは分けている
 */

/** いちばん前に知らせられる長さ（30 日） */
const MAX_REMINDER_MINUTES = 43_200;

/** 入力を整える：0〜30 日の整数だけを、重ねず小さい順に。null（既定）はそのまま */
export function normalizeReminders(value: readonly number[] | null | undefined): number[] | null {
  if (value == null) return null;
  const valid = value.filter(
    (minutes) => Number.isInteger(minutes) && minutes >= 0 && minutes <= MAX_REMINDER_MINUTES,
  );
  return [...new Set(valid)].sort((a, b) => a - b);
}
