import { sample } from '../timeline';
import { seeded } from '../noise';
import type { FrameState } from '../types';
import { db, filter, flutter, normalize, puff, slide, strike, sweep, take, type Mode, type Take } from './audio-dsp';

/*
 * Every sound in the film. Sounds that follow something on screen (beans
 * landing, coffee packing, the bayonet tightening) are drawn from the same
 * timeline the picture uses, so they cannot drift apart from it.
 */

/** A sound on its own. */
export interface Clip {
  id: string;
  /** Peak level in dBFS. This column is the mix. */
  peak: number;
  /** How much of it the room gives back, 0 to 1. */
  room: number;
  make(sr: number): Take;
}

/** A sound with a place in the film. */
export interface Cue extends Clip {
  /** Second at which it begins, on its clock. */
  t: number;
  /** The pour keeps its own time (FrameState.pourT). Everything else follows the film. */
  clock?: 'pour';
  /** Long sounds that make sense when joined halfway, after a pause or a scrub. */
  join?: boolean;
  /** 'must': heard even if a hand flies past it. 'never': the hand makes this sound itself. */
  byHand?: 'must' | 'never';
  /** Quieter when there is less to hear, 0 to 1. */
  level?(f: Readonly<FrameState>): number;
}

/** Tabulate one value of the film over a window, then read it back smoothly. */
function curve(from: number, to: number, get: (f: FrameState) => number, step = 0.01) {
  const n = Math.ceil((to - from) / step) + 1;
  const v = Float32Array.from({ length: n + 1 }, (_, i) => get(sample(from + i * step)));
  const at = (t: number) => {
    const x = Math.min(n - 1, Math.max(0, (t - from) / step));
    const i = Math.floor(x);
    return v[i] + (v[i + 1] - v[i]) * (x - i);
  };
  const rate = (t: number) => (at(t + step) - at(t - step)) / (2 * step);
  /** The moment a rising value first passes `y`. */
  const when = (y: number) => {
    let i = 0;
    while (i < n && v[i + 1] < y) i++;
    const d = v[i + 1] - v[i];
    return from + (i + (d > 0 ? Math.min(1, Math.max(0, (y - v[i]) / d)) : 0)) * step;
  };
  return { at, rate, when };
}

/** First moment in a window when the film satisfies `test`. The window's end if it never does. */
function moment(from: number, to: number, test: (f: FrameState) => boolean) {
  for (let t = from; t < to; t += 0.01) if (test(sample(t))) return t;
  return to;
}

const scale = (modes: Mode[], pitch: number, ring = 1): Mode[] => modes.map(([f, a, d]) => [f * pitch, a, d * ring]);

/** A small beaker: thin, so higher and longer than a cup. */
const GLASS: Mode[] = [[1960, 0.35, 0.03], [3240, 1, 0.06], [4870, 0.5, 0.042], [7100, 0.2, 0.024]];
const STEEL: Mode[] = [[1150, 0.8, 0.02], [1870, 1, 0.026], [2950, 0.55, 0.018], [4300, 0.25, 0.012]];

/* ---- The tamp ----------------------------------------------------------- */

// Coffee being packed. Grains collapse in order of compression, not of time:
// most give way early, and each one that is left is a little deeper. A few are
// loud and most are not, which is the difference between a crunch and a hiss.
function crunch(sr: number): Take {
  const out = take(sr, 2.05, 2);
  const rnd = seeded('crunch');
  const c = curve(41.4, 43.4, (f) => f.bed.compress);
  const fastest = 0.9;
  // Mostly the timeline's rate, plus a slow creep so the last second is never empty.
  const when = (p: number) => (p < 0.8 ? c.when(p / 0.8) - 41.4 : 0.5 + 1.42 * Math.pow((p - 0.8) / 0.2, 0.9));
  const push = (t: number) => Math.min(1, Math.max(0, c.rate(41.4 + t) / fastest));

  const dust = 260;
  for (let i = 0; i < dust; i++) {
    const p = rnd();
    const t = when(p) + (rnd() - 0.5) * 0.03;
    const deep = t / 2;
    puff(out, sr, rnd, { freq: (2000 - 900 * deep) * (0.65 + rnd() * 0.7), q: 1.4, tau: 0.0014 + rnd() * 0.0025 }, {
      at: t, amp: (0.08 + 0.5 * Math.pow(rnd(), 4)) * (0.45 + 0.55 * push(t)), pan: rnd() * 1.2 - 0.6, attack: 0.0006,
    });
  }

  const grains = 86;
  for (let i = 0; i < grains; i++) {
    const t = when((i + rnd()) / grains);
    const deep = c.at(41.4 + t);
    const amp = (0.16 + 0.84 * Math.pow(rnd(), 2.2)) * (0.5 + 0.5 * push(t));
    const f = 1500 * Math.pow(0.36, deep) * (0.7 + rnd() * 0.65);
    puff(out, sr, rnd, { freq: f, to: f * 0.7, q: 1.7, tau: 0.004 + 0.006 * rnd() + 0.004 * deep }, {
      at: t, amp: amp * 1.7, pan: rnd() - 0.5, attack: 0.0012,
    });
    // Each collapse nudges the basket, which is what makes it read as packing and not as rustling.
    const low = 400 * Math.pow(0.55, deep) * (0.75 + 0.6 * rnd());
    slide(out, sr, low * 1.25, low, 0.015, 0.008 + 0.007 * rnd(), { at: t, amp: amp * 0.34, attack: 0.002, pan: rnd() * 0.4 - 0.2 });
  }

  // Under the grains, the bed itself groans down, in fits.
  const wob = flutter(rnd, 38, 1);
  sweep(out, sr, rnd, 1.2, (t) => ({ amp: 0.3 * push(t) * Math.pow(wob(t) / 2, 2) * 3, freq: 640 - 330 * c.at(41.4 + t) }));
  return filter(out, sr, 'low', 3600);
}

