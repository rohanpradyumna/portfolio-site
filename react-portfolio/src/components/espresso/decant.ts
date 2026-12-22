import { Vector3 } from 'three';
import type { FrameState, Pose } from './types';
import { clamp01, keys, rotateYXZ, smooth } from './curves';
import { LIP, pourTilt } from './parts/beaker-shape';

/*
 * The beaker's journey: under the basket, a look at the layers, a swirl, then
 * into the cup, which waits on its saucer the whole time.
 *
 * It is steered by its spout. The path below is where the lip goes, and the tilt
 * is whatever brings the coffee that is left up to that lip, so the pour starts
 * and ends when it should however much was brewed.
 */

const axis = (rows: [number, number, number, number][], j: 1 | 2 | 3) => keys(rows.map((r) => [r[0], r[j]]));
const LIP_PATH: [t: number, x: number, y: number, z: number][] = [
  [60.4, 54.34, 17.1, 4],
  [60.8, 49, 19.6, 3.4],
  [61.4, 41.34, 18.88, 0],
  [90.4, 41.34, 18.88, 0],
  [90.75, 41.3, 20, 2.4],
  [91.3, 40.4, 20.1, 17.5],
  [91.7, 40.2, 19.6, 21],
  [92.3, 39.6, 17.6, 23],
  [92.95, 38.2, 10, 26],
  [95.75, 37.8, 9.1, 26],
  [96.4, 43, 12.4, 25],
  [97.4, 54.34, 7.08, 20],
];
const px = axis(LIP_PATH, 1), py = axis(LIP_PATH, 2), pz = axis(LIP_PATH, 3);

/** What the book run leaves in the glass, for the pose everyone else reads. */
const BOOK_ML = 38.1;
/** A little always stays behind on the glass. */
const LEFT = 0.6;

const decant = keys([[92.95, 0], [93.3, 0.07], [93.7, 0.23], [95.1, 0.86], [95.7, 1]]);
export const POUR = { from: 92.95, to: 95.7 };

/** Share of the beaker leaving per second. */
export const pourRate = (t: number) => (decant(t + 0.04) - decant(t - 0.04)) / 0.08;
/** Share that has reached the cup: the stream takes a moment to fall. */
export const landed = (t: number) => decant(t - 0.1);
export const leftOf = (ml: number, t: number) => Math.max(ml * (1 - decant(t)), Math.min(ml, LEFT * decant(t)));

const SWIRL = { from: 91.3, to: 92.7, turns: 1.9 };
const swirl = (t: number) => smooth((t - SWIRL.from) / 0.4) * smooth((SWIRL.to - t) / 0.5);
export const swirlAngle = (t: number) => (t - SWIRL.from) * SWIRL.turns * Math.PI * 2;

const lip = new Vector3();
/** The beaker's real pose for the amount in it. */
export function placeBeaker(t: number, ml: number, out: Pose): Pose {
  const s = swirl(t), a = swirlAngle(t);
  const tip = smooth((t - 92.15) / 0.8) * (1 - smooth((t - 95.82) / 0.6));
  out.yaw = 0;
  out.pitch = 0.07 * s * Math.sin(a);
  out.roll = (tip > 0 ? tip * pourTilt(leftOf(ml, t)) : 0) + 0.07 * s * Math.cos(a);
  rotateYXZ(lip.set(LIP.x, LIP.y, 0), out.yaw, out.pitch, out.roll);
  out.pos.set(px(t) + 0.42 * s * Math.cos(a), py(t), pz(t) + 0.42 * s * Math.sin(a)).sub(lip);
  return out;
}

/** Which way the liquid thinks is up, in world space: it lags behind every push. */
export function liquidUp(t: number, out: Vector3): Vector3 {
  const s = swirl(t), a = swirlAngle(t) - 0.5;
  // The lip path stands in for the hand. A wide step keeps the slosh soft.
  const h = 0.13, g = 1 / (981 * h * h);
  const calm = 0.7 * (1 - smooth((t - 92.75) / 0.25) * smooth((95.75 - t) / 0.1));
  const ax = (px(t + h) - 2 * px(t) + px(t - h)) * g * calm;
  const az = (pz(t + h) - 2 * pz(t) + pz(t - h)) * g * calm;
  const k = 0.3 / Math.max(0.3, Math.hypot(ax, az));
  return out.set(ax * k - 0.27 * s * Math.cos(a), 1, az * k - 0.27 * s * Math.sin(a)).normalize();
}

export function sampleDecant(t: number, f: FrameState) {
  placeBeaker(t, BOOK_ML, f.beaker);
  f.cup.pos.set(36, 1, 26);
  f.cup.yaw = f.cup.pitch = f.cup.roll = 0;
  f.decant = clamp01(decant(t));
  f.swirl = swirl(t);
}
