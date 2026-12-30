import { DESIGN_W, DESIGN_H } from '@/hooks/useDimensions';

// The middle of the desktop board, in design space: the card deck with the two
// work doors under it. Together they are centred on the design canvas, so the
// Stage still puts the visual centre of the board at the centre of the screen.
// Stickers are pushed clear of this block and never sit on a door.

const CARD_W = 440;
/** The deck as drawn: the tallest card plus the pile showing under it. */
const DECK_H = 380;
const DOORS_W = 430;
const DOORS_H = 132;
const GAP = 6;

const HUB_H = DECK_H + GAP + DOORS_H;
const cx = DESIGN_W / 2;
const cy = DESIGN_H / 2;
const top = cy - HUB_H / 2;

export const HUB = { x: cx - CARD_W / 2, y: top, w: CARD_W, h: HUB_H, cx, cy };
export const DECK = { x: cx - CARD_W / 2, y: top, w: CARD_W, h: DECK_H, cx, cy: top + 174 };
export const DOORS = { x: cx - DOORS_W / 2, y: top + DECK_H + GAP, w: DOORS_W, h: DOORS_H };
/** Tucked into the bottom-left corner by hand; stickers are pushed clear of it. */
export const COFFEE_MACHINE = { x: 6, y: DESIGN_H - 180, w: 107, h: 135 };