// The bottom of the press. Dull because the coffee eats everything bright,
// satisfying because the basket and the counter answer a moment later.
function thunk(sr: number): Take {
  const out = take(sr, 0.9);
  const rnd = seeded('thunk');
  slide(out, sr, 108, 60, 0.12, 0.058, { at: 0, amp: 0.62, attack: 0.003 });
  // Laptop speakers start near 200 Hz, so the weight is said again up here.
  strike(out, sr, [[196, 0.95, 0.031], [257, 0.95, 0.026], [353, 0.8, 0.019], [487, 0.6, 0.013], [705, 0.36, 0.008], [1020, 0.16, 0.005]], { at: 0, attack: 0.002 });
  puff(out, sr, rnd, { kind: 'low', freq: 1900, to: 600, q: 0.7, tau: 0.007 }, { at: 0, amp: 1, attack: 0.0008 });
  // Noise in the same place keeps those from singing: a tamp has weight, not a note.
  puff(out, sr, rnd, { freq: 290, to: 210, q: 0.75, tau: 0.034 }, { at: 0, amp: 3, attack: 0.003 });
  // The last of the grains, closing.
  puff(out, sr, rnd, { freq: 620, to: 330, q: 0.8, tau: 0.024 }, { at: 0.003, amp: 1.1, attack: 0.003 });
  // Then the counter.
  strike(out, sr, [[118, 0.22, 0.09], [171, 0.24, 0.085], [229, 0.16, 0.07]], { at: 0.013, attack: 0.012 });
  for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * 1.15);
  return filter(out, sr, 'low', 3000);
}

/* The same coffee under a finger. Each clip is one small collapse, filed by how
 * hard the press already is, and the finger decides when the next one goes. */
const PRESS_CLIPS = 20;
export const PRESS: Clip[] = Array.from({ length: PRESS_CLIPS }, (_, i) => ({
  id: `press${i}`, peak: -13, room: 0.15,
  make: (sr) => {
    const deep = i / (PRESS_CLIPS - 1);
    const out = take(sr, 0.17, 2);
    const rnd = seeded(`press${i}`);
    // Tighter with force: more grains give way, in less time.
    const span = 0.085 - 0.045 * deep;
    const grains = 3 + Math.round(3 * deep);
    for (let g = 0; g < grains; g++) {
      const at = 0.002 + span * ((g + 0.8 * rnd()) / grains);
      const amp = g === 0 ? 1 : 0.25 + 0.6 * rnd();
      const f = 1500 * Math.pow(0.45, deep) * (0.75 + rnd() * 0.55);
      puff(out, sr, rnd, { freq: f, to: f * 0.7, q: 1.7, tau: 0.004 + 0.005 * rnd() + 0.004 * deep }, { at, amp: amp * 1.7, pan: rnd() - 0.5, attack: 0.0012 });
      const low = 400 * Math.pow(0.6, deep) * (0.75 + 0.6 * rnd());
      slide(out, sr, low * 1.25, low, 0.015, 0.009 + 0.007 * rnd(), { at, amp: amp * 0.36, attack: 0.002, pan: rnd() * 0.4 - 0.2 });
    }
    for (let g = 0; g < 7; g++) {
      puff(out, sr, rnd, { freq: (2000 - 900 * deep) * (0.65 + rnd() * 0.7), q: 1.4, tau: 0.0015 + rnd() * 0.0025 }, { at: rnd() * span * 1.3, amp: 0.1 + 0.3 * rnd(), pan: rnd() * 1.2 - 0.6, attack: 0.0006 });
    }
    const len = span + 0.05;
    sweep(out, sr, rnd, 1.3, (t) => ({ amp: 0.32 * Math.pow(Math.sin(Math.PI * Math.min(1, t / len)), 2), freq: 640 - 300 * deep }));
    return filter(out, sr, 'low', 3600);
  },
}));

