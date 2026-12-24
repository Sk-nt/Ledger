/*
 * 月の表示で、マスの高さに入るだけの段を出すための計算（px）。
 * MonthGrid のクラスと合わせる：帯は h-5、間は gap-0.5、日付は size-6、祝日は h-4 と mb-1、「ほか N 件」は text-xs
 */
const GAP = 2;
const LANE = 20 + GAP;
const MORE = 16 + GAP;
const HOLIDAY = 20 + GAP;
/** 上下の余白・下の線・日付の数字 */
const FRAME = 8 + 1 + 24;

/** 週の最小の高さ（min-h-24） */
const MIN_ROW = 96;
/** 画面が低くても出す段の数 */
const MIN_LANES = 3;

export interface MonthWeek {
  /** その週の段の数 */
  lanes: number;
  /** 祝日の名前の行があるか */
  holiday: boolean;
}

function heightFor(week: MonthWeek, shown: number): number {
  return (
    FRAME + (week.holiday ? HOLIDAY : 0) + shown * LANE + (week.lanes > shown ? MORE : 0)
  );
}

/**
 * 週ごとに、マスに出す段の数。全部入るなら全部出し、入らないときだけ「ほか N 件」の 1 行分を空ける。
 * 週の高さはどれも同じ（いちばん高い週にそろう）
 */
export function visibleLanes(weeks: readonly MonthWeek[], gridHeight: number): number[] {
  const row = Math.max(
    MIN_ROW,
    gridHeight / Math.max(1, weeks.length),
    ...weeks.map((week) => heightFor(week, Math.min(week.lanes, MIN_LANES))),
  );
  return weeks.map((week) => {
    let shown = week.lanes;
    while (shown > MIN_LANES && heightFor(week, shown) > row) shown -= 1;
    return shown;
  });
}
