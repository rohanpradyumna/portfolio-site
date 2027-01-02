import { clamp01, lerp, smooth } from './curves';
import { BOOK, shotOf, withRun, type Grind, type Run } from './run';
import { SHOT, SHOT_RATE } from './timeline';

/*
 * Who is moving the film: the clock, or the visitor. The film plays until a
 * moment that is worth doing by hand, waits there, and goes on by itself if
 * nobody takes it. Everything they do lands in the run; the film draws the rest.
 */

export type Moment = 'tamp' | 'soak' | 'push' | 'stop';

const TAMP = { from: 41.4, to: 43.4 };
/** Where the camera has settled on the gauge. */
const GAUGE = 63.4;
const GAUGE_IN = 62.4;
const BOTTOM = 79.6;
export const IDLE = 6;
/** Shot second at which a soak nobody is ending gets ended for them. */
const LAST_CALL = 14;
export const MAX_KG = 30;
/** Nobody is there, or it choked: the machine stops itself. */
const LIMIT = { g: 56, sec: 50 };

/** With nobody at the paddle, the shot is still stopped by weight. */
export function byTheBook(grind: Grind, stirred: boolean): Pick<Run, 'paddle' | 'stopSec' | 'live'> {
  const open = shotOf(withRun(BOOK, { grind, stirred, stopSec: Infinity }));
  let sec = 28;
  if (grind !== 'right' || !stirred) for (sec = 8; sec < 45 && open.at(sec).g < 35; ) sec += 0.1;
  return { paddle: BOOK.paddle, stopSec: sec, live: null };
}

