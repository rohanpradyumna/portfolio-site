import { Vector3 } from 'three';
import type { FrameState, HandPose, Pose } from './types';
import { DEG, clamp01, keys, lerp, rotateYXZ, smooth, track } from './curves';
import { sampleDecant } from './decant';
import { BOOK, preSecOf, shotOf, type Run } from './run';

export * from './curves';

export const DURATION = 106;

export interface Chapter {
  id: string;
  start: number;
  /** The frame that stands in for the whole chapter when motion is reduced. */
  still: number;
}

export const CHAPTERS: Chapter[] = [
  { id: 'bean', start: 0, still: 3 },
  { id: 'dose', start: 7, still: 12.6 },
  { id: 'grind', start: 14, still: 19.6 },
  { id: 'stir', start: 25, still: 30.2 },
  { id: 'level', start: 34, still: 36.4 },
  { id: 'tamp', start: 38.5, still: 43.6 },
  { id: 'screen', start: 49, still: 52 },
  { id: 'lock', start: 53, still: 60.1 },
  { id: 'preinfuse', start: 62, still: 68.5 },
  { id: 'extract', start: 70, still: 82 },
  { id: 'crema', start: 86, still: 89.6 },
  { id: 'served', start: 96, still: 106 },
];

export function chapterIndexAt(t: number): number {
  let i = 0;
  while (i < CHAPTERS.length - 1 && t >= CHAPTERS[i + 1].start) i++;
  return i;
}

/* ---- Tracks (world space, cm and degrees) ---------------------------------- */

/** Basket floor in portafilter space. Origin is the centre of the basket rim. */
export const FLOOR = -2.6;
export const BASKET_R = 2.9;
export const RIM_Y = 7;

const portafilterTrack = track([
  [0, -30, 17, 0],
  [23.9, -30, 17, 0],
  [24.5, -27, 17.6, 7, 0, 2, 0],
  [25.5, -3, 12, 4, 0, 0, -3],
  [26.2, 0, 7, 0],
  [53.8, 0, 7, 0],
  [54.8, 9, 14, 9, -8, 2, -2],
  [56, 30, 21, 14, -30, 2, -2],
  [57.2, 44, 22.5, 4, -45],
  [57.6, 44, 22.5, 0, -45],
  [58.3, 44, 25.7, 0, -45],
  [58.7, 44, 25.7, 0, -45],
  [59.4, 44, 25.9, 0, -12],
  [60, 44, 26, 0],
]);

const doseCupTrack = track([
  [14, -14, 2.2, 4],
  [14.35, -17, 20, 3],
  [14.7, -25.5, 43, 0],
  [14.9, -25.5, 43, 0],
  [15.5, -25.5, 43, 0, 0, 0, 115],
  [16.1, -25.5, 43, 0, 0, 0, 115],
  [16.6, -23, 38, 1, 0, 0, 20],
  [17.5, -14, 2.2, 4],
]);

const wdtTrack = track([
  [26.4, 10, 3, -9],
  [26.7, 5.5, 10.5, -5],
  [26.95, 0, 9.5, 0],
  [27.3, 0, 4.6, 0],
  [31, 0, 4.6, 0],
  [32.6, 0, 5.9, 0],
  [33.2, 0, 10, 0],
  [33.7, 5.5, 10.5, -5],
  [34.2, 10, 3, -9],
]);

const levellerTrack = track([
  [34.2, -5, 0.6, -13],
  [34.45, -3, 9.6, -7.5],
  [34.75, 0, 10.5, 0],
  [35.1, 0, 7.25, 0],
  [36.2, 0, 7, 0],
  [37.3, 0, 7, 0, 900],
  [37.8, 0, 10.5, 0, 900],
  [38.1, -2.6, 10, -7, 900],
  [38.5, -5, 0.6, -13, 900],
]);
const levellerYaw = keys([
  [35.1, 0],
  [37.3, 900],
]);

const tamperTrack = track([
  [38.6, 13.5, 0, -4],
  [39, 9, 8, -2.6],
  [39.4, 0, 11, 0],
  [40, 0, 6.4, 0],
  [45.6, 0, 5.75, 0],
  [46, 0, 9, 0],
  [46.4, 0, 12, 0],
  [46.9, 9, 8, -2.6],
  [47.4, 13.5, 0, -4],
]);
const tamperYaw = keys([
  [44.4, 0],
  [45.6, 90],
]);

const screenTrack = track([
  // Straight up first, so it clears the lug and the rim.
  [49.2, 9.5, 0.3, 4],
  [49.65, 8.4, 9.6, 3.5, 0, 4],
  [50.2, 0, 10.5, 0, 0, 8],
  [51.3, 0, 7 + FLOOR + 1.35, 0],
]);

/* ---- Shared scalars --------------------------------------------------------- */

