import * as THREE from 'three';
import type { FrameState, PartContext } from '../types';
import { applyPose, clamp01, smooth } from '../timeline';
import { AXIS_X, coneR, wallR } from './grinder-profile';

/*
 * 135 beans cannot be faked with arcs: piles that overlap or float read as
 * wrong at once. So the two pours are simulated once at load with small rigid
 * bodies, baked to keyframes, and the film only ever looks the poses up. That
 * keeps every frame a pure function of time.
 */

export const COUNT = 135;
export const CUP_FLOOR = 0.5;
export const CUP_R = 2.7;
export const CUP_H = 6;
const A0 = 7, A1 = 12.4;
const B0 = 14.9, B1 = 23;
const FPS = 30;
const SUB = 8;
const H = 1 / (FPS * SUB);

// Four overlapping balls make one bean: 1.1 long, 0.8 wide, 0.55 thick.
const BALL = 0.265;
const BX = [0.27, -0.27, 0, 0];
const BZ = [0, 0, 0.13, -0.13];
const NB = 4;
const INV_I = 14;
/** Seconds a cracked bean takes to work its way down to powder. */
export const LEAD = 0.85;

/**
 * The cup swings clear of the hopper rim on the way in and out. The shared
 * track passes through it, so the detour is added here.
 */
export function cupPose(f: Readonly<FrameState>, o: THREE.Object3D) {
  applyPose(o, f.doseCup);
  const inn = smooth((f.t - 14.25) / 0.33) * smooth((14.9 - f.t) / 0.26);
  const out = smooth((f.t - 16.1) / 0.3) * smooth((17.35 - f.t) / 0.7);
  o.position.x += inn * 3.4 + out * 4.2;
  o.position.y += out * 5;
}

/** Orientation of the hero bean: crease to the lens, turning slowly, tumbling once it drops. */
export function heroQuat(f: Readonly<FrameState>, q: THREE.Quaternion, e: THREE.Euler, tmp: THREE.Quaternion) {
  const b = f.heroBean;
  const fall = Math.sqrt(clamp01((24 - b.pos.y) / 21));
  q.setFromEuler(e.set(0.1 + (b.pitch - 0.35) * 0.25 * (1 - fall) + fall * 1.35, -0.28 + (b.yaw + 0.5) * 0.24, 0.6 - fall * 0.75, 'YXZ'));
  return q.multiply(tmp.setFromEuler(e.set(-Math.PI / 2, 0, 0, 'YXZ')));
}

export interface BeanSim {
  /** Seconds at which each bean cracks, and the pose it had. */
  crushT: Float32Array;
  crushP: Float32Array;
  scale: Float32Array;
  /** False once a bean is gone (or has not appeared yet). */
  pose(i: number, t: number, cupShiftX: number, cupShiftY: number, cupShiftZ: number, p: THREE.Vector3, q: THREE.Quaternion): boolean;
  /** Film time at which a share k of the dose has been ground. */
  groundAt(k: number): number;
  /** Grinding rate at t, 0 to about 1. */
  rate(t: number): number;
}

const cache = new WeakMap<PartContext, Promise<BeanSim>>();
export function getBeanSim(ctx: PartContext): Promise<BeanSim> {
  let s = cache.get(ctx);
  if (!s) cache.set(ctx, (s = simulate(ctx)));
  return s;
}

function table(ctx: PartContext, pick: (f: FrameState) => number, from: number, to: number, dt: number) {
  const out: number[] = [];
  for (let t = from; t <= to; t += dt) out.push(pick(ctx.sample(t)));
  const inverse = (v: number) => {
    let i = 1;
    while (i < out.length - 1 && out[i] < v) i++;
    const d = out[i] - out[i - 1];
    return from + dt * (i - 1 + (d > 0 ? clamp01((v - out[i - 1]) / d) : 0));
  };
  return { out, inverse };
}

const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));