// Past the bottom nothing is left to give, so it is the handle and the wrist that complain.
export const STRAIN: Clip[] = Array.from({ length: 7 }, (_, i) => ({
  id: `strain${i}`, peak: -21, room: 0.25,
  make: (sr) => {
    const k = i / 6;
    const out = take(sr, 0.2);
    const rnd = seeded(`strain${i}`);
    const len = 0.13;
    const swell = (t: number) => Math.sin(Math.PI * Math.min(1, (t + 0.02) / (len + 0.02)));
    for (let t = 0.003; t < len; t += (1 / (70 + 60 * k)) * (0.8 + 0.4 * rnd())) {
      strike(out, sr, scale([[318, 0.8, 0.012], [642, 0.9, 0.009], [1130, 0.45, 0.006], [1890, 0.15, 0.004]], (0.94 + 0.3 * k) * (0.86 + 0.28 * rnd())), { at: t, amp: swell(t) * (0.4 + 0.6 * rnd()), attack: 0.0015 });
      // Skin on wood. Without it this is a note, and a strain is not a note.
      puff(out, sr, rnd, { freq: 760 + 500 * rnd(), q: 1, tau: 0.005 }, { at: t, amp: swell(t) * 0.9 });
    }
    return filter(out, sr, 'low', 2600);
  },
}));

function polish(sr: number): Take {
  const out = take(sr, 1.25, 2);
  const rnd = seeded('polish');
  const yaw = curve(44.3, 45.7, (f) => f.tamper.yaw);
  const fastest = 2.1;
  const grain = flutter(rnd, 90, 0.35);
  const amp = (t: number) => Math.pow(Math.min(1, Math.max(0, yaw.rate(44.4 + t) / fastest)), 1.4) * Math.min(1, t / 0.12) * Math.min(1, Math.max(0, (1.2 - t) / 0.2));
  sweep(out, sr, rnd, 1.1, (t) => ({ amp: amp(t) * grain(t), freq: 1500 + 750 * Math.sin((Math.PI * t) / 1.2) }));
  sweep(out, sr, rnd, 0.9, (t) => ({ amp: 0.5 * amp(t), freq: 620 }));
  return filter(out, sr, 'low', 4200);
}

/* ---- Beans --------------------------------------------------------------- */

function beansToCup(sr: number): Take {
  const out = take(sr, 4.3, 2);
  const rnd = seeded('dose');
  const grams = curve(7.6, 11.7, (f) => f.beansG);
  for (let i = 1; i < 135; i++) {
    const t = grams.when(((i + 0.5) / 135) * 18) - 7.6 + (rnd() - 0.5) * 0.03;
    if (t < 0) continue;
    // The first beans ring the bare cup. Later ones land on beans.
    const bare = Math.pow(1 - i / 135, 2.5);
    const amp = 0.35 + 0.65 * rnd();
    const pan = rnd() * 0.8 - 0.4;
    const f = 1500 + 2100 * rnd();
    for (let b = 0, at = t, a = amp; b < 3; b++, at += 0.016 + rnd() * 0.045, a *= 0.42) {
      puff(out, sr, rnd, { freq: f * (1 + b * 0.12), q: 2.4, tau: 0.0022 + rnd() * 0.002 }, { at, amp: a * 1.5, pan });
      strike(out, sr, [[560 + 420 * rnd(), 0.5, 0.005], [f * 1.1, 0.35, 0.0035]], { at, amp: a, pan });
      if (bare > 0.03) strike(out, sr, scale([[2380, 0.5, 0.022], [3710, 0.3, 0.014]], 0.97 + rnd() * 0.06), { at, amp: a * bare, pan });
    }
  }
  return filter(out, sr, 'low', 5200);
}

function beansToHopper(sr: number): Take {
  const out = take(sr, 1.6, 2);
  const rnd = seeded('hopper');
  for (let i = 0; i < 135; i++) {
    const u = (i + rnd()) / 135;
    const at = 0.08 + 1.05 * (0.5 - Math.asin(1 - 2 * u) / Math.PI) + rnd() * 0.05;
    const amp = 0.3 + 0.7 * rnd();
    const pan = rnd() * 0.9 - 0.45;
    const f = 900 + 1300 * rnd();
    puff(out, sr, rnd, { freq: f, q: 1.8, tau: 0.003 + rnd() * 0.003 }, { at, amp: amp * 1.2, pan });
    // The clear cone is a small drum.
    strike(out, sr, [[430 + 60 * rnd(), 0.55, 0.012], [790 + 90 * rnd(), 0.4, 0.008], [f, 0.25, 0.004]], { at, amp, pan });
    puff(out, sr, rnd, { freq: f * 1.2, q: 2, tau: 0.002 }, { at: at + 0.02 + rnd() * 0.05, amp: amp * 0.4, pan });
  }
  return filter(out, sr, 'low', 3800);
}

/* ---- Prep ----------------------------------------------------------------- */

function setDown(sr: number): Take {
  const out = take(sr, 0.45);
  const rnd = seeded('set');
  slide(out, sr, 168, 128, 0.05, 0.05, { at: 0, amp: 1 });
  strike(out, sr, [[232, 0.55, 0.036], [351, 0.4, 0.026], [540, 0.22, 0.014]], { at: 0, attack: 0.002 });
  puff(out, sr, rnd, { kind: 'low', freq: 1100, q: 0.7, tau: 0.007 }, { at: 0, amp: 0.6 });
  strike(out, sr, STEEL, { at: 0.001, amp: 0.1 });
  slide(out, sr, 190, 160, 0.03, 0.022, { at: 0.062, amp: 0.3 });
  strike(out, sr, STEEL, { at: 0.063, amp: 0.05 });
  return out;
}

