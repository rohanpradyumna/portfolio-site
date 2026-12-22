import * as THREE from 'three';
import type { FrameState } from './types';
import { DURATION, keys, lerp, smooth, type Curve } from './timeline';

/*
 * The camera director. A shot says what to look at and how big it should be,
 * never where the camera is: distance is solved so a sphere of radius `r` fits
 * the part of the screen the caption leaves free. One shot list then works on
 * a phone, a phone on its side and a cinema display.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type V3 = [number, number, number];
type Range = number | [number, number] | Curve;

interface Shot {
  t: number;
  target: V3 | ((f: Readonly<FrameState>, out: THREE.Vector3) => void);
  /** Portrait screens can look somewhere else, or tighter. */
  tall?: { target?: V3; r?: Range };
  r: Range;
  az: Range;
  el: Range;
  fov: number;
  /** Seconds to travel from the previous shot. Omit for a cut. */
  move?: number;
}

export const SHOTS: Shot[] = [
  { t: 0, target: [-14, 24, 4], r: [1.1, 0.85], az: [-9, -20], el: [2, 7], fov: 24 },
  {
    t: 5.4,
    target: (f, o) => o.set(-14, Math.max(3.8, f.heroBean.pos.y), 4),
    r: keys([[5.4, 2.4], [6.8, 6]]), az: -18, el: 28, fov: 28, move: 0.8,
  },
  { t: 7.6, target: [-14, 4, 4], r: 6.5, az: [-18, -8], el: 26, fov: 28, move: 0.8 },
  { t: 14, target: [-30, 38, 0], r: 10, az: 30, el: 22, fov: 28 },
  { t: 16.6, target: [-30, 29, 0], r: 4.2, az: [12, -12], el: 8, fov: 24, move: 1 },
  { t: 20.6, target: [-30, 18.5, 0], r: 5.5, az: 28, el: 24, fov: 28, move: 0.9 },
  { t: 23.9, target: (f, o) => o.copy(f.portafilter.pos), r: 9, az: 10, el: 22, fov: 28, move: 0.8 },
  { t: 26.3, target: [1.5, 9, 0], r: 7.5, az: -28, el: 34, fov: 28, move: 0.9 },
  { t: 29.4, target: [0, 6.6, 0], r: 4, az: -20, el: 48, fov: 24, move: 1 },
  { t: 34, target: [0, 7.2, 0], r: 5.2, az: [-35, -15], el: 20, fov: 28, move: 0.8 },
  { t: 38.1, target: [4, 25, 4], r: 24, tall: { r: 22 }, az: -40, el: 8, fov: 32, move: 0.9 },
  // Cut in close for the press itself, facing the fingers on the rim.
  { t: 41, target: [0, 9.4, 0], r: [7, 5.9], tall: { r: [6.6, 5.6] }, az: [13, 4], el: 12, fov: 28 },
  { t: 44.6, target: [0, 7, 0], r: 5, az: [4, -8], el: keys([[45, 11], [47, 52]]), fov: 28, move: 1.2 },
  { t: 49, target: [0, 7, 0], r: 4.6, az: -10, el: 36, fov: 28, move: 0.8 },
  { t: 53, target: (f, o) => o.copy(f.portafilter.pos), r: 11, az: -25, el: 14, fov: 28, move: 1 },
  { t: 56.2, target: [43, 25.5, 4], r: 13, tall: { target: [43, 25.5, 6.5], r: 15 }, az: -80, el: 8, fov: 28, move: 1 },
  { t: 60.3, target: [57, 25, -10], tall: { target: [46, 26, -6], r: 24 }, r: 36, az: -22, el: 8, fov: 32, move: 1.2 },
  { t: 62.3, target: [34, 42, -4.4], r: 3.8, az: -8, el: 4, fov: 24, move: 1.1 },
  { t: 65.3, target: [44, 24.6, 0], r: 3.9, az: -62, el: 6, fov: 24 },
  { t: 70, target: [34, 42, -4.4], r: 3.5, tall: { r: 3.8 }, az: 6, el: 2, fov: 24 },
  { t: 72.4, target: [44, 22.6, 0], r: 3.6, az: -48, el: -26, fov: 28 },
  { t: 76, target: [44, 23.8, 0], r: 4.6, az: -62, el: 6, fov: 24, move: 1 },
  { t: 79.6, target: [44, 15.6, 0], r: 7.7, az: [-32, -22], el: [9, 14], fov: 28, move: 1.1 },
  // Square on to the glass: the two layers against the printed marks.
  { t: 86, target: [44, 13, 0], r: [4.8, 4.5], tall: { r: [5.4, 5.1] }, az: [-16, -10], el: 7.5, fov: 24, move: 1.3 },
  // Off the scale, round to the cup, and close on the lip while it pours.
  { t: 90.4, target: (f, o) => o.set(f.beaker.pos.x, f.beaker.pos.y + 3.6, f.beaker.pos.z), r: 6, az: -14, el: 12, fov: 28, move: 1 },
  { t: 92.3, target: [38.6, 7, 26], r: 7.3, az: [-20, -26], el: [16, 24], fov: 28, move: 1 },
  {
    // Ends looking down into the cup: the crema is the last thing you see.
    t: 95.8,
    target: (f, o) => o.set(f.cup.pos.x, f.cup.pos.y + 2.4, f.cup.pos.z),
    r: keys([[95.8, 6.8], [98, 7], [103, 5.9]]),
    az: [-22, -30],
    el: keys([[95.8, 26], [98, 34], [102.5, 48]]),
    fov: 28, move: 1.6,
  },
];

