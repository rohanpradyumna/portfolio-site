/*
 * The deck is a loop of solid cards. One number, `turn`, says where it is, and
 * every card's place is worked out from that. Going from 0 to 1, card 0 leaves
 * the top, swings out to the left until it is clear of the pile, drops behind
 * and tucks in at the bottom, while the rest rise a step. Going back from 1 to
 * 0 is the same film in reverse, so "previous" really does fetch that card.
 */
export interface DeckGeometry {
  count: number;
  width: number;
  /** How far each deeper card shows below the one above it. */
  drop: number;
}

export interface CardPose {
  x: number;
  y: number;
  scale: number;
  tilt: number;
  swing: number;
  z: number;
  /** 0 on top, rising with depth: lightens the cards further down, never enough to hide them. */
  haze: number;
  /** 0 resting on the pile, 1 held furthest out. */
  lift: number;
}

export const wrap = (n: number, count: number) => ((n % count) + count) % count;

/** How many cards to turn, and which way, to get from one to another. */
export function shortestStep(from: number, to: number, count: number) {
  const ahead = wrap(to - from, count);
  return ahead > count / 2 ? ahead - count : ahead;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

/** The slight lean each card has while it waits, so the pile looks stacked by hand. Zero on top. */
const LEAN = [0.9, -1.1, 0.7, -0.8, 1.2, -0.6];

/** Far enough out that the card can pass from front to back without touching the pile. */
const reach = (width: number) => width * 1.05;

export function cardPose(index: number, turn: number, { count, width, drop }: DeckGeometry): CardPose {
  const last = count - 1;
  const u = wrap(index - turn, count);
  // Between the bottom place and the top one, the card is travelling. Rounding
  // noise just under a whole turn is the top card at rest, not a trip.
  const trip = u > last ? count - u : 0;
  const travelling = trip > 1e-4 && trip < 1;
  const out = travelling ? Math.sin(Math.PI * trip) : 0;
  const depth = travelling ? last * smooth((trip - 0.42) / 0.58) : trip > 0 ? 0 : u;

  return {
    x: -reach(width) * out,
    y: depth * drop - out * 16,
    scale: (1 - depth * 0.016) * (1 + out * 0.015),
    tilt: LEAN[index % LEAN.length] * Math.min(1, depth) - 6 * out,
    swing: 14 * out,
    z: travelling ? (trip < 0.5 ? 200 : 1) : 100 - Math.round(depth * 10),
    haze: 0.6 * Math.min(1, depth / last),
    lift: out,
  };
}

/** How far a drag has turned the deck, so the card stays under the finger. */
export function dragToTurn(dx: number, width: number) {
  if (dx >= 0) return -0.1 * (dx / (dx + 140));
  return Math.asin(Math.min(1, -dx / reach(width))) / Math.PI;
}

/** The finger's speed, in turns per second, at the moment it lets go. */
export function turnVelocity(dx: number, vx: number, width: number) {
  const k = Math.min(1, Math.abs(dx) / reach(width));
  const slope = Math.PI * Math.max(0.35, Math.sqrt(1 - k * k));
  return Math.min(7, Math.max(0, -vx / (reach(width) * slope)));
}
