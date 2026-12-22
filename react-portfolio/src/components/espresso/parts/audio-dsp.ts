/*
 * A very small synthesis kit. Sounds are drawn sample by sample into arrays
 * instead of wired from live nodes: struck things are sums of damped sines,
 * loose things are clouds of filtered noise grains, and both need more voices
 * than a node graph should start on a busy frame.
 */

/** One or two channels. */
export type Take = Float32Array[];
export type Rand = () => number;

/** [frequency Hz, level, decay to 1/e in seconds] */
export type Mode = [freq: number, amp: number, tau: number];

export const take = (sr: number, seconds: number, channels = 1): Take =>
  Array.from({ length: channels }, () => new Float32Array(Math.ceil(sr * seconds)));

export type FilterKind = 'low' | 'high' | 'band';

/** RBJ biquad. Feed it one sample at a time; `set` may be called mid-stream. */
export function biquad(kind: FilterKind, sr: number) {
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return {
    set(freq: number, q: number) {
      const w = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
      const c = Math.cos(w);
      const alpha = Math.sin(w) / (2 * q);
      const n = 1 / (1 + alpha);
      if (kind === 'band') {
        b0 = alpha * n;
        b1 = 0;
        b2 = -b0;
      } else {
        const k = kind === 'low' ? 1 - c : 1 + c;
        b0 = b2 = (k / 2) * n;
        b1 = (kind === 'low' ? k : -k) * n;
      }
      a1 = -2 * c * n;
      a2 = (1 - alpha) * n;
      return this;
    },
    run(x: number) {
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      return y;
    },
  };
}

/** Filters in place. A looped take goes round twice, so its end already knows its beginning and the seam is silent. */
export function filter(out: Take, sr: number, kind: FilterKind, freq: number, q = 0.707, loop = false): Take {
  for (const ch of out) {
    const f = biquad(kind, sr).set(freq, q);
    if (loop) for (let i = 0; i < ch.length; i++) f.run(ch[i]);
    for (let i = 0; i < ch.length; i++) ch[i] = f.run(ch[i]);
  }
  return out;
}

const pans = (channels: number, pan: number) =>
  channels === 1 ? [1] : [Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2, Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2];

interface Placed {
  at: number;
  amp?: number;
  /** -1 left to 1 right. */
  pan?: number;
  attack?: number;
  /** Wrap past the end back to the start. */
  loop?: boolean;
}

/** Strike something: every mode rings at once and dies at its own rate. */
export function strike(out: Take, sr: number, modes: Mode[], { at, amp = 1, pan = 0, attack = 0.0008, loop = false }: Placed) {
  const g = pans(out.length, pan);
  const start = Math.round(at * sr);
  const N = out[0].length;
  for (const [freq, level, tau] of modes) {
    // A decaying rotation, so the inner loop never calls sin or exp.
    const w = (2 * Math.PI * freq) / sr;
    const k = Math.exp(-1 / (tau * sr));
    const c = Math.cos(w) * k;
    const s = Math.sin(w) * k;
    let re = level * amp;
    let im = 0;
    const n = Math.round(tau * 7 * sr);
    const rise = Math.max(1, attack * sr);
    for (let i = 0; i < n; i++) {
      let j = start + i;
      if (j >= N) {
        if (!loop) break;
        j %= N;
      }
      if (j >= 0) {
        const v = im * (i < rise ? i / rise : 1);
        for (let h = 0; h < out.length; h++) out[h][j] += v * g[h];
      }
      const t = re * c - im * s;
      im = re * s + im * c;
      re = t;
    }
  }
}

/** One grain: a puff of noise through a band, with a soft front and an exponential tail. */
export function puff(
  out: Take,
  sr: number,
  rnd: Rand,
  shape: { kind?: FilterKind; freq: number; to?: number; q?: number; tau: number },
  { at, amp = 1, pan = 0, attack = 0.001, loop = false }: Placed,
) {
  const g = pans(out.length, pan);
  const q = shape.q ?? 0.9;
  const f = biquad(shape.kind ?? 'band', sr).set(shape.freq, q);
  const start = Math.round(at * sr);
  const N = out[0].length;
  const n = Math.round((attack + shape.tau * 7) * sr);
  const k = Math.exp(-1 / (shape.tau * sr));
  const rise = Math.max(1, attack * sr);
  let env = 1;
  for (let i = 0; i < n; i++) {
    let j = start + i;
    if (j >= N) {
      if (!loop) break;
      j %= N;
    }
    if (shape.to && i % 32 === 0) f.set(shape.freq * Math.pow(shape.to / shape.freq, i / n), q);
    if (i > rise) env *= k;
    const v = f.run(rnd() * 2 - 1) * amp * env * (i < rise ? i / rise : 1);
    if (j >= 0) for (let h = 0; h < out.length; h++) out[h][j] += v * g[h];
  }
}

/** A sine that slides in pitch: the chest of a thud, or a bubble closing. */
export function slide(out: Take, sr: number, from: number, to: number, glide: number, tau: number, { at, amp = 1, pan = 0, attack = 0.002, loop = false }: Placed) {
  const g = pans(out.length, pan);
  const start = Math.round(at * sr);
  const N = out[0].length;
  const n = Math.round((attack + tau * 7) * sr);
  const rise = attack * sr;
  const kGlide = Math.exp(-3 / (glide * sr));
  const kEnv = Math.exp(-1 / (tau * sr));
  let phase = 0;
  let bend = from - to;
  let env = amp;
  for (let i = 0; i < n; i++) {
    let j = start + i;
    if (j >= N) {
      if (!loop) break;
      j %= N;
    }
    phase += (2 * Math.PI * (to + bend)) / sr;
    bend *= kGlide;
    env *= kEnv;
    const v = Math.sin(phase) * env * (i < rise ? i / rise : 1);
    if (j >= 0) for (let h = 0; h < out.length; h++) out[h][j] += v * g[h];
  }
}

/** Continuous noise through a moving band. `shape` is asked for level and pitch every 32 samples. */
export function sweep(out: Take, sr: number, rnd: Rand, q: number, shape: (t: number) => { amp: number; freq: number }, kind: FilterKind = 'band') {
  for (const ch of out) {
    const f = biquad(kind, sr);
    let amp = 0, step = 0;
    for (let i = 0; i < ch.length; i++) {
      if (i % 32 === 0) {
        const s = shape(i / sr);
        f.set(s.freq, q);
        step = (s.amp - amp) / 32;
      }
      amp += step;
      ch[i] += f.run(rnd() * 2 - 1) * amp;
    }
  }
}

/** Slow random flutter around 1, so friction never sounds like a steady hiss. Repeats after `n` steps. */
export function flutter(rnd: Rand, rate: number, depth: number, n = 256) {
  const v = Float32Array.from({ length: n }, () => rnd());
  return (t: number) => {
    const x = t * rate;
    const i = Math.floor(x);
    const k = x - i;
    const e = k * k * (3 - 2 * k);
    return 1 - depth + 2 * depth * (v[i % n] * (1 - e) + v[(i + 1) % n] * e);
  };
}

/** Scale so the loudest sample is exactly 1. Levels are then set in one place, the cue list. */
export function normalize(out: Take): Take {
  let peak = 1e-9;
  for (const ch of out) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
  for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] /= peak;
  return out;
}

export const db = (x: number) => Math.pow(10, x / 20);