const beansG = keys([[6.9, 0], [7, 0.1], [7.6, 0.13], [8, 0.5], [9, 5], [10, 11], [11, 16.6], [11.6, 18]]);
const ground = keys([[16.5, 0], [17.3, 0.06], [22.4, 0.97], [23, 1]]);
const burrSpeed = keys([[15.6, 0], [16.2, 1], [23, 1], [24, 0]]);
const bedLate = keys([
  [24, 2.43], [26.2, 2.35], [32.6, 2.25], [35.1, 2.25], [36.2, 2.02], [37.3, 2], [41.4, 2], [42, 1.65],
  [42.6, 1.46], [43.4, 1.35], [64, 1.35], [69.5, 1.46], [72, 1.38], [84, 1.36],
]);
const moundLate = keys([[24, 1.2], [26.2, 1.05], [27.2, 1.05], [30, 0.35], [32.6, 0.15], [36.2, 0]]);
const clump = keys([[27.2, 1], [29, 0.6], [31, 0.2], [32.4, 0]]);
const level = keys([[32.6, 0.6], [35.1, 0.6], [37.3, 1]]);
const polish = keys([[43.4, 0], [44.4, 0.3], [45.6, 1]]);
const forceKg = keys([[41.4, 0], [42.2, 8], [43, 15], [44.4, 15], [44.8, 2], [45.6, 1], [45.7, 0]]);
const cut = keys([[65.3, 0], [66.1, 1], [84.6, 1], [85.4, 0]]);
const grindCut = keys([[16.7, 0], [17.4, 1], [23.2, 1], [23.8, 0]]);

/* ---- The shot clock ---------------------------------------------------------------
 * The film spends seconds 63 to 70 on pre-infusion and 70 to 84 on the pour,
 * however long either really took. By the book that is real time, then 1.5x.
 */
export const SHOT = { start: 63, push: 70, stop: 84, end: 85.6 };
export const SHOT_RATE = 1.5;

export function shotSecAt(t: number, run: Run): number {
  if (run.live !== null) return run.live;
  const pre = Math.min(preSecOf(run), run.stopSec);
  if (t < SHOT.start) return 0;
  if (t < SHOT.push) return ((t - SHOT.start) / (SHOT.push - SHOT.start)) * pre;
  if (t < SHOT.stop) return lerp(pre, run.stopSec, (t - SHOT.push) / (SHOT.stop - SHOT.push));
  return run.stopSec + (t - SHOT.stop);
}

// Burr angle is the integral of burr speed, tabulated once so any t can be sought.
const BURR_RATE = 4;
const BURR_T0 = 15.6;
const BURR_DT = 0.02;
const burrTable = (() => {
  const out = [0];
  for (let i = 1; i <= 8.4 / BURR_DT; i++) {
    out.push(out[i - 1] + burrSpeed(BURR_T0 + (i - 0.5) * BURR_DT) * BURR_RATE * BURR_DT);
  }
  return out;
})();
function burrAngle(t: number): number {
  const x = (t - BURR_T0) / BURR_DT;
  if (x <= 0) return 0;
  const i = Math.floor(x);
  if (i >= burrTable.length - 1) return burrTable[burrTable.length - 1];
  return lerp(burrTable[i], burrTable[i + 1], x - i);
}

const HANDS: { pose: HandPose; from: number; to: number }[] = [
  // Closed on the tool before it lifts, and gone only once it is back down.
  { pose: 'handle', from: 23.3, to: 26.15 },
  { pose: 'pinch', from: 26.15, to: 34.6 },
  { pose: 'tamp', from: 38.05, to: 47.9 },
  { pose: 'handle', from: 53, to: 60.9 },
];

/* ---- Sampling ---------------------------------------------------------------- */

const pose = (): Pose => ({ pos: new Vector3(), yaw: 0, pitch: 0, roll: 0 });

export function createFrame(reduced = false): FrameState {
  return {
    t: 0, chapter: 'bean', reduced,
    heroBean: pose(), portafilter: pose(), doseCup: pose(), wdt: pose(), leveller: pose(),
    tamper: pose(), puckScreen: pose(), beaker: pose(), cup: pose(),
    hand: { pose: 'pinch', presence: 0 },
    beansG: 0, ground: 0, basketG: 0, burrAngle: 0, burrSpeed: 0,
    bed: { height: 0, mound: 0, clump: 1, level: 0, compress: 0, polish: 0, wetFront: 0 },
    forceKg: 0, paddle: 0, bar: 0, headspace: 0, shotSec: 0, flow: 0, yieldG: 0, blond: 0, crema: 0,
    pourT: 0, channel: 0, jet: 0, coffeeMl: 0, cremaMl: 0, grind: 'right', stirred: true,
    decant: 0, swirl: 0,
    cut: 0, grindCut: 0,
  };
}

