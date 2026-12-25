/** 札が飛び終わるまで（2026-12-25 に、モックの 4 案から選んでもらった動き） */
const FLIGHT_MS = 600;
/** 札が着いて、行の中身と薄い青を出し始めるとき */
const LAND_MS = 480;
const OPEN_MS = 420;
/** サイドパネルと同じ、最初が速くて最後にふわっと止まる緩急（index.css の --ease-panel） */
const EASE_PANEL = 'cubic-bezier(0.32, 0.72, 0, 1)';

const CHIP_CLASS =
  'max-w-85 truncate rounded-[10px] bg-paper-raised px-3 py-1 text-sm leading-6 text-ink shadow-lg ring-1 ring-line';

/** 入った所を薄い青で示し、ゆっくり消す（中の data-glow の面を使う） */
function glow(target: Element, delay: number) {
  target
    .querySelector('[data-glow]')
    ?.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }],
      { duration: 1600, delay, easing: 'ease-out' },
    );
}

/** 札を from から goal まで飛ばす。横と縦の緩急をずらして、ゆるい弧にする */
function fly(text: string, from: DOMRect, goal: DOMRect, bottom: number, scale: number) {
  const chip = document.createElement('div');
  chip.dataset.captureChip = '';
  chip.setAttribute('aria-hidden', 'true');
  chip.className = 'pointer-events-none fixed top-0 left-0 z-30 will-change-transform';
  const face = document.createElement('div');
  face.className = `${CHIP_CLASS} origin-left will-change-transform`;
  face.textContent = text;
  chip.append(face);
  document.body.append(chip);

  // 札の文字と、行の題名の文字がぴったり重なるよう、札の余白（横 12px・縦 4px）を引く。
  // 入る所が画面の下に隠れているときは、画面の下の端へ向かって消える
  const x = (left: number) => `translateX(${String(Math.round(left - 12))}px)`;
  const y = (top: number, size: number) =>
    `translateY(${String(Math.round(top - 4))}px) scale(${String(size)})`;
  const top = goal.top > bottom - 20 ? bottom - 4 : goal.top;
  const duration = FLIGHT_MS * 0.85;
  chip.animate([{ transform: x(from.left) }, { transform: x(goal.left) }], {
    duration,
    easing: 'cubic-bezier(0.3, 0.1, 0.2, 1)',
    fill: 'both',
  });
  face.animate([{ transform: y(from.top + 8, 1) }, { transform: y(top, scale) }], {
    duration,
    easing: 'cubic-bezier(0.55, 0.05, 0.3, 1)',
    fill: 'both',
  });
  face.animate(
    [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.82 }, { opacity: 0 }],
    { duration: FLIGHT_MS, fill: 'both' },
  ).onfinish = () => {
    chip.remove();
  };
}

/**
 * 書いたものが一覧に入ったことを見せる。from があれば、文字の札をそこから入った所まで飛ばす。
 * landing は、入った行の題名か、畳まれているときは「ほか N 件を見る」のボタン。
 * 動きを減らす設定の端末では、色だけで知らせる
 */
export function showLanding(landing: HTMLElement, text: string, from: DOMRect | null): void {
  const row = landing.closest('li');
  const target = row ?? landing;
  // 裏のタブでは動きが進まず、途中の姿のまま残るので出さない
  if (document.visibilityState !== 'visible') return;
  if (from === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    glow(target, 0);
    return;
  }

  // 着く場所は、行を開く動きを始める前に測る
  const goal = landing.getBoundingClientRect();
  const bottom = landing.closest('main')?.getBoundingClientRect().bottom ?? window.innerHeight;
  if (row) {
    // 1 件目のときは「ありません。」のカードの高さから開き、面が一度縮んで見えないようにする
    const start = row.parentElement?.childElementCount === 1 ? 48 : 0;
    row.animate(
      [
        { height: `${String(start)}px`, minHeight: 0, paddingBlock: 0, overflow: 'hidden' },
        { height: `${String(row.offsetHeight)}px`, minHeight: 0, overflow: 'hidden' },
      ],
      { duration: OPEN_MS, easing: EASE_PANEL },
    );
    for (const part of row.querySelectorAll(':scope > :not([data-glow])')) {
      part.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 160,
        delay: LAND_MS,
        fill: 'backwards',
      });
    }
  } else {
    landing.animate(
      [{ transform: 'none' }, { transform: 'scale(1.2)', offset: 0.35 }, { transform: 'none' }],
      { duration: OPEN_MS, delay: LAND_MS, easing: 'ease-out' },
    );
  }
  fly(text, from, goal, bottom, row ? 1 : 0.7);
  glow(target, LAND_MS);
}
