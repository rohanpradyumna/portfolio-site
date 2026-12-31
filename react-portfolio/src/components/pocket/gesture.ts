/*
 * What a finger on a phone sticker means. The page has to scroll however the
 * thumb lands, so a press only becomes a peel when it could not be a scroll:
 * it held still for a moment, or it set off sideways. Pure, so it can be tested.
 */
export const HOLD_MS = 240;
/** Travel that settles what a press is. */
const SLOP = 9;

export type Intent = 'wait' | 'peel' | 'scroll';

export function readIntent(dx: number, dy: number, mouse: boolean): Intent {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (mouse) return Math.hypot(x, y) > 5 ? 'peel' : 'wait';
  if (x > SLOP && x > y * 1.4) return 'peel';
  if (Math.hypot(x, y) > SLOP) return 'scroll';
  return 'wait';
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Keep a sticker's middle on its board, so nothing can be lost off the edge. */
export function keepOnBoard(dx: number, dy: number, home: { x: number; y: number }, board: Box) {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    dx: clamp(home.x + dx, board.left, board.right) - home.x,
    dy: clamp(home.y + dy, board.top, board.bottom) - home.y,
  };
}