interface View {
  target: THREE.Vector3;
  r: number;
  az: number;
  el: number;
  fov: number;
}

const view = (): View => ({ target: new THREE.Vector3(), r: 1, az: 0, el: 0, fov: 28 });
const DEG = Math.PI / 180;
const at = (r: Range, k: number, t: number) => (typeof r === 'number' ? r : typeof r === 'function' ? r(t) : lerp(r[0], r[1], k));

export function shotIndexAt(t: number) {
  let i = 0;
  while (i < SHOTS.length - 1 && t >= SHOTS[i + 1].t) i++;
  return i;
}

function resolve(i: number, f: Readonly<FrameState>, tall: boolean, out: View) {
  const s = SHOTS[i];
  const end = SHOTS[i + 1]?.t ?? DURATION;
  const k = smooth((f.t - s.t) / (end - s.t)) * 0.5 + Math.min(1, Math.max(0, (f.t - s.t) / (end - s.t))) * 0.5;
  const target = (tall && s.tall?.target) || s.target;
  if (typeof target === 'function') target(f, out.target);
  else out.target.set(...target);
  out.r = at((tall && s.tall?.r) || s.r, k, f.t);
  out.az = at(s.az, k, f.t);
  out.el = at(s.el, k, f.t);
  out.fov = s.fov;
}

export function createDirector() {
  const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 600);
  const a = view();
  const b = view();

  return {
    camera,
    /** What the current shot is centred on, for aiming light and shadow. */
    focus: a,
    /** Visitor's own look-around, in degrees, added on top of the shot. */
    orbit: { az: 0, el: 0 },
    update(f: Readonly<FrameState>, W: number, H: number, free: Rect) {
      const tall = free.w < free.h;
      const i = shotIndexAt(f.t);
      resolve(i, f, tall, a);
      const move = SHOTS[i].move;
      if (move && i > 0 && !f.reduced) {
        const k = smooth((f.t - SHOTS[i].t) / move);
        if (k < 1) {
          resolve(i - 1, f, tall, b);
          a.target.lerpVectors(b.target, a.target, k);
          // Radii blend in log space so a push-in feels steady.
          a.r = Math.exp(lerp(Math.log(b.r), Math.log(a.r), k));
          a.az = lerp(b.az, a.az, k);
          a.el = lerp(b.el, a.el, k);
          a.fov = lerp(b.fov, a.fov, k);
        }
      }

      const tan = Math.tan((a.fov * DEG) / 2);
      const half = Math.atan(tan * Math.min(free.w, free.h) / H);
      const d = a.r / Math.sin(half);
      const az = (a.az + this.orbit.az) * DEG;
      const el = Math.min(80, a.el + this.orbit.el) * DEG;
      camera.position.set(
        a.target.x + Math.sin(az) * Math.cos(el) * d,
        a.target.y + Math.sin(el) * d,
        a.target.z + Math.cos(az) * Math.cos(el) * d,
      );
      camera.position.y = Math.max(2, camera.position.y);
      camera.lookAt(a.target);

      // The tamp lands with a single small dip.
      const hit = f.t - 43.4;
      if (hit > 0 && hit < 0.25 && !f.reduced) camera.position.y -= 0.06 * Math.sin((hit / 0.25) * Math.PI) * (1 - hit / 0.25);

      camera.fov = a.fov;
      camera.aspect = W / H;
      camera.near = Math.max(0.2, d * 0.05);
      camera.setViewOffset(W, H, W / 2 - (free.x + free.w / 2), H / 2 - (free.y + free.h / 2), W, H);
    },
  };
}