async function simulate(ctx: PartContext): Promise<BeanSim> {
  const rng = ctx.rng('beans');
  const N = COUNT;
  const beans = table(ctx, (f) => f.beansG, 6.8, 11.8, 0.02);
  const DTG = 0.02;
  const gT0 = 16.3;
  const ground = table(ctx, (f) => f.ground, gT0, 23.2, DTG);

  const scale = new Float32Array(N);
  for (let i = 0; i < N; i++) scale[i] = i ? 0.93 + rng() * 0.14 : 1;

  const px = new Float64Array(N), py = new Float64Array(N), pz = new Float64Array(N);
  const vx = new Float64Array(N), vy = new Float64Array(N), vz = new Float64Array(N);
  const qx = new Float64Array(N), qy = new Float64Array(N), qz = new Float64Array(N), qw = new Float64Array(N);
  const wx = new Float64Array(N), wy = new Float64Array(N), wz = new Float64Array(N);
  const ox = new Float64Array(N), oy = new Float64Array(N), oz = new Float64Array(N);
  const rx = new Float64Array(N), ry = new Float64Array(N), rz = new Float64Array(N);
  const bx = new Float64Array(N * NB), by = new Float64Array(N * NB), bz = new Float64Array(N * NB);
  const live = new Uint8Array(N);

  const spin = (i: number, x: number, y: number, z: number) => {
    const a = qx[i], b = qy[i], c = qz[i], d = qw[i];
    let nx = a + 0.5 * (x * d + y * c - z * b);
    let ny = b + 0.5 * (y * d + z * a - x * c);
    let nz = c + 0.5 * (z * d + x * b - y * a);
    let nw = d - 0.5 * (x * a + y * b + z * c);
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
    nx *= l; ny *= l; nz *= l; nw *= l;
    qx[i] = nx; qy[i] = ny; qz[i] = nz; qw[i] = nw;
  };

  /** Push body i along n by a depth at arm (ax, ay, az), sharing it between shift and spin. */
  const push = (i: number, depth: number, nx: number, ny: number, nz: number, ax: number, ay: number, az: number, share: number) => {
    px[i] += nx * depth * share;
    py[i] += ny * depth * share;
    pz[i] += nz * depth * share;
    const k = depth * share * INV_I;
    rx[i] += (ay * nz - az * ny) * k;
    ry[i] += (az * nx - ax * nz) * k;
    rz[i] += (ax * ny - ay * nx) * k;
  };

  /** Against a wall that may itself be moving (sx, sy, sz per step). */
  const wall = (i: number, depth: number, nx: number, ny: number, nz: number, ax: number, ay: number, az: number, mu: number, sx = 0, sy = 0, sz = 0) => {
    const cx = ay * nz - az * ny, cy = az * nx - ax * nz, cz = ax * ny - ay * nx;
    push(i, Math.min(depth, 0.06), nx, ny, nz, ax, ay, az, 1 / (1 + INV_I * (cx * cx + cy * cy + cz * cz)));
    let tx = px[i] - ox[i] - sx, ty = py[i] - oy[i] - sy, tz = pz[i] - oz[i] - sz;
    const n = tx * nx + ty * ny + tz * nz;
    tx -= n * nx; ty -= n * ny; tz -= n * nz;
    const l = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (l > 1e-7) {
      const k = Math.min(1, (mu * depth + 0.0004 * mu) / l) * 0.6;
      px[i] -= tx * k; py[i] -= ty * k; pz[i] -= tz * k;
    }
  };

  const pairs = new Int32Array(N * 40);
  let np = 0;
  const findPairs = () => {
    np = 0;
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      for (let j = i + 1; j < N; j++) {
        if (!live[j]) continue;
        const dx = px[i] - px[j], dy = py[i] - py[j], dz = pz[i] - pz[j];
        if (dx * dx + dy * dy + dz * dz < 1.9 && np < pairs.length - 2) {
          pairs[np++] = i;
          pairs[np++] = j;
        }
      }
    }
  };

  type Walls = (i: number, x: number, y: number, z: number, ax: number, ay: number, az: number, r: number) => void;
  const substep = (gravity: number, damp: number, walls: Walls) => {
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      ox[i] = px[i]; oy[i] = py[i]; oz[i] = pz[i];
      vy[i] -= gravity * H;
      px[i] += vx[i] * H; py[i] += vy[i] * H; pz[i] += vz[i] * H;
      spin(i, wx[i] * H, wy[i] * H, wz[i] * H);
      rx[i] = ry[i] = rz[i] = 0;
      const a = qx[i], b = qy[i], c = qz[i], d = qw[i], s = scale[i];
      const m0 = 1 - 2 * (b * b + c * c), m1 = 2 * (a * b + c * d), m2 = 2 * (a * c - b * d);
      const n0 = 2 * (a * c + b * d), n1 = 2 * (b * c - a * d), n2 = 1 - 2 * (a * a + b * b);
      for (let k = 0; k < NB; k++) {
        const u = BX[k] * s, w = BZ[k] * s;
        bx[i * NB + k] = m0 * u + n0 * w;
        by[i * NB + k] = m1 * u + n1 * w;
        bz[i * NB + k] = m2 * u + n2 * w;
      }
    }
    for (let q = 0; q < np; q += 2) {
      const i = pairs[q], j = pairs[q + 1];
      if (!live[i] || !live[j]) continue;
      const ex = px[i] - px[j], ey = py[i] - py[j], ez = pz[i] - pz[j];
      if (ex * ex + ey * ey + ez * ez > 1.3) continue;
      const rr = BALL * (scale[i] + scale[j]);
      for (let a = i * NB; a < i * NB + NB; a++) {
        for (let b = j * NB; b < j * NB + NB; b++) {
          const dx = px[i] + bx[a] - px[j] - bx[b], dy = py[i] + by[a] - py[j] - by[b], dz = pz[i] + bz[a] - pz[j] - bz[b];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= rr * rr || d2 < 1e-9) continue;
          const l = Math.sqrt(d2);
          const nx = dx / l, ny = dy / l, nz = dz / l;
          const depth = Math.min(0.05, rr - l) * 0.8;
          const ax = bx[a] - nx * BALL, ay = by[a] - ny * BALL, az = bz[a] - nz * BALL;
          const cx = bx[b] + nx * BALL, cy = by[b] + ny * BALL, cz = bz[b] + nz * BALL;
          const k1 = ay * nz - az * ny, k2 = az * nx - ax * nz, k3 = ax * ny - ay * nx;
          const g1 = cy * nz - cz * ny, g2 = cz * nx - cx * nz, g3 = cx * ny - cy * nx;
          const share = 1 / (2 + INV_I * (k1 * k1 + k2 * k2 + k3 * k3 + g1 * g1 + g2 * g2 + g3 * g3));
          push(i, depth, nx, ny, nz, ax, ay, az, share);
          push(j, -depth, nx, ny, nz, cx, cy, cz, share);
          // Friction: bleed off sliding in proportion to how hard they press.
          let tx = px[i] - ox[i] - px[j] + ox[j], ty = py[i] - oy[i] - py[j] + oy[j], tz = pz[i] - oz[i] - pz[j] + oz[j];
          const n = tx * nx + ty * ny + tz * nz;
          tx -= n * nx; ty -= n * ny; tz -= n * nz;
          const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
          if (tl > 1e-7) {
            const k = Math.min(1, (0.35 * depth) / tl) * 0.4;
            px[i] -= tx * k; py[i] -= ty * k; pz[i] -= tz * k;
            px[j] += tx * k; py[j] += ty * k; pz[j] += tz * k;
          }
        }
      }
    }
    const kv = Math.exp(-damp * H), kw = Math.exp(-(damp * 1.5 + 2) * H);
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      for (let k = 0; k < NB; k++) {
        const a = i * NB + k;
        walls(i, px[i] + bx[a], py[i] + by[a], pz[i] + bz[a], bx[a], by[a], bz[a], BALL * scale[i]);
      }
      spin(i, rx[i], ry[i], rz[i]);
      vx[i] = ((px[i] - ox[i]) / H) * kv;
      vy[i] = ((py[i] - oy[i]) / H) * kv;
      vz[i] = ((pz[i] - oz[i]) / H) * kv;
      wx[i] = (wx[i] + rx[i] / H) * kw;
      wy[i] = (wy[i] + ry[i] / H) * kw;
      wz[i] = (wz[i] + rz[i] / H) * kw;
      const w2 = wx[i] * wx[i] + wy[i] * wy[i] + wz[i] * wz[i];
      if (w2 > 900) {
        const k = 30 / Math.sqrt(w2);
        wx[i] *= k; wy[i] *= k; wz[i] *= k;
      }
    }
  };

  const nA = Math.round((A1 - A0) * FPS) + 1;
  const nB = Math.round((B1 - B0) * FPS) + 1;
  const bakeA = new Float32Array(nA * N * 7);
  const bakeB = new Float32Array(nB * N * 7);
  const save = (out: Float32Array, k: number) => {
    for (let i = 0, o = k * N * 7; i < N; i++, o += 7) {
      out[o] = px[i]; out[o + 1] = py[i]; out[o + 2] = pz[i];
      out[o + 3] = qx[i]; out[o + 4] = qy[i]; out[o + 5] = qz[i]; out[o + 6] = qw[i];
    }
  };

  /* Into the cup. Each bean is released so that it lands as the scale counts it. */
  const rest = ctx.sample(A0);
  const cup = rest.doseCup.pos;
  const q0 = new THREE.Quaternion();
  heroQuat(rest, q0, new THREE.Euler(), new THREE.Quaternion());
  const born = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const g = ((i + 0.5) / N) * 18;
    born[i] = i ? beans.inverse(g) - 0.3 : A0;
    if (!i) {
      px[0] = rest.heroBean.pos.x; py[0] = rest.heroBean.pos.y; pz[0] = rest.heroBean.pos.z;
      qx[0] = q0.x; qy[0] = q0.y; qz[0] = q0.z; qw[0] = q0.w;
      vy[0] = -26; wx[0] = 1.5;
      continue;
    }
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 0.9;
    px[i] = cup.x + 0.5 * Math.sin(born[i] * 2.2) + Math.cos(a) * r;
    pz[i] = cup.z + 0.4 * Math.cos(born[i] * 1.7) + Math.sin(a) * r;
    py[i] = 17 + rng() * 1.2;
    vy[i] = -22; vx[i] = (rng() - 0.5) * 3; vz[i] = (rng() - 0.5) * 3;
    qx[i] = rng() - 0.5; qy[i] = rng() - 0.5; qz[i] = rng() - 0.5; qw[i] = rng() - 0.5;
    spin(i, 0, 0, 0);
    wx[i] = (rng() - 0.5) * 16; wy[i] = (rng() - 0.5) * 16; wz[i] = (rng() - 0.5) * 16;
  }
  const floorY = cup.y + CUP_FLOOR;
  const cupWalls: Walls = (i, x, y, z, ax, ay, az, r) => {
    if (y < floorY + r) {
      const v = vy[i];
      wall(i, floorY + r - y, 0, 1, 0, ax, ay - r, az, 0.5);
      // The first bean gets a small bounce of its own.
      if (!i && v < -12) oy[0] -= 4 * H;
    }
    const dx = x - cup.x, dz = z - cup.z, d = Math.hypot(dx, dz);
    if (d > CUP_R - r) wall(i, d - CUP_R + r, -dx / d, 0, -dz / d, ax + (dx / d) * r, ay, az + (dz / d) * r, 0.25);
  };
  for (let k = 0; k < nA; k++) {
    const t0 = A0 + k / FPS;
    save(bakeA, k);
    for (let s = 0; s < SUB; s++) {
      const t = t0 + s * H;
      for (let i = 0; i < N; i++) if (!live[i] && t >= born[i]) live[i] = 1;
      if (s % 4 === 0) findPairs();
      substep(60 + 460 * smooth((t - 7) / 0.6), 0.6 + 30 * smooth((t - 11.75) / 0.5), cupWalls);
    }
    if (k % 45 === 44) await yieldNow();
  }

  /* Out of the cup, down the hopper, into the burrs. */
  const crushT = new Float32Array(N).fill(1e6);
  const crushP = new Float32Array(N * 7);
  const due = Array.from({ length: N }, (_, k) => ground.inverse((k + 0.5) / N) - LEAD);
  const o = new THREE.Object3D();
  const start = ctx.sample(B0);
  cupPose(start, o);
  const lift = o.position.clone().sub(cup);
  for (let i = 0; i < N; i++) {
    px[i] += lift.x; py[i] += lift.y; pz[i] += lift.z;
    vx[i] = vy[i] = vz[i] = wx[i] = wy[i] = wz[i] = 0;
  }
  const m = new THREE.Matrix4(), mPrev = new THREE.Matrix4();
  const inv = new THREE.Matrix4();
  const v = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3();
  const GATE = 34.5, BED = 29.45, ROOM = 62;
  const passed = new Uint8Array(N);
  let cupOn = true;
  let burr = 0;
  const pourWalls: Walls = (i, x, y, z, ax, ay, az, r) => {
    let inCup = false;
    if (cupOn) {
      v.set(x, y, z).applyMatrix4(inv);
      const d = Math.hypot(v.x, v.z);
      if (v.y < CUP_H + 0.1 && d < CUP_R + 0.3) {
        inCup = true;
        u.copy(v).applyMatrix4(m).sub(n.copy(v).applyMatrix4(mPrev));
        const sx = u.x, sy = u.y, sz = u.z;
        if (v.y < CUP_FLOOR + r) {
          const k = CUP_FLOOR + r - v.y;
          n.set(0, 1, 0).transformDirection(m);
          wall(i, k, n.x, n.y, n.z, ax - n.x * r, ay - n.y * r, az - n.z * r, 0.2, sx, sy, sz);
        }
        if (d > CUP_R - r) {
          const k = d - CUP_R + r;
          n.set(-v.x / d, 0, -v.z / d).transformDirection(m);
          wall(i, k, n.x, n.y, n.z, ax - n.x * r, ay - n.y * r, az - n.z * r, 0.08, sx, sy, sz);
        }
      }
    }
    if (inCup) return;
    // Beans queue at the hopper's neck, and once down they ride on the broken
    // ones below rather than sinking to where only fragments fit.
    if (!passed[i] && y < GATE + r) wall(i, GATE + r - y, 0, 1, 0, ax, ay - r, az, 0.1);
    if (y < BED + r) wall(i, (BED + r - y) * 0.5, 0, 1, 0, ax, ay - r, az, 0.2);
    const dx = x - AXIS_X, d = Math.hypot(dx, z) || 1e-6;
    const slope = (wallR(y + 0.05) - wallR(y - 0.05)) * 10;
    let l = 1 / Math.hypot(1, slope);
    let pen = r - (wallR(y) - d) * l;
    if (pen > 0) {
      const nx = (-dx / d) * l, nz = (-z / d) * l, ny = slope * l;
      wall(i, pen, nx, ny, nz, ax - nx * r, ay - ny * r, az - nz * r, 0.12);
    }
    if (y < 32.8) {
      const s2 = (coneR(y + 0.05) - coneR(y - 0.05)) * 10;
      l = 1 / Math.hypot(1, s2);
      pen = r - (d - coneR(y)) * l;
      if (pen > 0) {
        const nx = (dx / d) * l, nz = (z / d) * l, ny = -s2 * l;
        // Flutes carry the bean round and drag it down.
        const w = burr * H * 0.5;
        wall(i, pen, nx, ny, nz, ax - nx * r, ay - ny * r, az - nz * r, 0.5, z * w, -burr * H * 5, -dx * w);
      }
    }
    // An unseen pane just behind the section keeps the throat's cut face tidy.
    if (y < 35.2) {
      const zw = y < 33 ? 0.42 : 0.42 + (y - 33) * 1.5;
      if (z + r > zw) wall(i, (z + r - zw) * 0.8, 0, y < 33 ? 0 : 0.55, y < 33 ? -1 : -0.83, ax, ay, az + r, 0.05);
    }
  };
  let next = 0;
  for (let k = 0; k < nB; k++) {
    const t0 = B0 + k / FPS;
    save(bakeB, k);
    for (let s = 0; s < SUB; s++) {
      const t = t0 + s * H;
      if (t < 16.2) {
        const f = ctx.sample(t);
        cupPose(f, o);
        o.updateMatrix();
        mPrev.copy(k || s ? m : o.matrix);
        m.copy(o.matrix);
        inv.copy(m).invert();
        cupOn = t < 16.12;
      }
      burr = clamp01((t - 15.6) / 0.6);
      if (s % 4 === 0) findPairs();
      substep(560, 0.8, pourWalls);
      if (s % 3 === 0 && t > 15.2) {
        let below = 0, low = -1;
        for (let i = 0; i < N; i++) {
          if (!live[i]) continue;
          if (passed[i]) below++;
          else if (py[i] < 36 && (low < 0 || py[i] < py[low])) low = i;
        }
        if (low >= 0 && below < ROOM) passed[low] = 1;
      }
      while (next < N && t >= due[next]) {
        let low = -1;
        for (let i = 0; i < N; i++) if (live[i] && (low < 0 || py[i] < py[low])) low = i;
        live[low] = 0;
        crushT[low] = t;
        crushP.set([px[low], py[low], pz[low], qx[low], qy[low], qz[low], qw[low]], low * 7);
        next++;
      }
    }
    if (k % 45 === 44) await yieldNow();
  }

  const qa = new THREE.Quaternion();
  const look = (bake: Float32Array, frames: number, x: number, i: number, p: THREE.Vector3, q: THREE.Quaternion) => {
    const k = Math.min(frames - 1, Math.max(0, Math.floor(x)));
    const k2 = Math.min(frames - 1, k + 1);
    const w = Math.min(1, Math.max(0, x - k));
    const a = (k * N + i) * 7, b = (k2 * N + i) * 7;
    p.set(
      bake[a] + (bake[b] - bake[a]) * w,
      bake[a + 1] + (bake[b + 1] - bake[a + 1]) * w,
      bake[a + 2] + (bake[b + 2] - bake[a + 2]) * w,
    );
    q.set(bake[a + 3], bake[a + 4], bake[a + 5], bake[a + 6]);
    if (w > 0) q.slerp(qa.set(bake[b + 3], bake[b + 4], bake[b + 5], bake[b + 6]), w);
  };

  return {
    crushT,
    crushP,
    scale,
    pose(i, t, sx, sy, sz, p, q) {
      if (t < born[i] || t >= crushT[i]) return false;
      if (t < B0) {
        look(bakeA, nA, (t - A0) * FPS, i, p, q);
        p.x += sx; p.y += sy; p.z += sz;
        return true;
      }
      look(bakeB, nB, (t - B0) * FPS, i, p, q);
      return true;
    },
    groundAt: ground.inverse,
    rate(t) {
      const x = (t - gT0) / DTG;
      const k = Math.floor(x);
      if (k < 0 || k >= ground.out.length - 1) return 0;
      return Math.min(1, ((ground.out[k + 1] - ground.out[k]) / DTG) * 5.2);
    },
  };
}