function stir(sr: number): Take {
  const T = 27.2;
  const out = take(sr, 5.5, 2);
  const rnd = seeded('stir');
  const x = curve(T - 0.05, T + 5.5, (f) => f.wdt.pos.x);
  const z = curve(T - 0.05, T + 5.5, (f) => f.wdt.pos.z);
  const speed = (t: number) => Math.min(1, Math.pow(Math.hypot(x.rate(T + t), z.rate(T + t)) / 14, 0.6));
  // Louder on the near side of each circle: one breath per turn.
  const turn = (t: number) => 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 1.1 * t));
  for (const [freq, q, level] of [[2500, 0.9, 1], [4300, 1.1, 0.7]]) {
    const g = flutter(rnd, 55, 0.7);
    const slow = flutter(rnd, 7, 0.3);
    sweep(out, sr, rnd, q, (t) => ({ amp: level * speed(t) * turn(t) * g(t) * slow(t), freq: freq * (0.92 + 0.16 * turn(t)) }));
  }
  // Now and then a needle finds the wall.
  for (let t = 0.35; t < 5; t += 0.16 + rnd() * 0.42) {
    strike(out, sr, [[3650 + 500 * rnd(), 0.5, 0.006], [5400 + 700 * rnd(), 0.35, 0.004]], { at: t, amp: 0.4 * speed(t) * (0.4 + 0.6 * rnd()), pan: rnd() - 0.5 });
  }
  return filter(out, sr, 'low', 5600);
}

function levelSpin(sr: number): Take {
  const T = 35.1;
  const out = take(sr, 2.35, 2);
  const rnd = seeded('level');
  const yaw = curve(T - 0.05, T + 2.4, (f) => f.leveller.yaw);
  const spin = (t: number) => Math.min(1, Math.max(0, yaw.rate(T + t) / 9.5));
  const g = flutter(rnd, 40, 0.45);
  // The rim is never perfectly round, so the slide breathes once per turn.
  const turn = (t: number) => 0.72 + 0.28 * Math.sin(yaw.at(T + t));
  sweep(out, sr, rnd, 2.6, (t) => ({ amp: spin(t) * g(t) * turn(t), freq: 1000 + 260 * spin(t) }));
  sweep(out, sr, rnd, 0.9, (t) => ({ amp: 0.45 * spin(t) * g(t + 1), freq: 420 }));
  sweep(out, sr, rnd, 9, (t) => ({ amp: 0.4 * spin(t) * turn(t), freq: 1870 }));
  strike(out, sr, STEEL, { at: 0, amp: 0.3 });
  return filter(out, sr, 'low', 3600);
}

/* ---- Machine --------------------------------------------------------------- */

function lugsIn(sr: number): Take {
  const out = take(sr, 0.4);
  const rnd = seeded('lugs');
  for (const [at, amp, pitch] of [[0, 1, 1], [0.034, 0.6, 0.91]]) {
    strike(out, sr, scale(STEEL, pitch, 1.1), { at, amp: amp * 0.6 });
    strike(out, sr, [[212, 0.8, 0.026], [418, 0.6, 0.02]], { at, amp, attack: 0.0015 });
    puff(out, sr, rnd, { kind: 'low', freq: 2400, q: 0.7, tau: 0.004 }, { at, amp: amp * 0.7 });
  }
  return filter(out, sr, 'low', 5000);
}

// A rubber gasket under load: it grips, slips, grips again, faster and tighter as the handle comes round.
function creak(sr: number): Take {
  const T = 58.7;
  const out = take(sr, 1.35);
  const rnd = seeded('creak');
  const yaw = curve(T - 0.05, T + 1.4, (f) => f.portafilter.yaw);
  const turn = (t: number) => Math.min(1, Math.max(0, yaw.rate(T + t) / 0.85));
  for (let t = 0.05; t < 1.28; ) {
    const k = t / 1.3;
    const amp = turn(t) * (0.25 + 0.75 * k) * (0.35 + 0.65 * rnd());
    const pitch = (0.9 + 0.32 * k) * (0.93 + 0.14 * rnd());
    strike(out, sr, scale([[232, 0.9, 0.012], [487, 0.8, 0.009], [905, 0.5, 0.006], [1540, 0.22, 0.004]], pitch), { at: t, amp });
    t += (1 / (26 + 44 * k)) * (0.82 + 0.36 * rnd());
  }
  const g = flutter(rnd, 60, 0.6);
  sweep(out, sr, rnd, 1.2, (t) => ({ amp: 0.5 * turn(t) * (0.3 + 0.7 * (t / 1.3)) * g(t), freq: 700 + 350 * (t / 1.3) }));
  return filter(out, sr, 'low', 2400);
}

