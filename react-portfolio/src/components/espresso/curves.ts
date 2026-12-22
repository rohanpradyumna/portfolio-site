import { Vector3 } from 'three';
import type { Pose } from './types';

/* ---- Curves ---------------------------------------------------------------- */

export type Curve = (t: number) => number;

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * k * (k * (k * 6 - 15) + 10);
};

/**
 * Monotone cubic through [t, value] keys (Fritsch-Carlson). Unlike a plain
 * spline it never overshoots, so a prop that is set down stays set down.
 */
export function keys(k: [number, number][]): Curve {
  const n = k.length;
  const m = new Array<number>(n).fill(0);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]));
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const f = 3 / Math.sqrt(s);
      m[i] = f * a * d[i];
      m[i + 1] = f * b * d[i];
    }
  }
  return (t) => {
    if (t <= k[0][0]) return k[0][1];
    if (t >= k[n - 1][0]) return k[n - 1][1];
    let i = 0;
    while (t >= k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0];
    const x = (t - k[i][0]) / h;
    const x2 = x * x;
    const x3 = x2 * x;
    return (
      (2 * x3 - 3 * x2 + 1) * k[i][1] +
      (x3 - 2 * x2 + x) * h * m[i] +
      (-2 * x3 + 3 * x2) * k[i + 1][1] +
      (x3 - x2) * h * m[i + 1]
    );
  };
}

export const DEG = Math.PI / 180;
export type PoseKey = [t: number, x: number, y: number, z: number, yaw?: number, pitch?: number, roll?: number];

export function track(rows: PoseKey[]) {
  const c = [1, 2, 3, 4, 5, 6].map((j) => keys(rows.map((r) => [r[0], r[j] ?? 0])));
  return (t: number, out: Pose) => {
    out.pos.set(c[0](t), c[1](t), c[2](t));
    out.yaw = c[3](t) * DEG;
    out.pitch = c[4](t) * DEG;
    out.roll = c[5](t) * DEG;
  };
}

/** Same convention as Object3D with rotation.order = 'YXZ'. */
export function rotateYXZ(v: Vector3, yaw: number, pitch: number, roll: number): Vector3 {
  const cz = Math.cos(roll), sz = Math.sin(roll);
  let x = v.x * cz - v.y * sz;
  const y1 = v.x * sz + v.y * cz;
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const y = y1 * cx - v.z * sx;
  const z1 = y1 * sx + v.z * cx;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const z = -x * sy + z1 * cy;
  x = x * cy + z1 * sy;
  return v.set(x, y, z);
}

export function applyPose(o: { position: Vector3; rotation: { set(x: number, y: number, z: number, order?: 'YXZ'): unknown } }, p: Pose) {
  o.position.copy(p.pos);
  o.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
}
