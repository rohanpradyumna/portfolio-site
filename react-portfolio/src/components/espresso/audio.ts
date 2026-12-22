import type { FrameState } from './types';
import { DURATION, clamp01, lerp, smooth } from './timeline';
import { CUES, DROPS, LEVER, LOOPS, PRESS, STRAIN, render, roomImpulse, type Clip, type Cue, type LoopId } from './parts/audio-cues';
import { db } from './parts/audio-dsp';
import { seeded } from './noise';

/*
 * The film's sound, following the film's clock. The picture says what time it
 * is and this file makes the speakers agree: struck sounds are scheduled a
 * breath ahead so they land on their frame, machines and water are loops that
 * the frame steers. Nothing is ever queued while the context is asleep.
 *
 * While a visitor's hands are on the machine the film's clock belongs to them:
 * it stands, creeps or leaps. Nothing can be scheduled ahead then, so sounds
 * fire as they are passed and the rest follows what the frame says.
 */

export interface EspressoAudio {
  /** Call once per frame. `hands` while the visitor is performing and f.t is not running at its own pace. */
  sync(f: Readonly<FrameState>, playing: boolean, hands?: boolean): void;
  setMuted(m: boolean): void;
  dispose(): void;
}

/** One number for the whole feature. */
const MASTER = 0.9;
/** A bigger step than this is a scrub, not playback. */
const SEEK = 0.25;
/** How far ahead of the picture sounds are scheduled, in seconds. */
const AHEAD = 0.12;
/** Film and audio clocks may disagree this much before long sounds are re-joined. */
const DRIFT = 0.2;
const FADE = 0.012;

/** Under a hand, a step longer than this skips what it flew over. */
const LEAP = 1;
/** Except the bottom of the tamp, which can be reached in one push. */
const LONG_LEAP = 2.5;
/** Kilos between one collapse of the grounds and the next, and how far a finger may wobble unheard. */
const GRAIN_KG = 0.24;
const STRAIN_KG = 0.7;
const WOBBLE_KG = 0.3;
const FULL_KG = 15;
/** Brimful, in ml. Filling the glass tunes it. */
const BEAKER_ML = 85;
/** Grams between drops when a shot can only drip. */
const DROP_G = 0.3;
/** The gauge never quite reads zero. That is not a pump running. */
const IDLE_BAR = 0.12;

const LOOP_IDS: LoopId[] = ['room', 'motor', 'crackle', 'pump', 'pour', 'spit'];
const NYQUIST_SAFE = 18000;

interface Voice {
  clip: Clip;
  /** Context time at which it starts. */
  at: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface Core extends EspressoAudio {
  /** Draw one more buffer. False when there is nothing left to draw. */
  drawNext(): boolean;
}

function toBuffer(ctx: BaseAudioContext, take: Float32Array[]): AudioBuffer {
  const b = ctx.createBuffer(take.length, take[0].length, ctx.sampleRate);
  take.forEach((ch, i) => b.getChannelData(i).set(ch));
  return b;
}

/** Leaves everything under -3 dB untouched and rounds off whatever is louder. A net, not an effect. */
function safetyCurve(): Float32Array<ArrayBuffer> {
  const n = 2049;
  const c = new Float32Array(n);
  const knee = 0.7;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    c[i] = Math.sign(x) * (a < knee ? a : knee + 0.22 * Math.tanh((a - knee) / 0.22));
  }
  return c;
}

/**
 * The part that does not care whether it is live. `awake` answers whether the
 * clock is really running; `latency` is how late the speakers are.
 */