function seated(sr: number): Take {
  const out = take(sr, 0.4);
  const rnd = seeded('seat');
  slide(out, sr, 126, 84, 0.05, 0.04, { at: 0, amp: 0.8 });
  strike(out, sr, [[205, 0.8, 0.03], [312, 0.6, 0.022], [505, 0.35, 0.012], [1150, 0.08, 0.012]], { at: 0, attack: 0.002 });
  puff(out, sr, rnd, { kind: 'low', freq: 900, q: 0.7, tau: 0.009 }, { at: 0, amp: 0.55 });
  return out;
}

function valve(pitch: number) {
  return (sr: number): Take => {
    const out = take(sr, 0.3);
    const rnd = seeded(`paddle${pitch}`);
    for (const [at, amp, p] of [[0, 0.4, 1.12], [0.03, 1, 1]]) {
      strike(out, sr, scale([[920, 0.8, 0.011], [1630, 0.8, 0.009], [2710, 0.4, 0.006]], pitch * p), { at, amp: amp * 0.6 });
      strike(out, sr, [[196 * pitch, 0.7, 0.02], [388 * pitch, 0.6, 0.014]], { at, amp, attack: 0.001 });
      puff(out, sr, rnd, { freq: 1900 * pitch, q: 0.8, tau: 0.0025 }, { at, amp: amp * 0.9 });
    }
    return filter(out, sr, 'low', 4600);
  };
}

/* ---- Water ------------------------------------------------------------------- */

/** A drop meeting coffee: a small bubble closes, and its note climbs as it shrinks. */
function drop(out: Take, sr: number, at: number, freq: number, amp: number, tau: number, pan = 0, loop = false) {
  slide(out, sr, freq, freq * 1.28, 0.03, tau, { at, amp, pan, attack: 0.0025, loop });
}

function firstDrips(sr: number): Take {
  const out = take(sr, 3, 2);
  const rnd = seeded('drips');
  let gap = 0.34;
  for (let i = 0, t = 0.02; t < 2.6; i++, t += gap * (0.8 + rnd() * 0.4), gap = Math.max(0.055, gap * 0.87)) {
    const bare = Math.pow(0.6, i);
    const amp = (0.55 + 0.45 * rnd()) * Math.min(1, (2.8 - t) / 1.2);
    puff(out, sr, rnd, { freq: 1700 + 900 * rnd(), q: 1.4, tau: 0.003 }, { at: t, amp: amp * 0.5, pan: rnd() * 0.4 - 0.2 });
    drop(out, sr, t + 0.004, 620 + 520 * rnd(), amp * (0.8 - 0.4 * bare), 0.014 + 0.008 * rnd(), rnd() * 0.4 - 0.2);
    if (bare > 0.04) strike(out, sr, GLASS, { at: t, amp: amp * bare * 0.14 });
  }
  return filter(out, sr, 'low', 4200);
}

function lastDrips(sr: number): Take {
  const out = take(sr, 1.7, 2);
  const rnd = seeded('last');
  for (const [at, freq, amp] of [[0.02, 760, 0.6], [0.16, 610, 0.7], [0.34, 700, 0.6], [0.6, 560, 0.8], [1.25, 495, 1]]) {
    puff(out, sr, rnd, { freq: 1500, q: 1.2, tau: 0.003 }, { at, amp: amp * 0.25 });
    drop(out, sr, at + 0.003, freq, amp, 0.026, rnd() * 0.3 - 0.15);
    drop(out, sr, at + 0.045, freq * 1.5, amp * 0.3, 0.012, rnd() * 0.3 - 0.15);
  }
  return filter(out, sr, 'low', 3200);
}

// Spent water leaving the group once the pump lets go.
function vent(sr: number): Take {
  const o = take(sr, 0.75, 2);
  const g = flutter(seeded('ventG'), 28, 0.2);
  sweep(o, sr, seeded('vent'), 0.8, (t) => ({ amp: Math.min(1, t / 0.02) * Math.exp(-t / 0.15) * g(t), freq: 900 + 1500 * Math.exp(-t / 0.18) }));
  return filter(o, sr, 'low', 4000);
}

/** The paddle's sounds belong to the lever, not to a second of the film. */
export const LEVER = {
  half: { id: 'paddleHalf', peak: -16, room: 0.35, make: valve(1) },
  full: { id: 'paddleFull', peak: -14, room: 0.35, make: valve(0.94) },
  off: { id: 'paddleOff', peak: -14, room: 0.35, make: valve(0.88) },
  vent: { id: 'vent', peak: -16, room: 0.3, make: vent },
} satisfies Record<string, Clip>;

/** One heavy drop at a time, for a shot that can barely get through. */
export const DROPS: Clip[] = [640, 720, 560, 810, 600, 690].map((freq, i) => ({
  id: `drop${i}`, peak: -18, room: 0.4,
  make: (sr) => {
    const out = take(sr, 0.25, 2);
    const rnd = seeded(`drop${i}`);
    const pan = rnd() * 0.4 - 0.2;
    puff(out, sr, rnd, { freq: 1700, q: 1.3, tau: 0.003 }, { at: 0, amp: 0.3, pan });
    drop(out, sr, 0.003, freq, 0.9, 0.022, pan);
    drop(out, sr, 0.04 + 0.02 * rnd(), freq * 1.5, 0.28, 0.011, pan);
    return filter(out, sr, 'low', 3600);
  },
}));