export function sampleInto(f: FrameState, t: number, run: Run = BOOK): FrameState {
  f.t = t;
  f.chapter = CHAPTERS[chapterIndexAt(t)].id;

  // The hero bean turns once, then drops into the cup in slow motion.
  const fall = clamp01((t - 5.4) / 1.6);
  f.heroBean.pos.set(-14, 24 - 21 * fall * fall, 4);
  f.heroBean.yaw = -1 + t * 0.62;
  f.heroBean.pitch = 0.35 + 0.12 * Math.sin(t * 0.7) + fall * 1.4;
  f.heroBean.roll = 0.25 + fall * 0.8;

  portafilterTrack(t, f.portafilter);
  doseCupTrack(t, f.doseCup);
  levellerTrack(t, f.leveller);
  f.leveller.yaw = levellerYaw(t) * DEG;
  sampleDecant(t, f);

  f.beansG = beansG(t);
  f.ground = ground(t);
  f.basketG = 18 * ground(t - 0.35);
  f.burrSpeed = burrSpeed(t);
  f.burrAngle = burrAngle(t);

  const b = f.bed;
  b.height = t < 24 ? (2.43 * f.basketG) / 18 : bedLate(t);
  b.mound = t < 24 ? (1.2 * f.basketG) / 18 : moundLate(t);
  b.clump = run.stirred ? clump(t) : 1;
  b.level = level(t);
  b.compress = t < 41.4 ? 0 : t < 43.4 ? clamp01((2 - b.height) / 0.65) : 1;
  b.polish = polish(t);
  f.forceKg = run.press ?? (forceKg(t) * run.tampKg) / 15;

  // WDT: a small circle whose radius breathes, so the needles cross the whole bed.
  wdtTrack(t, f.wdt);
  if (t > 27.2 && t < 32.6) {
    const u = t - 27.2;
    const ramp = smooth(u / 0.4) * smooth((32.6 - t) / 0.4);
    const r = (1.05 + 0.85 * Math.sin(2 * Math.PI * 0.37 * u)) * ramp;
    const a = 2 * Math.PI * 1.1 * u;
    f.wdt.pos.x += Math.cos(a) * r;
    f.wdt.pos.z += Math.sin(a) * r;
    f.wdt.roll = -Math.cos(a) * 0.05 * ramp;
    f.wdt.pitch = Math.sin(a) * 0.05 * ramp;
  }

  // The tamper rests on the coffee, so its height comes from the bed itself.
  tamperTrack(t, f.tamper);
  if (t >= 40 && t <= 45.6) f.tamper.pos.y = RIM_Y + FLOOR + b.height;
  f.tamper.yaw = tamperYaw(t) * DEG;

  // Once seated, the screen rides the portafilter on top of the puck.
  screenTrack(t, f.puckScreen);
  if (t >= 51.3) {
    const p = f.portafilter;
    const s = f.puckScreen;
    s.pos.set(0, FLOOR + b.height, 0);
    rotateYXZ(s.pos, p.yaw, p.pitch, p.roll).add(p.pos);
    s.yaw = p.yaw;
    s.pitch = p.pitch;
    s.roll = p.roll;
  }

  f.hand.presence = 0;
  for (const h of HANDS) {
    if (t < h.from || t > h.to) continue;
    f.hand.pose = h.pose;
    f.hand.presence = smooth((t - h.from) / 0.5) * smooth((h.to - t) / 0.5);
  }

  const shot = shotOf(run);
  const sec = shotSecAt(t, run);
  const now = shot.at(sec);
  const since = sec - run.stopSec;
  f.grind = run.grind;
  f.stirred = run.stirred;
  f.shotSec = Math.min(sec, run.stopSec);
  f.bar = now.bar;
  f.paddle = t < 62.6 || since >= 0 ? 0 : paddleAt(run, sec);
  f.headspace = clamp01((sec - 0.2) / 0.8) * (1 - smooth((since - 0.4) / 1.1));
  b.wetFront = now.wet;
  f.flow = now.flow;
  f.yieldG = now.g;
  f.blond = clamp01(now.blond);
  f.channel = now.channel;
  f.jet = now.jet;
  f.cremaMl = now.cremaMl;
  f.coffeeMl = now.coffeeMl;
  f.crema = smooth(now.g / 26) * (run.grind === 'coarse' ? 0.7 : 1);
  // The pour's own choreography: first drops at 70.8, the pump stopping at 84.
  f.pourT = since >= 0 ? SHOT.stop + since : Math.min(SHOT.stop - 0.01, 70.8 + Math.max(-1, sec - shot.first) / SHOT_RATE);
  f.cut = cut(t);
  f.grindCut = grindCut(t);
  return f;
}

/** Lever position, 0 to 1, from the pressure it is asking for: half way is 3 bar. */
function paddleAt(run: Run, sec: number): number {
  let bar = 0;
  for (const [s, want] of run.paddle) if (s <= sec) bar = want;
  return bar <= 3 ? bar / 6 : 0.5 + (bar - 3) / 12;
}

export const sample = (t: number, run?: Run): FrameState => sampleInto(createFrame(), t, run);