function createCore(ctx: BaseAudioContext, awake: () => boolean, latency: () => number): Core {
  const sr = ctx.sampleRate;
  const master = ctx.createGain();
  const net = ctx.createWaveShaper();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const hall = ctx.createConvolver();
  const beds = ctx.createGain();
  master.gain.value = MASTER;
  net.curve = safetyCurve();
  hall.normalize = false;
  hall.buffer = toBuffer(ctx, roomImpulse(sr));
  beds.gain.value = 0;
  wet.gain.value = 0.5;
  dry.connect(master);
  wet.connect(hall).connect(master);
  beds.connect(master);
  master.connect(net).connect(ctx.destination);

  /* Buffers are drawn once, on first need or in idle time, whichever comes first. */
  const cueBuffers = new Map<string, AudioBuffer>();
  const cueBuffer = (c: Clip) => {
    let b = cueBuffers.get(c.id);
    if (!b) cueBuffers.set(c.id, (b = toBuffer(ctx, render(c.make, sr, c.peak))));
    return b;
  };

  /* Steering. A parameter is only touched when it has somewhere new to go. */
  const last = new Map<AudioParam, number>();
  const steer = (p: AudioParam, v: number, tau = 0.03) => {
    const was = last.get(p);
    if (was !== undefined && Math.abs(v - was) <= Math.abs(was) * 0.002 + 1e-6) return;
    last.set(p, v);
    p.cancelScheduledValues(ctx.currentTime);
    p.setTargetAtTime(v, ctx.currentTime, tau);
  };

  /* Loops */
  const node = () => {
    const gain = ctx.createGain();
    const tone = ctx.createBiquadFilter();
    gain.gain.value = 0;
    tone.type = 'lowpass';
    tone.Q.value = 0.5;
    tone.connect(gain).connect(beds);
    return { gain, tone, source: null as AudioBufferSourceNode | null };
  };
  const loops = Object.fromEntries(LOOP_IDS.map((id) => [id, node()])) as Record<LoopId, ReturnType<typeof node>>;
  // The glass is a small resonator, and filling it tunes it upward.
  const glassTone = ctx.createBiquadFilter();
  glassTone.type = 'peaking';
  glassTone.Q.value = 2.2;
  glassTone.gain.value = 7;
  loops.pour.tone.disconnect();
  loops.pour.tone.connect(glassTone).connect(loops.pour.gain);
  // A little of the machine room for the beds too, or they sound glued to the glass.
  const bedSend = ctx.createGain();
  bedSend.gain.value = 0.16;
  beds.connect(bedSend).connect(wet);

  const startLoop = (id: LoopId) => {
    const l = loops[id];
    if (l.source) return;
    l.source = ctx.createBufferSource();
    l.source.buffer = toBuffer(ctx, render(LOOPS[id], sr));
    l.source.loop = true;
    l.source.connect(l.tone);
    l.source.start();
  };

  const level = (id: LoopId, gain: number, cutoff: number, rate: number, tau = 0.03) => {
    const l = loops[id];
    if (gain > 1e-5) startLoop(id);
    if (!l.source) return;
    steer(l.gain.gain, gain, tau);
    if (gain <= 1e-5) return;
    steer(l.tone.frequency, Math.min(NYQUIST_SAFE, cutoff), tau);
    steer(l.source.playbackRate, rate, tau);
  };

  const todo: (() => void)[] = [...LOOP_IDS.map((id) => () => startLoop(id)), ...[...CUES, ...Object.values(LEVER), ...PRESS, ...STRAIN, ...DROPS].map((c) => () => void cueBuffer(c))];
  const drawNext = () => {
    todo.shift()?.();
    return todo.length > 0;
  };

  let prev = NaN;
  let prevGround = 0;
  let prevDecant = 0;
  let chew = 0;
  /** How long a hand has left the clock standing. */
  let still = 0;

  const steerBeds = (f: Readonly<FrameState>, dt: number) => {
    const t = f.t;
    // Everything makes way before the tamp, and comes back only once it is done.
    const hush = 1 - smooth((t - 40.1) / 0.6) * (1 - smooth((t - 46) / 3));
    // A visitor who hesitates there should hear a kitchen, not a dead speaker.
    const quiet = Math.max(hush, 0.6 * smooth((still - 1) / 2.5));
    level('room', db(-41) * quiet * smooth(t / 1.5) * (1 - smooth((t - DURATION + 4) / 3.5)), 260, 1, 0.08);

    // Grinder. Beans load the motor, so it drops a little while it is eating.
    if (dt > 0) chew = lerp(chew, clamp01((f.ground - prevGround) / dt / 0.2), 0.25);
    prevGround = f.ground;
    const spin = f.burrSpeed;
    const inside = f.grindCut;
    const wander = 1 + 0.005 * Math.sin(t * 2.3) + 0.004 * Math.sin(t * 5.1 + 1);
    level('motor', db(-14.5) * Math.pow(spin, 1.3) * (0.82 + 0.18 * chew), lerp(900, 2100, spin) + 900 * inside, (0.32 + 0.68 * spin) * (1 - 0.045 * chew) * wander);
    level('crackle', db(-13) * chew * spin * (0.75 + 0.25 * inside), 2600 + 1400 * inside, 0.8 + 0.2 * spin);

    // Pump. Pitch barely moves, as it is tied to the mains. What load adds is edge.
    const push = clamp01(f.bar / 9);
    // Pushing against a puck that will not let go, it bogs down and strains.
    const choked = f.grind === 'fine' ? smooth((1.2 - f.flow) / 0.5) : 0;
    const labour = choked * smooth((f.bar - 4) / 4);
    const heave = 1 + 0.13 * labour * Math.sin(ctx.currentTime * 5.3);
    level('pump', f.bar > IDLE_BAR ? db(lerp(-26, -22, push) + 3 * labour) * smooth((f.bar - IDLE_BAR) / 0.7) * heave : 0, 480 + 1000 * push + 500 * labour, (0.9 + 0.11 * push) * (1 - 0.09 * labour), 0.05);

    // The stream. Past a good flow it stops singing and starts gushing: louder, lower, broader.
    const wetness = clamp01(f.flow / 2.1);
    const gush = clamp01((f.flow - 2.1) / 3.2);
    const ml = f.coffeeMl + f.cremaMl;
    // Glass to cup: the same water, a much bigger stream, into a vessel that fills as the other empties.
    const spill = dt > 0 ? clamp01((((f.decant - prevDecant) / dt) * ml) / 30) : 0;
    prevDecant = f.decant;
    if (f.decant > 0) {
      level('pour', db(-17) * Math.pow(spill, 0.7), 1100 + 1900 * spill, 0.86 + 0.08 * spill, 0.06);
      steer(glassTone.frequency, 470 + 430 * f.decant * clamp01(ml / 40), 0.12);
    } else {
      level('pour', db(-20 + 7.5 * gush) * Math.pow(wetness, 0.8) * (1 - 0.72 * choked), 900 + 2300 * wetness - 900 * gush, (0.92 + 0.1 * wetness) * (1 - 0.24 * gush), 0.06);
      // A shorter column of air over the coffee is a higher note.
      steer(glassTone.frequency, (560 / (1 - 0.6 * clamp01(ml / BEAKER_ML))) * (1 - 0.22 * gush), 0.2);
    }
    level('spit', f.jet > 0.02 ? db(-20) * Math.pow(f.jet, 0.8) : 0, 5200 + 3000 * f.jet, 0.94 + 0.12 * f.jet, 0.05);
  };

  /* Struck and drawn sounds */
  const voices = new Set<Voice>();
  const play = (cue: Clip, at: number, offset = 0, loud = 1, rate = 1) => {
    if (loud < 0.01) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const send = ctx.createGain();
    source.buffer = cueBuffer(cue);
    if (offset >= source.buffer.duration - 0.05) return;
    source.playbackRate.value = rate;
    send.gain.value = cue.room;
    gain.gain.value = loud;
    if (offset > 0) {
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(loud, at + 0.04);
    }
    source.connect(gain).connect(dry);
    gain.connect(send).connect(wet);
    const v: Voice = { clip: cue, at, source, gain };
    voices.add(v);
    source.onended = () => {
      voices.delete(v);
      gain.disconnect();
      send.disconnect();
    };
    source.start(at, offset);
  };

  const fade = (v: Voice, tau = FADE) => {
    const now = ctx.currentTime;
    // One that has not begun yet can simply never begin.
    if (v.at <= now) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0, now, tau);
      v.source.stop(now + tau * 7);
    } else v.source.stop();
    voices.delete(v);
  };
  const hush = () => voices.forEach((v) => fade(v));

  /* What hands do. All of it is driven by change, so holding still is silent. */
  const rnd = seeded('hands');

  /** Paddle position last heard. */
  let heard = 0;
  let clacked = -1;
  const moveLever = (f: Readonly<FrameState>) => {
    const p = f.paddle;
    const by = p - heard;
    const now = ctx.currentTime;
    const shut = p < 0.01;
    // It clacks into its three rests. Dragged in between, it only ticks.
    const rests = shut || Math.abs(p - 0.5) < 0.01 || p > 0.99;
    if (Math.abs(by) < (rests ? 0.03 : 0.15) || (!shut && now - clacked < (rests ? 0.06 : 0.12))) return;
    const loud = rests ? lerp(0.75, 1, clamp01(Math.abs(by) / 0.4)) : 0.4;
    play(shut ? LEVER.off : by > 0 && p > 0.75 ? LEVER.full : LEVER.half, now, 0, loud);
    // The group lets go of whatever it was holding.
    if (shut) play(LEVER.vent, now + 0.1, 0, clamp01(f.bar / 8));
    heard = p;
    clacked = now;
  };

  /** The force the grounds have already answered to. It follows a loosening finger down, a little late. */
  let grip = 0;
  let packed = 0;
  let creaked = 0;
  const press = (kg: number, dt: number) => {
    grip = Math.min(grip, kg + WOBBLE_KG);
    const strained = kg > FULL_KG && grip >= FULL_KG - GRAIN_KG;
    const each = strained ? STRAIN_KG : GRAIN_KG;
    const n = Math.floor((kg - grip) / each);
    if (n < 1) return;
    const now = ctx.currentTime;
    // A flick would ask for sixty at once. A handful, spread over a moment, is the same crunch.
    const count = Math.min(n, strained ? 1 : 5);
    const over = Math.max(dt, n > count ? 0.045 : 0.012);
    const speed = (n * each) / Math.max(0.01, now - creaked);
    // Faster is louder, but grains piling up must not outshout the thunk they lead to.
    const haste = (0.62 + 0.38 * clamp01(speed / 14)) * Math.pow(1 + speed * 0.08, -0.35);
    for (let i = 0; i < count; i++) {
      const at = now + (over * (i + rnd())) / count;
      const pitch = 0.94 + 0.12 * rnd();
      if (strained) {
        const past = clamp01((kg - FULL_KG) / 15);
        play(STRAIN[Math.min(STRAIN.length - 1, Math.floor(past * (STRAIN.length - 1) + rnd() * 1.5))], at, 0, 0.5 + 0.5 * past, pitch);
        continue;
      }
      const load = clamp01((grip + (n * each * (i + 1)) / count) / FULL_KG);
      // Coffee only collapses once. Pressing again over old ground barely stirs it.
      const fresh = load * FULL_KG > packed - 0.5 ? 1 : 0.3;
      const loud = (0.42 + 0.58 * load) * haste * (0.6 + 0.4 * rnd()) * fresh;
      play(PRESS[Math.min(PRESS.length - 1, Math.floor(load * (PRESS.length - 1) + rnd() * 1.5))], at, 0, loud, pitch);
    }
    grip += n * each;
    packed = Math.max(packed, Math.min(grip, FULL_KG));
    creaked = now;
  };

  /** Coffee in the glass at the last drop. */
  let dropped = 0;
  const drip = (f: Readonly<FrameState>) => {
    if (f.grind !== 'fine' || f.yieldG < dropped || f.yieldG - dropped > 3) dropped = f.yieldG;
    if (f.yieldG - dropped < DROP_G) return;
    dropped = f.yieldG + (rnd() - 0.5) * 0.12;
    play(DROPS[Math.floor(rnd() * DROPS.length)], ctx.currentTime, 0, 0.55 + 0.45 * rnd(), 0.92 + 0.2 * rnd());
  };

  let running = false;
  let handled = false;
  let prevPour = NaN;
  let prevNow = 0;
  /** Sounds up to these seconds are already played or on their way. */
  let filmDone = 0;
  let pourDone = 0;
  let filmZero = 0;
  let clockZero = 0;

  const rest = () => {
    handled = false;
    if (!running) return;
    running = false;
    hush();
    steer(beds.gain, 0, FADE);
  };

  const anchor = (t: number) => {
    filmZero = t;
    clockZero = ctx.currentTime;
  };

  /** Pick up anything long that is already under way. */
  const join = (f: Readonly<FrameState>, clock?: 'pour') => {
    const t = clock ? f.pourT : f.t;
    for (const c of CUES) {
      if (!c.join || c.clock !== clock || c.t >= t || t >= c.t + 6) continue;
      if (![...voices].some((v) => v.clip === c)) play(c, ctx.currentTime, t - c.t, c.level?.(f));
    }
  };

  const begin = (f: Readonly<FrameState>, step: number, hands: boolean) => {
    running = true;
    filmDone = hands ? f.t - Math.max(0, step) : f.t;
    pourDone = f.pourT;
    anchor(f.t);
    steer(beds.gain, 1, 0.03);
    if (hands) return;
    join(f);
    join(f, 'pour');
  };

  /** The film was a breath ahead of itself. Take back what it promised but the hand has not reached. */
  const takeOver = (f: Readonly<FrameState>) => {
    filmDone = Math.min(filmDone, f.t);
    pourDone = Math.min(pourDone, f.pourT);
    for (const v of voices) {
      const c = v.clip as Cue;
      if (c.byHand === 'never') fade(v, ctx.currentTime - v.at < 0.1 ? 0.004 : 0.03);
      else if (c.t > (c.clock ? f.pourT : f.t)) {
        if (v.at > ctx.currentTime) fade(v);
        else if (c.clock) pourDone = Math.max(pourDone, c.t);
        else filmDone = Math.max(filmDone, c.t);
      }
    }
    grip = f.forceKg;
    if (f.t < 41.5) packed = 0;
  };

  /** On the film's own clock: a breath ahead, so that sounds land on their frame. */
  const cueAhead = (f: Readonly<FrameState>, step: number, pourStep: number) => {
    const now = ctx.currentTime;
    const late = latency();
    // A slow shot's pour runs at its own pace against the film's.
    const pace = step > 0 && pourStep >= 0 && pourStep < SEEK ? Math.min(3, Math.max(0.1, pourStep / step)) : 1;
    for (const c of CUES) {
      const t = c.clock ? f.pourT : f.t;
      const rate = c.clock ? pace : 1;
      if (c.t > (c.clock ? pourDone : filmDone) && c.t <= t + AHEAD * rate) play(c, Math.max(now, now + (c.t - t) / rate - late), 0, c.level?.(f));
    }
    filmDone = Math.max(filmDone, f.t + AHEAD);
    pourDone = Math.max(pourDone, f.pourT + AHEAD * pace);
  };

  /** On the visitor's clock: as they are passed, and not at all if they were leapt over. */
  const cuePassed = (f: Readonly<FrameState>, step: number, pourStep: number) => {
    for (const c of CUES) {
      if (c.byHand === 'never' || c.t <= (c.clock ? pourDone : filmDone) || c.t > (c.clock ? f.pourT : f.t)) continue;
      if ((c.clock ? pourStep : step) <= (c.byHand === 'must' ? LONG_LEAP : LEAP)) play(c, ctx.currentTime, 0, c.level?.(f));
    }
    filmDone = Math.max(filmDone, f.t);
    pourDone = Math.max(pourDone, f.pourT);
  };

  return {
    sync(f, playing, hands = false) {
      const t = f.t;
      const now = ctx.currentTime;
      const first = Number.isNaN(prev);
      const step = first ? 0 : t - prev;
      const pourStep = first ? 0 : f.pourT - prevPour;
      const dt = Math.min(0.1, now - prevNow);
      prev = t;
      prevPour = f.pourT;
      prevNow = now;
      const awakeNow = playing && awake();
      // The frame on which they let go may still leap, so it counts as theirs.
      const theirs = hands || handled;
      const honest = theirs ? step > -SEEK : !first && step >= 0 && step < SEEK;
      if (!awakeNow || !honest || first) {
        // Paused, a scrub, or the first frame: go quiet, and let the next honest step start things up.
        rest();
        prevGround = f.ground;
        prevDecant = f.decant;
        heard = f.paddle;
        dropped = f.yieldG;
        grip = f.forceKg;
        still = 0;
        if (awakeNow) chew = 0;
        return;
      }
      if (!theirs && running && Math.abs(t - filmZero - (now - clockZero)) > DRIFT) {
        hush();
        running = false;
      }
      if (!running) begin(f, step, hands);
      if (hands && !handled) takeOver(f);
      still = hands && step < 1e-4 ? still + dt : 0;
      steerBeds(f, step);
      moveLever(f);
      drip(f);
      if (hands) press(f.forceKg, dt);

      if (theirs) {
        cuePassed(f, step, pourStep);
        anchor(t);
        // They let go halfway through something: the film carries on with it.
        if (!hands) join(f);
      } else cueAhead(f, step, pourStep);
      handled = hands;
    },
    setMuted(m) {
      steer(master.gain, m ? 0 : MASTER, FADE);
    },
    drawNext,
    dispose() {
      hush();
      steer(master.gain, 0, FADE);
      const end = () => {
        for (const id of LOOP_IDS) {
          loops[id].source?.stop();
          loops[id].source?.disconnect();
        }
        master.disconnect();
        net.disconnect();
        cueBuffers.clear();
      };
      if (typeof window === 'undefined') end();
      else window.setTimeout(end, 80);
    },
  };
}

/**
 * Live sound for the film. Create or resume `ctx` inside the visitor's click
 * and hand it over; closing it stays with the caller.
 */
export function createAudio(ctx: AudioContext): EspressoAudio {
  const core = createCore(
    ctx,
    () => ctx.state === 'running',
    () => Math.min(0.1, (ctx.baseLatency || 0) + (ctx.outputLatency || 0)),
  );
  // One buffer per slice while the first bean is still turning, so the picture never waits for a sound.
  let timer = 0;
  const idle = () => {
    if (core.drawNext()) timer = window.setTimeout(idle, 30);
  };
  timer = window.setTimeout(idle, 30);
  return {
    sync: core.sync,
    setMuted: core.setMuted,
    dispose() {
      window.clearTimeout(timer);
      core.dispose();
    },
  };
}
