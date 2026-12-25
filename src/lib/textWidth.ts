let context: CanvasRenderingContext2D | null | undefined;

/** 画面の書体で書いたときの文字の幅（px）。font は書体の名前を除いた部分（「500 12px」など） */
export function textWidth(text: string, font: string): number {
  context ??= document.createElement('canvas').getContext('2d');
  if (!context) return 0;
  context.font = `${font} ${getComputedStyle(document.body).fontFamily}`;
  return context.measureText(text).width;
}