/* ---- The beaker ------------------------------------------------------------------- */

// When it moves is read off the picture, so retuning its journey retunes these.
const REST = sample(84).beaker.pos.clone();
const ARRIVES = moment(60.5, 63, (f) => f.beaker.pos.distanceTo(REST) < 0.03);
const LEAVES = moment(84, 100, (f) => f.beaker.pos.y > REST.y + 0.04);
const EMPTY = moment(LEAVES, 106, (f) => f.decant > 0.999);
const LANDED = sample(106).beaker.pos.y;
const LANDS = moment(EMPTY, 106, (f) => f.beaker.pos.y < LANDED + 0.05);
const SWIRLS = moment(LEAVES, 106, (f) => f.swirl > 0.01);
const SWIRLED = moment(SWIRLS + 0.1, 106, (f) => f.swirl < 0.01);

// Coffee going round a glass: more a breath than a splash, once per turn, with a bubble here and there.
function swirl(sr: number): Take {
  const out = take(sr, SWIRLED - SWIRLS + 0.15, 2);
  const rnd = seeded('swirl');
  const hard = curve(SWIRLS, SWIRLED + 0.2, (f) => f.swirl);
  const turn = (t: number) => 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 2.1 * t - 1), 1.5);
  const g = flutter(rnd, 26, 0.35);
  const amp = (t: number) => hard.at(SWIRLS + t) * turn(t);
  sweep(out, sr, rnd, 1.5, (t) => ({ amp: amp(t) * g(t), freq: 560 + 380 * turn(t) }));
  sweep(out, sr, rnd, 1.1, (t) => ({ amp: 0.3 * amp(t) * g(t + 2), freq: 1900 }));
  for (let t = 0.1; t < SWIRLED - SWIRLS; t += 0.03 + rnd() * 0.07) {
    drop(out, sr, t, 520 + 700 * rnd(), 0.4 * amp(t) * rnd(), 0.01 + 0.008 * rnd(), rnd() - 0.5);
  }
  return filter(out, sr, 'low', 3400);
}

/* ---- The list ------------------------------------------------------------------ */

const strikeOnce = (seconds: number, draw: (out: Take, sr: number) => void) => (sr: number) => {
  const out = take(sr, seconds);
  draw(out, sr);
  return out;
};