export function createPerformer() {
  let run: Run = BOOK;
  let moment: Moment | null = null;
  let handsOn = true;
  let idle = 0;
  let touching = false;
  let tamped = false;
  let pulled = false;
  let took = false;
  /** The tamper never comes back up by itself. */
  let depth = 0;
  let glide: { from: number; age: number } | null = null;

  const set = (change: Partial<Run>) => {
    run = withRun(run, change);
  };
  const book = () => set(byTheBook(run.grind, run.stirred));

  const endTamp = (kg: number) => {
    set({ press: null, tampKg: kg });
    moment = null;
    tamped = true;
    depth = 0;
  };

  const stop = () => {
    if (run.live === null || run.stopSec !== Infinity || moment !== 'stop') return;
    set({ stopSec: run.live });
    glide = { from: -1, age: 0 };
    moment = null;
    pulled = true;
  };

  return {
    get run() {
      return run;
    },
    get moment() {
      return moment;
    },
    get handsOn() {
      return handsOn;
    },
    /** The film clock is not in charge right now. */
    get performing() {
      return moment !== null || run.live !== null;
    },
    /** They did something themselves, so the ending is about their shot. */
    get took() {
      return took || run.grind !== 'right' || !run.stirred;
    },
    /** 0 to 1: how close the film is to carrying on alone. */
    get waiting() {
      if (touching || moment === 'stop') return 0;
      return moment === 'push' ? clamp01(((run.live ?? 0) - 8) / (LAST_CALL - 8)) : clamp01((idle - 1) / (IDLE - 1));
    },

    /** Next film second. */
    advance(t: number, dt: number): number {
      if (glide) {
        if (glide.from < 0) glide.from = t;
        glide.age += dt;
        const e = glide.age;
        const to = SHOT.stop + e;
        if (e >= 0.45) {
          glide = null;
          set({ live: null });
          return to;
        }
        set({ live: run.stopSec + e });
        return lerp(glide.from, to, smooth(e / 0.45));
      }

      if (handsOn && !tamped && !moment && t < TAMP.from && t + dt >= TAMP.from) {
        moment = 'tamp';
        idle = 0;
        depth = 0;
        return TAMP.from;
      }
      if (handsOn && !pulled && !moment && t < GAUGE && t + dt >= GAUGE_IN) {
        moment = 'soak';
        idle = 0;
        set({ paddle: [], stopSec: Infinity, live: 0 });
      }
      if (!moment) return t + dt;
      if (!touching) idle += dt;

      if (moment === 'tamp') {
        if (idle > IDLE) endTamp(15);
        else return Math.max(t, TAMP.from + (TAMP.to - TAMP.from) * depth);
        return t + dt;
      }

      if (moment === 'soak') {
        if (idle > IDLE) {
          moment = null;
          pulled = true;
          book();
          return Math.max(t, GAUGE);
        }
        return Math.min(GAUGE, t + dt);
      }

      const live = run.live ?? 0;
      if (moment === 'push') {
        set({ live: live + dt });
        // Left alone for good: finish the push for them.
        if (!touching && live > LAST_CALL) this.paddle(9);
        return Math.min(SHOT.push - 0.1, t + dt);
      }

      const now = shotOf(run).at(live);
      // The last stretch runs in real time, so there is a fair chance to hit 36.
      set({ live: live + dt * (now.g > 24 ? 1 : SHOT_RATE) });
      if (now.g > LIMIT.g || live > LIMIT.sec) stop();
      // Pushed early: the film cuts to the pour, as it would have at 70.
      if (t < SHOT.push) return SHOT.push;
      if (t < BOTTOM && now.g > 17) return BOTTOM;
      return Math.min(SHOT.stop - 0.1, t + dt);
    },

    /** Finger travel on the tamper: 1 is a proper tamp, 2 is as hard as anyone could. */
    press(p: number) {
      if (moment !== 'tamp') return;
      touching = true;
      took = true;
      idle = 0;
      const kg = p <= 1 ? 15 * Math.max(0, p) : Math.min(MAX_KG, 15 + (p - 1) * 15);
      depth = Math.max(depth, clamp01(p));
      set({ press: kg, tampKg: Math.max(15, kg) });
    },

    /** What the paddle is asking for, in bar. */
    paddle(bar: number) {
      if (run.live === null || moment === 'tamp' || moment === null) return;
      took = true;
      idle = 0;
      const want = bar < 0.4 ? 0 : Math.abs(bar - 3) < 0.6 ? 3 : bar > 8.3 ? 9 : bar;
      if (moment === 'stop' && want === 0) return stop();
      const list = run.paddle;
      const last = list[list.length - 1];
      if ((last?.[1] ?? 0) === want) return;
      const live = run.live;
      set({ paddle: last && live - last[0] < 1e-3 ? [...list.slice(0, -1), [live, want]] : [...list, [live, want]] });
      if (want > 5) moment = 'stop';
      else if (want > 0.4 && moment === 'soak') moment = 'push';
    },
    /** Where the lever is. */
    get lever() {
      return run.paddle[run.paddle.length - 1]?.[1] ?? 0;
    },

    hold() {
      touching = true;
      idle = 0;
    },
    /** The finger lifts. True if the tamp still needs more. */
    release(): boolean {
      touching = false;
      idle = 0;
      // The lever rests at 0, 3 or 9, never in between.
      if (moment === 'push' || moment === 'stop') {
        const at = this.lever;
        if (at > 0 && at !== 3 && at !== 9) this.paddle(at > 4.5 ? 9 : 3);
      }
      if (moment !== 'tamp' || run.press === null) return false;
      if (run.press >= 14.5) {
        endTamp(Math.max(15, run.press));
        return false;
      }
      set({ press: 0 });
      return true;
    },
    stop,

    /** The visitor went somewhere else in the film: anything after that has not happened yet. */
    seek(t: number) {
      moment = null;
      glide = null;
      touching = false;
      idle = 0;
      depth = 0;
      if (run.press !== null) set({ press: null });
      if (t < 34 && !run.stirred) set({ stirred: true });
      if (t <= TAMP.from) {
        tamped = false;
        set({ tampKg: 15 });
      }
      // A shot they have already stopped is theirs, even while the last drips fall.
      const stopped = run.live !== null && run.stopSec !== Infinity;
      if (t < GAUGE || (run.live !== null && !stopped)) {
        pulled = t >= GAUGE;
        book();
      } else if (stopped) set({ live: null });
    },
    grind(g: Grind) {
      set({ grind: g });
      book();
    },
    skipStir() {
      set({ stirred: false });
      book();
    },
    watch() {
      const was = moment;
      handsOn = false;
      if (was === 'tamp') endTamp(15);
      else if (run.live !== null) {
        moment = null;
        pulled = true;
        book();
      }
    },
    restart(on: boolean) {
      run = BOOK;
      moment = null;
      glide = null;
      tamped = pulled = took = touching = false;
      idle = depth = 0;
      handsOn = on;
    },
    /** For tests and the reduced-motion stills. */
    force(change: Partial<Run>) {
      run = withRun(BOOK, change);
      tamped = pulled = true;
    },
  };
}

export type Performer = ReturnType<typeof createPerformer>;

