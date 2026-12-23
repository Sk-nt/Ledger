import { useState, type AnimationEvent } from 'react';

/**
 * 横のパネルを、閉じるときも動かすための状態。消える動きが終わるまで shown を true のままにする。
 * closing の間は、パネルを場所を取らない重ね方（absolute）にして、中身の幅をすぐ広げること
 */
export function useClosingPanel(open: boolean) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const closing = mounted && !open;
  return {
    shown: open || mounted,
    closing,
    onAnimationEnd: (event: AnimationEvent<HTMLElement>) => {
      if (closing && event.target === event.currentTarget) setMounted(false);
    },
  };
}
