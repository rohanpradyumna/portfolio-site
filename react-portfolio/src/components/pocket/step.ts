import { useSyncExternalStore } from 'react';

/*
 * Which step the phone homepage is on. Kept for the tab rather than in the
 * history: coming back from a page lands where you left, and Back never has to
 * walk through the steps to leave.
 */

export interface Place {
  at: number;
  /** Which way the last move went, so the step leaves on the right side. */
  dir: 1 | -1;
}

export const STEP_KEY = 'pf_step';
const START: Place = { at: 0, dir: 1 };

export function parseStep(raw: string | null, count: number) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < count ? n : 0;
}

/** Forward from the last step starts over; back stops at the first. */
export function move({ at }: Place, dir: 1 | -1, count: number): Place {
  if (dir < 0) return { at: Math.max(0, at - 1), dir };
  return { at: (at + 1) % count, dir };
}

let place: Place | null = null;
let landed = 0;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

function current(count: number) {
  if (!place) {
    try {
      landed = parseStep(sessionStorage.getItem(STEP_KEY), count);
    } catch {}
    place = { at: landed, dir: 1 };
  }
  return place;
}

export function useStep(count: number) {
  const { at, dir } = useSyncExternalStore(subscribe, () => current(count), () => START);
  /** The step this page load opened on. The server always says the first. */
  const opened = useSyncExternalStore(
    subscribe,
    () => (current(count), landed),
    () => 0
  );
  const go = (to: 1 | -1) => {
    const next = move(current(count), to, count);
    if (next.at === place?.at) return;
    place = next;
    try {
      sessionStorage.setItem(STEP_KEY, String(next.at));
    } catch {}
    listeners.forEach((cb) => cb());
  };
  return { at, dir, opened, go };
}