export const CUES: Cue[] = [
  {
    id: 'bean', t: 7, peak: -19, room: 0.35,
    make: strikeOnce(0.35, (o, sr) => {
      for (const [at, a, p] of [[0, 1, 1], [0.075, 0.45, 1.05], [0.122, 0.2, 1.08]]) {
        strike(o, sr, scale([[930, 0.4, 0.007], [2800, 1, 0.014], [4150, 0.4, 0.008]], p), { at, amp: a });
      }
    }),
  },
  { id: 'dose', t: 7.6, peak: -18, room: 0.3, join: true, make: beansToCup },
  { id: 'hopper', t: 14.9, peak: -17, room: 0.25, join: true, make: beansToHopper },
  {
    id: 'unfork', t: 23.95, peak: -27, room: 0.3,
    make: strikeOnce(0.3, (o, sr) => {
      strike(o, sr, STEEL, { at: 0, amp: 0.5 });
      strike(o, sr, scale(STEEL, 0.86, 1.4), { at: 0.05, amp: 1 });
      strike(o, sr, [[280, 0.8, 0.02]], { at: 0.05 });
    }),
  },
  { id: 'setdown', t: 26.2, peak: -15, room: 0.35, make: setDown },
  { id: 'stir', t: 27.2, peak: -20.5, room: 0.15, join: true, make: stir },
  { id: 'level', t: 35.1, peak: -21, room: 0.2, join: true, make: levelSpin },
  {
    id: 'touch', t: 40, peak: -23, room: 0.4,
    make: strikeOnce(0.35, (o, sr) => {
      strike(o, sr, [[1420, 0.25, 0.012], [3200, 1, 0.03], [5100, 0.5, 0.018]], { at: 0 });
      strike(o, sr, [[240, 0.7, 0.022], [410, 0.4, 0.014]], { at: 0, attack: 0.002 });
    }),
  },
  { id: 'crunch', t: 41.4, peak: -9, room: 0.15, join: true, byHand: 'never', make: crunch },
  { id: 'thunk', t: 43.4, peak: -4.5, room: 0.3, byHand: 'must', make: thunk },
  { id: 'polish', t: 44.4, peak: -21, room: 0.2, join: true, make: polish },
  {
    id: 'release', t: 45.7, peak: -20, room: 0.4,
    make: strikeOnce(0.8, (o, sr) => {
      slide(o, sr, 190, 350, 0.03, 0.022, { at: 0, amp: 1, attack: 0.004 });
      puff(o, sr, seeded('release'), { kind: 'low', freq: 1300, q: 0.7, tau: 0.007 }, { at: 0, amp: 0.4, attack: 0.002 });
      strike(o, sr, [[2350, 0.12, 0.09], [3920, 0.08, 0.07], [5600, 0.03, 0.04]], { at: 0.012, attack: 0.004 });
    }),
  },
  {
    id: 'clink', t: 51.3, peak: -19, room: 0.35,
    make: strikeOnce(0.45, (o, sr) => {
      for (const [at, a, p] of [[0, 1, 1], [0.043, 0.35, 1.03]]) {
        strike(o, sr, scale([[2650, 0.3, 0.02], [4200, 1, 0.042], [6700, 0.45, 0.028]], p), { at, amp: a });
      }
      strike(o, sr, [[520, 0.6, 0.01], [860, 0.5, 0.008]], { at: 0, attack: 0.0015 });
    }),
  },
  {
    id: 'lift', t: 53.8, peak: -27, room: 0.25,
    make: (sr) => {
      const o = take(sr, 0.4);
      const rnd = seeded('lift');
      const g = flutter(rnd, 45, 0.6);
      sweep(o, sr, rnd, 1.3, (t) => ({ amp: Math.sin(Math.PI * Math.min(1, t / 0.32)) * g(t), freq: 1100 + 1500 * t }));
      return filter(o, sr, 'low', 3000);
    },
  },
  { id: 'lugs', t: 58.3, peak: -14, room: 0.35, make: lugsIn },
  { id: 'creak', t: 58.7, peak: -18, room: 0.25, join: true, make: creak },
  { id: 'seated', t: 60, peak: -11, room: 0.35, make: seated },
  {
    id: 'beaker', t: ARRIVES, peak: -19, room: 0.4,
    make: strikeOnce(0.6, (o, sr) => {
      strike(o, sr, GLASS, { at: 0, amp: 0.8 });
      strike(o, sr, scale(GLASS, 1.02), { at: 0.052, amp: 0.3 });
      strike(o, sr, [[330, 0.7, 0.014]], { at: 0, attack: 0.0015 });
    }),
  },
  { id: 'drips', t: 70.8, clock: 'pour', peak: -20, room: 0.35, join: true, make: firstDrips },
  { id: 'last', t: 84.25, clock: 'pour', peak: -21, room: 0.4, join: true, level: (f) => Math.min(1, f.yieldG / 4), make: lastDrips },
  {
    id: 'leaves', t: LEAVES, peak: -23, room: 0.45,
    make: strikeOnce(0.6, (o, sr) => {
      strike(o, sr, scale(GLASS, 1.03, 0.8), { at: 0, amp: 0.45 });
      strike(o, sr, scale(GLASS, 1, 1.3), { at: 0.047, amp: 1 });
      strike(o, sr, [[410, 0.3, 0.01]], { at: 0.047, attack: 0.0015 });
    }),
  },
  { id: 'swirl', t: SWIRLS, peak: -23, room: 0.3, join: true, make: swirl },
  {
    // Empty now, so it rings a little more than it did under the machine.
    id: 'lands', t: LANDS, peak: -18, room: 0.4,
    make: strikeOnce(0.7, (o, sr) => {
      for (const [at, a, p] of [[0, 1, 1], [0.066, 0.35, 1.015]]) {
        strike(o, sr, scale(GLASS, 0.96 * p, 1.4), { at, amp: a * 0.6 });
        strike(o, sr, [[205, 0.8, 0.03], [338, 0.7, 0.022], [560, 0.4, 0.013]], { at, amp: a, attack: 0.002 });
      }
    }),
  },
];

/* ---- Loops: machines and pouring, steered live by the frame -------------------- */

export type LoopId = 'motor' | 'crackle' | 'pump' | 'pour' | 'spit' | 'room';

