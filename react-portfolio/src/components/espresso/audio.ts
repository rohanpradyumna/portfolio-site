import type { FrameState } from './types';
import { clamp01, lerp, smooth } from './timeline';
import { CUES, LOOPS, render, roomImpulse, type Cue, type LoopId } from './parts/audio-cues';
import { db } from './parts/audio-dsp';

/*
 * The film's sound, following the film's clock. The picture says what time it
 * is and this file makes the speakers agree: struck sounds are scheduled a
 * breath ahead so they land on their frame, machines and water are loops that
 * the frame steers. Nothing is ever queued while the context is asleep.
 */

export interface EspressoAudio {
  sync(f: Readonly<FrameState>, playing: boolean): void;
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

const LOOP_IDS: LoopId[] = ['room', 'motor', 'crackle', 'pump', 'pour'];
const NYQUIST_SAFE = 18000;

interface Voice {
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
  const cueBuffer = (c: Cue) => {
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
  // The cup is a small resonator, and filling it tunes it upward.
  const cupTone = ctx.createBiquadFilter();
  cupTone.type = 'peaking';
  cupTone.Q.value = 2.2;
  cupTone.gain.value = 7;
  loops.pour.tone.disconnect();
  loops.pour.tone.connect(cupTone).connect(loops.pour.gain);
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

  const todo: (() => void)[] = [...LOOP_IDS.map((id) => () => startLoop(id)), ...CUES.map((c) => () => void cueBuffer(c))];
  const drawNext = () => {
    todo.shift()?.();
    return todo.length > 0;
  };

  let prev = NaN;
  let prevGround = 0;
  let chew = 0;

  const steerBeds = (f: Readonly<FrameState>, dt: number) => {
    const t = f.t;
    // Everything makes way before the tamp, and comes back only once it is done.
    const quiet = 1 - smooth((t - 40.1) / 0.6) * (1 - smooth((t - 46) / 3));
    level('room', db(-41) * quiet * smooth(t / 1.5) * (1 - smooth((t - 92) / 3.5)), 260, 1, 0.08);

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
    level('pump', f.bar > 0.01 ? db(lerp(-26, -22, push)) * smooth(f.bar / 0.8) : 0, 480 + 1000 * push, 0.9 + 0.11 * push, 0.05);

    const wetness = clamp01(f.flow / 2.1);
    level('pour', db(-20) * Math.pow(wetness, 0.8), 900 + 2300 * wetness, 0.92 + 0.1 * wetness, 0.06);
    steer(cupTone.frequency, 480 + 420 * clamp01(f.yieldG / 36), 0.2);
  };

  /* Struck and drawn sounds */
  const voices = new Set<Voice>();
  const play = (cue: Cue, at: number, offset: number) => {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const send = ctx.createGain();
    source.buffer = cueBuffer(cue);
    if (offset >= source.buffer.duration - 0.05) return;
    send.gain.value = cue.room;
    if (offset > 0) {
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(1, at + 0.04);
    }
    source.connect(gain).connect(dry);
    gain.connect(send).connect(wet);
    const v = { source, gain };
    voices.add(v);
    source.onended = () => {
      voices.delete(v);
      gain.disconnect();
      send.disconnect();
    };
    source.start(at, offset);
  };

  const hush = () => {
    const now = ctx.currentTime;
    for (const v of voices) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0, now, FADE);
      v.source.stop(now + FADE * 5);
    }
    voices.clear();
  };

  let running = false;
  /** Sounds up to this film second are already on their way. */
  let horizon = 0;
  let filmZero = 0;
  let clockZero = 0;

  const rest = () => {
    if (!running) return;
    running = false;
    hush();
    steer(beds.gain, 0, FADE);
  };

  const begin = (t: number) => {
    running = true;
    horizon = t;
    filmZero = t;
    clockZero = ctx.currentTime;
    steer(beds.gain, 1, 0.03);
    // Pick up anything long that was already under way.
    for (const c of CUES) if (c.join && c.t < t && t < c.t + 6) play(c, ctx.currentTime, t - c.t);
  };

  return {
    sync(f, playing) {
      const t = f.t;
      const step = t - prev;
      prev = t;
      if (!playing || !awake()) {
        rest();
        prevGround = f.ground;
        return;
      }
      if (!(step >= 0 && step < SEEK)) {
        // First frame or a scrub: go quiet, and let the next honest step start things up.
        rest();
        prevGround = f.ground;
        chew = 0;
        return;
      }
      const now = ctx.currentTime;
      if (running && Math.abs(t - filmZero - (now - clockZero)) > DRIFT) {
        hush();
        running = false;
      }
      if (!running) begin(t);
      steerBeds(f, step);

      const late = latency();
      for (const c of CUES) {
        if (c.t > horizon && c.t <= t + AHEAD) play(c, Math.max(now, now + (c.t - t) - late), 0);
      }
      horizon = Math.max(horizon, t + AHEAD);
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
