import { clamp01, lerp, smooth } from './curves';

/*
 * What the visitor did. The film is a pure function of (time, run): leave the
 * run alone and it plays by the book, change one habit and everything after it
 * answers. A run is never edited in place: make a new one with withRun().
 */

export type Grind = 'coarse' | 'right' | 'fine';

export interface Run {
  grind: Grind;
  /** False when the needle tool was skipped. */
  stirred: boolean;
  /** The heaviest the tamp got. */
  tampKg: number;
  /** What the paddle asks for: [shot second, bar], in order. Stopping is stopSec, not a zero here. */
  paddle: readonly (readonly [sec: number, bar: number])[];
  /** Shot second at which the visitor stopped. Infinity while it is still pouring. */
  stopSec: number;
  /** The shot clock while someone is at the paddle. Null: read it off the film. */
  live: number | null;
  /** Kilos under a finger that has not let go yet. Null: read them off the film. */
  press: number | null;
}

export const DOSE = 18;
export const TARGET_G = 36;
export const BOOK: Run = { grind: 'right', stirred: true, tampKg: 15, paddle: [[0, 3], [7, 9]], stopSec: 28, live: null, press: null };

export const withRun = (r: Run, change: Partial<Run>): Run => ({ ...r, ...change });

/** How long the visitor left it at a gentle pressure before pushing. */
export const preSecOf = (r: Run) => r.paddle.find(([, bar]) => bar > 5)?.[0] ?? 7;

/* ---- The shot ---------------------------------------------------------------- */

export interface ShotAt {
  bar: number;
  /** 0 dry, 1 wet to the floor. */
  wet: number;
  /** Grams a second. By the book it peaks near 2.1. */
  flow: number;
  g: number;
  /** 0 even, 1 most of the water is going down one hole. */
  channel: number;
  /** How hard that hole is spraying right now, 0 to 1. */
  jet: number;
  cremaMl: number;
  coffeeMl: number;
  blond: number;
}

export interface Shot {
  at(sec: number): ShotAt;
  /** Shot second of the first drop. Infinity if nothing ever came. */
  first: number;
  /** In the glass once the last drips are done. */
  total: ShotAt;
}

const DT = 1 / 30;
const SPAN = 90;
/** Tuned so that the book run is stopped at 35.2 g and drips to 36. */
const K = 0.2111;
const SPEED: Record<Grind, number> = { coarse: 2.5, right: 1, fine: 0.34 };
const FOAM: Record<Grind, number> = { coarse: 3, right: 6.6, fine: 5.4 };
/** Crema is about half as dense as the coffee under it, so it fools the eye and not the scale. */
const CREMA_DENSITY = 0.5;
const COFFEE_DENSITY = 1.03;

const FIELDS = ['bar', 'wet', 'flow', 'g', 'channel', 'jet', 'cremaMl', 'coffeeMl', 'blond'] as const;

function simulate(run: Run): Shot {
  const n = Math.ceil(SPAN / DT) + 1;
  const table = new Float32Array(n * FIELDS.length);
  const speed = SPEED[run.grind];
  let bar = 0, wet = 0, hole = 0, g = 0, next = 0, target = 0, rushed = 0, first = Infinity;

  for (let i = 0; i < n; i++) {
    const sec = i * DT;
    while (next < run.paddle.length && run.paddle[next][0] <= sec) target = run.paddle[next++][1];
    const stopped = sec >= run.stopSec;
    const want = stopped ? 0 : target;
    bar += Math.max(-14, Math.min(3.4, (want - bar) * 3)) * DT;

    // Full pressure on dry coffee breaks the puck open.
    if (wet < 0.5 && bar > 5 && !stopped) rushed = Math.min(0.55, rushed + 0.5 * DT);
    const channel = clamp01((run.stirred ? 0 : 0.8) + rushed + (run.grind === 'coarse' ? 0.12 : 0));

    const soak = (bar / 22.6) * Math.sqrt(speed);
    wet = Math.min(1, wet + soak * DT);
    // Water in a gap does not wait for the rest of the puck.
    hole = Math.min(1, hole + soak * (1 + 2.6 * channel) * DT);
    const through = smooth((wet - 0.94) / 0.06);
    const leak = channel > 0.05 ? smooth((hole - 0.9) / 0.1) * channel : 0;
    const flow = K * speed * bar * (0.75 + 0.25 * clamp01(g / 20)) * (through * (1 - 0.45 * channel) + leak * 1.5);
    g += flow * DT;
    if (g > 0.05 && first === Infinity) first = sec;

    const spent = Math.max(0, sec - run.stopSec);
    const foam = FOAM[run.grind] * (1 - 0.35 * channel) * (1 - Math.exp(-g / 13)) * (0.9 + 0.1 * Math.exp(-spent / 14));
    const cremaMl = Math.min(foam, g * 1.2);
    const row = i * FIELDS.length;
    table[row] = bar;
    table[row + 1] = wet;
    table[row + 2] = flow;
    table[row + 3] = g;
    table[row + 4] = channel;
    table[row + 5] = leak * clamp01(bar / 9);
    table[row + 6] = cremaMl;
    table[row + 7] = (g - cremaMl * CREMA_DENSITY) / COFFEE_DENSITY;
    table[row + 8] = clamp01((g - 11) / 24) * (run.grind === 'coarse' ? 1 : 0.9) + channel * 0.1 * clamp01(g / 10);
  }

  const at = (sec: number): ShotAt => {
    const x = Math.max(0, Math.min(n - 1.001, sec / DT));
    const i = Math.floor(x);
    const out = {} as ShotAt;
    FIELDS.forEach((k, j) => {
      out[k] = lerp(table[i * FIELDS.length + j], table[(i + 1) * FIELDS.length + j], x - i);
    });
    return out;
  };
  return { at, first, total: at(Math.min(SPAN, run.stopSec + 3)) };
}