/** Every partial is a whole number of cycles per loop, and noise wraps, so there is no seam to hear. */
export const LOOPS: Record<LoopId, (sr: number) => Take> = {
  // A geared motor and seven burr flutes: hum, a growl on top, and a rattle the growl shakes.
  motor: (sr) => {
    const T = 2;
    const out = take(sr, T, 2);
    const rnd = seeded('motor');
    const n = out[0].length;
    const lowNoise = filter(out.map((c) => c.map(() => rnd() * 2 - 1)), sr, 'band', 900, 0.55, true);
    // Uneven feeding. Without it the ear hears an organ, not a grinder.
    const feed = flutter(rnd, 24, 0.3, 24 * T);
    const flute = (t: number) => 0.62 + 0.26 * Math.sin(2 * Math.PI * 23 * t) + 0.12 * Math.sin(2 * Math.PI * 7 * t + 1);
    const partials: [number, number][] = [[110, 0.34], [220, 0.42], [330, 0.3], [440, 0.22], [550, 0.1], [660, 0.14], [880, 0.06], [1320, 0.04]];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const growl = flute(t) * feed(t);
      let hum = 0;
      for (let p = 0; p < partials.length; p++) hum += partials[p][1] * Math.sin(2 * Math.PI * partials[p][0] * t + p * 1.7);
      for (let h = 0; h < 2; h++) out[h][i] = hum * (0.55 + 0.45 * growl) + lowNoise[h][i] * growl * 3.4;
    }
    return out;
  },
  crackle: (sr) => {
    const T = 3;
    const out = take(sr, T, 2);
    const rnd = seeded('crackle');
    for (let i = 0; i < 315; i++) {
      const big = Math.pow(rnd(), 4);
      const f = 700 + 2100 * rnd() * (1 - 0.5 * big);
      puff(out, sr, rnd, { freq: f, q: 1.6, tau: 0.002 + 0.007 * big + 0.002 * rnd() }, {
        at: rnd() * T, amp: 0.18 + 0.82 * big, pan: rnd() * 1.2 - 0.6, loop: true,
      });
    }
    return filter(out, sr, 'low', 4200, 0.707, true);
  },
  pump: (sr) => {
    const T = 2;
    const out = take(sr, T, 2);
    const rnd = seeded('pump');
    const n = out[0].length;
    const air = filter(out.map((c) => c.map(() => rnd() * 2 - 1)), sr, 'band', 700, 0.7, true);
    const partials: [number, number][] = [[50, 0.24], [100, 0.5], [150, 0.4], [200, 0.62], [250, 0.34], [300, 0.42], [400, 0.26], [500, 0.15], [600, 0.13], [800, 0.07]];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const beat = 0.9 + 0.1 * Math.sin(2 * Math.PI * 3 * t);
      // The piston comes back a hundred times a second and the water shivers with it.
      const stroke = Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 100 * t), 2);
      let hum = 0;
      for (let p = 0; p < partials.length; p++) hum += partials[p][1] * Math.sin(2 * Math.PI * partials[p][0] * t + p * p * 0.9);
      for (let h = 0; h < 2; h++) out[h][i] = hum * beat + air[h][i] * stroke * 0.9;
    }
    return out;
  },
  // Not a hiss: a stream into a cup is a crowd of small bubbles with a little air around them.
  pour: (sr) => {
    const T = 3.4;
    const out = take(sr, T, 2);
    const rnd = seeded('pour');
    const air = filter(filter(out.map((c) => c.map(() => rnd() * 2 - 1)), sr, 'low', 900, 0.707, true), sr, 'high', 260, 0.707, true);
    for (let i = 0; i < 480; i++) {
      const f = 380 + 1250 * rnd() * rnd();
      drop(out, sr, rnd() * T, f, 0.25 + 0.75 * Math.pow(rnd(), 3), 0.007 + 0.012 * rnd(), rnd() * 1.2 - 0.6, true);
    }
    for (let h = 0; h < 2; h++) for (let i = 0; i < out[h].length; i++) out[h][i] += air[h][i] * 0.55;
    return out;
  },
  // Water finding a hole: a thin hiss that keeps catching and spitting.
  spit: (sr) => {
    const T = 2.6;
    const out = take(sr, T, 2);
    const rnd = seeded('spit');
    const n = out[0].length;
    const hiss = filter(filter(out.map((c) => c.map(() => rnd() * 2 - 1)), sr, 'band', 5200, 0.8, true), sr, 'high', 2400, 0.707, true);
    const fast = flutter(rnd, 70, 0.6, 70 * T);
    const slow = flutter(rnd, 10, 0.45, 10 * T);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const k = Math.pow(fast(t), 1.6) * slow(t);
      for (let h = 0; h < 2; h++) out[h][i] = hiss[h][i] * k;
    }
    for (let i = 0; i < 60; i++) {
      puff(out, sr, rnd, { freq: 2600 + 3200 * rnd(), q: 1.2, tau: 0.002 + 0.007 * rnd() }, { at: rnd() * T, amp: 0.2 + 0.7 * Math.pow(rnd(), 3), pan: rnd() - 0.5, loop: true });
    }
    return filter(out, sr, 'low', 8000, 0.707, true);
  },
  // A quiet kitchen. Nobody notices it until it is taken away just before the tamp.
  room: (sr) => {
    const out = take(sr, 3.2, 2);
    const rnd = seeded('room');
    for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] = rnd() * 2 - 1;
    filter(out, sr, 'low', 240, 0.6, true);
    return filter(out, sr, 'high', 70, 0.6, true);
  },
};

/** The kitchen's answer: a few early taps off tile and wood, then a short dark tail. */
export function roomImpulse(sr: number): Take {
  const out = take(sr, 0.42, 2);
  const rnd = seeded('impulse');
  for (const ch of out) {
    for (let i = 0; i < ch.length; i++) {
      const t = i / sr;
      ch[i] = t < 0.006 ? 0 : (rnd() * 2 - 1) * Math.exp(-t / 0.075) * 0.5;
    }
    for (const at of [0.007, 0.0113, 0.0171, 0.026]) ch[Math.round((at + rnd() * 0.002) * sr)] += (rnd() < 0.5 ? -1 : 1) * (1.6 - at * 30);
  }
  filter(out, sr, 'low', 3000);
  filter(out, sr, 'high', 140);
  // Unit energy, so `room` in the cue list means the same thing at any sample rate.
  let e = 0;
  for (const v of out[0]) e += v * v;
  const k = 1 / Math.sqrt(e);
  for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return out;
}

export const render = (make: (sr: number) => Take, sr: number, peak = 0): Take => {
  const out = normalize(make(sr));
  const k = db(peak);
  for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return out;
};
