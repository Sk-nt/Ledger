/*
 * 月の表示で、マスの高さに入るだけの段を出すための計算（px）。
 * MonthGrid のクラスと合わせる：帯は h-5、間は gap-0.5、日付の行は h-6、狭いときに分ける行は h-4 と mb-1
 */
const GAP = 2;
const LANE = 20 + GAP;
/** 狭いときだけ、日付の行の下に分ける行（祝日の名前と「ほか N 件」） */
const INFO = 20 + GAP;
/** 上下の余白・下の線・日付の行 */
const FRAME = 8 + 1 + 24;

/** 画面が低くても出す段の数 */
const MIN_LANES = 2;
/** 週の最小の高さ（何もない週もそろえる） */
const MIN_ROW = FRAME + MIN_LANES * LANE;

export interface MonthWeek {
  /** その週の段の数 */
  lanes: number;
  /** 祝日の名前を出す週か */
  holiday: boolean;
}

export interface MonthLayout {
  /** 週ごとに、マスに出す段の数 */
  shown: number[];
  /** 週の最小の高さ（px）。画面がこれより低いときは、表の中をスクロールする */
  minRow: number;
}

/** 日付の行の下に、祝日の名前と「ほか N 件」の行を分けるか */
export function hasInfoRow(week: MonthWeek, shown: number, narrow: boolean): boolean {
  return narrow && (week.holiday || week.lanes > shown);
}

function heightFor(week: MonthWeek, shown: number, narrow: boolean): number {
  return FRAME + (hasInfoRow(week, shown, narrow) ? INFO : 0) + shown * LANE;
}

/**
 * 週ごとに、マスに出す段の数。全部入るなら全部出し、入りきらない分を「ほか N 件」にする。
 * 祝日の名前と「ほか N 件」は日付と同じ行に出すので、段の数は減らない。マスが狭くて日付の横に
 * 入らないとき（narrow）だけ、その分の行を空ける。週の高さはどれも同じ
 */
export function visibleLanes(
  weeks: readonly MonthWeek[],
  gridHeight: number,
  narrow = false,
): MonthLayout {
  const minRow = Math.max(
    MIN_ROW,
    ...weeks.map((week) => heightFor(week, Math.min(week.lanes, MIN_LANES), narrow)),
  );
  const row = Math.max(minRow, gridHeight / Math.max(1, weeks.length));
  const shown = weeks.map((week) => {
    let lanes = week.lanes;
    while (lanes > MIN_LANES && heightFor(week, lanes, narrow) > row) lanes -= 1;
    return lanes;
  });
  return { shown, minRow };
}