/** Keyed on what the shot depends on, so moving the clock or pressing the tamper costs nothing. */
const cache = new Map<string, Shot>();
export function shotOf(run: Run): Shot {
  const key = `${run.grind}|${run.stirred}|${run.stopSec}|${run.paddle.join(';')}`;
  let s = cache.get(key);
  if (!s) {
    if (cache.size > 24) cache.delete(cache.keys().next().value!);
    cache.set(key, (s = simulate(run)));
  }
  return s;
}

/* ---- How it went --------------------------------------------------------------- */

export interface Verdict {
  id: 'good' | 'skipped' | 'channeled' | 'gusher' | 'choked' | 'short' | 'long';
  title: string;
  /** What happened and the one thing to change. */
  line: string;
  /** Text of the quote in data/quotes.ts that suits it. */
  quote: string;
  kg: number;
  sec: number;
  grams: number;
  coffeeMl: number;
  cremaMl: number;
}

export function judge(run: Run): Verdict {
  const { total } = shotOf(run);
  const sec = run.stopSec;
  const grams = Math.round(total.g * 10) / 10;
  const facts = { kg: Math.round(run.tampKg), sec: Math.round(sec), grams, coffeeMl: total.coffeeMl, cremaMl: total.cremaMl };
  const say = (id: Verdict['id'], title: string, line: string, quote: string): Verdict => ({ id, title, line, quote, ...facts });

  if (!run.stirred)
    return say('skipped', 'It found the gap', 'Without the needles, the water went down one hole and left the rest. Sour and bitter in the same sip.', 'Luck is what happens when preparation meets opportunity.');
  if (run.grind === 'coarse')
    return say('gusher', 'It gushed', 'Coarse grounds let the water run straight through. Thin and sour. Grind finer.', 'If it is not right, do not do it. If it is not true, do not say it.');
  if (run.grind === 'fine')
    return say('choked', 'It choked', 'Too fine, so the water could barely get through. Bitter. Grind a little coarser.', 'We suffer more often in imagination than in reality.');
  if (total.channel > 0.2)
    return say('channeled', 'Too much, too soon', 'Nine bar on dry coffee cracked it open. Hold 3 bar until the puck is wet.', 'First say to yourself what you would be; and then do what you have to do.');
  if (grams < 33)
    return say('short', 'A little short', `Stopped early, at 1:${(grams / DOSE).toFixed(1)}. Strong and sharp. Let it run to 36.`, "No person has the power to have everything they want, but it is in their power not to want what they don't have.");
  if (grams > 39)
    return say('long', 'A little long', `It ran on to 1:${(grams / DOSE).toFixed(1)}. Thinner, and a bit bitter. Stop at 36.`, "It's not what happens to you, but how you react to it that matters.");
  return say('good', 'That is a good espresso', `${DOSE} grams in, ${grams} out, ${Math.round(sec)} seconds. I would drink that.`, 'Waste no more time arguing about what a good man should be. Be one.');
}
