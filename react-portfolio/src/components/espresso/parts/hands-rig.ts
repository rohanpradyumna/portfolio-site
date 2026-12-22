import * as THREE from 'three';
import { Form, type Field } from './hands-sdf';

/*
 * A right hand, in centimetres. Origin at the wrist, +y toward the fingertips,
 * +z out of the back of the hand, so the thumb is on -x. Poses are given as
 * contacts ("this pad touches the tool here") and the joints are solved.
 */

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;
const M4 = () => new THREE.Matrix4();
const rx = (a: number) => M4().makeRotationX(a);
const ry = (a: number) => M4().makeRotationY(a);
const rz = (a: number) => M4().makeRotationZ(a);
const tr = (x: number, y: number, z: number) => M4().makeTranslation(x, y, z);

export const BONE = { hand: 0, forearm: 1, thumb: 2, index: 5, middle: 8, ring: 11, little: 14 };
export const PARENT = [-1, 0, 0, 2, 3, 0, 5, 6, 0, 8, 9, 0, 11, 12, 0, 14, 15];

export type FingerName = 'index' | 'middle' | 'ring' | 'little';
interface FingerSize {
  mcp: THREE.Vector3;
  /** Phalanx lengths. */
  len: [number, number, number];
  size: number;
  /** The knuckles sit on an arch, so each finger faces a little differently. */
  roll: number;
}
const FINGERS: Record<FingerName, FingerSize> = {
  index: { mcp: V(-2.55, 8.75, 0.05), len: [4.5, 2.6, 1.75], size: 0.97, roll: -7 },
  middle: { mcp: V(-0.6, 8.95, 0.32), len: [4.9, 3.0, 1.85], size: 1, roll: 0 },
  ring: { mcp: V(1.25, 8.45, 0.18), len: [4.6, 2.8, 1.85], size: 0.94, roll: 7 },
  little: { mcp: V(2.9, 7.7, -0.2), len: [3.65, 2.05, 1.65], size: 0.82, roll: 15 },
};
export const FINGER_NAMES = Object.keys(FINGERS) as FingerName[];
const CMC = V(-1.75, 1.7, -0.95);
const THUMB_LEN = [4.5, 3.25, 2.05];

/** A pad resting on a surface: where, and which way that surface faces, in tool space. */
export interface Touch {
  at: THREE.Vector3;
  n: THREE.Vector3;
  /** End joint, as a share of the middle joint plus a constant in degrees. */
  dip?: [number, number];
  /** Preferred base joint flexion, degrees. */
  mcp?: number;
}
/** Degrees: base, middle and end joint flexion, then sideways spread. */
export type Joints = [number, number, number, number];

export interface PoseSpec {
  /** Hand frame in tool space. */
  distal: THREE.Vector3;
  dorsal: THREE.Vector3;
  /** This point of the hand sits at this point of the tool. */
  hold: [hand: THREE.Vector3, tool: THREE.Vector3];
  fingers: Record<FingerName, Touch | Joints>;
  thumb: Touch & { ip: number };
  /** Palm hollowing, 0 flat to 1 cupped. */
  cup: number;
  /** Wrist to elbow, in tool space. */
  forearm: THREE.Vector3;
  /** Solid the hand must not enter, in tool space. */
  tool: Field;
  /** Where the bare forearm goes under the sleeve, cm from the wrist. */
  sleeveAt: number;
  /** Elbow to shoulder, in tool space, when the elbow is in shot. */
  upperArm?: THREE.Vector3;
}

export interface Rig {
  /** Hand space to tool space. */
  frame: THREE.Matrix4;
  /** Rest matrices of every bone, in hand space. */
  bones: THREE.Matrix4[];
  tips: Record<FingerName | 'thumb', THREE.Vector3>;
}

const PAD_R = 0.64;
const padAt = (len: number) => V(0, len * 0.72, -0.1);

function chain(f: FingerSize, mcp: THREE.Vector3, j: Joints): THREE.Matrix4[] {
  const a = tr(mcp.x, mcp.y, mcp.z).multiply(ry(f.roll * RAD)).multiply(rx(-j[0] * RAD)).multiply(rz(j[3] * RAD));
  const b = a.clone().multiply(tr(0, f.len[0], 0)).multiply(rx(-j[1] * RAD));
  const c = b.clone().multiply(tr(0, f.len[1], 0)).multiply(rx(-j[2] * RAD));
  return [a, b, c];
}

const isTouch = (x: Touch | Joints): x is Touch => !Array.isArray(x);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Damped least squares on three joints, with a gentle pull toward a natural curl. */
function solveFinger(f: FingerSize, mcp: THREE.Vector3, goal: THREE.Vector3, t: Touch): Joints {
  const [dk, d0] = t.dip ?? [0.55, 4];
  const rest = [t.mcp ?? 40, 45, 0];
  const weight = [0.0025, 0.0006, 0.02];
  const pad = padAt(f.len[2]);
  const full = (q: number[]): Joints => [q[0], q[1], clamp(q[1] * dk + d0, -8, 70), q[2]];
  const miss = (q: number[]) => pad.clone().applyMatrix4(chain(f, mcp, full(q))[2]).sub(goal);
  let q = [...rest];
  for (let it = 0; it < 40; it++) {
    const e = miss(q);
    const J = [0, 1, 2].map((i) => {
      const p = [...q];
      p[i] += 0.5;
      return miss(p).sub(e).multiplyScalar(2);
    });
    const soft = it < 25 ? 1 : 0;
    const A = J.map((a, i) => J.map((b, k) => a.dot(b) + (i === k ? 1e-4 + weight[i] * 0.02 * soft : 0)));
    const g = J.map((a, i) => -a.dot(e) - weight[i] * 0.02 * soft * (q[i] - rest[i]));
    const m = new THREE.Matrix3().set(A[0][0], A[0][1], A[0][2], A[1][0], A[1][1], A[1][2], A[2][0], A[2][1], A[2][2]).invert();
    const s = V(g[0], g[1], g[2]).applyMatrix3(m);
    const step = Math.min(1, 14 / Math.max(1e-6, s.length()));
    q = [clamp(q[0] + s.x * step, -15, 92), clamp(q[1] + s.y * step, 2, 108), clamp(q[2] + s.z * step, -20, 20)];
  }
  return full(q);
}

/**
 * The thumb bends in one plane. Its ends are known (saddle joint and contact)
 * and so is the side its pad faces, which leaves one angle to find.
 */
function solveThumb(goal: THREE.Vector3, face: THREE.Vector3, ip: number) {
  const span = goal.clone().sub(CMC);
  const reach = span.length();
  const y = span.clone().normalize();
  const palmar = face.clone().addScaledVector(y, -face.dot(y)).normalize();
  const x = y.clone().cross(palmar.clone().negate());
  const frame = M4().makeBasis(x, y, palmar.clone().negate());
  const pad = padAt(THUMB_LEN[2]);
  const make = (bend: number) => {
    const a = rx(0);
    const b = a.clone().multiply(tr(0, THUMB_LEN[0], 0)).multiply(rx(-bend * RAD));
    const c = b.clone().multiply(tr(0, THUMB_LEN[1], 0)).multiply(rx(-ip * RAD));
    return [a, b, c];
  };
  const end = (bend: number) => pad.clone().applyMatrix4(make(bend)[2]);
  let lo = -5, hi = 75;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (end(m).length() > reach) lo = m;
    else hi = m;
  }
  const e = end(lo);
  const tilt = Math.atan2(e.z, e.y);
  const root = tr(CMC.x, CMC.y, CMC.z).multiply(frame).multiply(rx(-tilt));
  return make(lo).map((m) => root.clone().multiply(m));
}

export function solve(p: PoseSpec): Rig {
  const y = p.distal.clone().normalize();
  const z = p.dorsal.clone().addScaledVector(y, -p.dorsal.dot(y)).normalize();
  const x = y.clone().cross(z);
  const frame = M4().makeBasis(x, y, z);
  frame.setPosition(p.hold[1].clone().sub(p.hold[0].clone().applyMatrix4(frame)));
  const inv = frame.clone().invert();
  const turn = frame.clone().setPosition(0, 0, 0).invert();

  const bones: THREE.Matrix4[] = [M4()];
  const arm = p.forearm.clone().normalize().applyMatrix4(turn);
  // Shortest turn from a straight wrist, so the forearm never twists on its own.
  bones[1] = M4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), arm));

  const tips = {} as Rig['tips'];
  const goalOf = (t: Touch, r: number) => t.at.clone().addScaledVector(t.n.clone().normalize(), r - 0.05).applyMatrix4(inv);

  const th = solveThumb(goalOf(p.thumb, PAD_R + 0.08), p.thumb.n.clone().normalize().negate().applyMatrix4(turn), p.thumb.ip);
  th.forEach((b, i) => (bones[BONE.thumb + i] = b));
  tips.thumb = padAt(THUMB_LEN[2]).applyMatrix4(th[2]);

  for (const name of FINGER_NAMES) {
    const f = FINGERS[name];
    const s = p.fingers[name];
    const j = isTouch(s) ? solveFinger(f, knuckle(name, p.cup), goalOf(s, PAD_R * f.size), s) : s;
    const c = chain(f, knuckle(name, p.cup), j);
    c.forEach((b, i) => (bones[BONE[name] + i] = b));
    tips[name] = padAt(f.len[2]).applyMatrix4(c[2]);
    }
  return { frame, bones, tips };
}

/** Cupping folds the ring and little finger side of the palm toward the thumb. */
function knuckle(name: FingerName, cup: number) {
  const m = FINGERS[name].mcp.clone();
  if (name === 'ring') m.add(V(-0.1, -0.05, -0.4).multiplyScalar(cup));
  if (name === 'little') m.add(V(-0.35, -0.15, -1.1).multiplyScalar(cup));
  return m;
}

const at = (m: THREE.Matrix4, x: number, y: number, z: number) => V(x, y, z).applyMatrix4(m);

/** Forearm cross sections: distance from the wrist, half width, half thickness, sideways and dorsal offset. */
const ARM: [number, number, number, number, number][] = [
  [-0.6, 2.75, 1.95, 0, 0],
  [2.6, 2.7, 1.95, 0, 0],
  [7, 3.15, 2.5, -0.05, -0.05],
  [12, 3.95, 3.35, -0.2, -0.1],
  [17, 4.55, 4.1, -0.3, 0],
  [21, 4.6, 4.3, -0.15, 0],
  [25, 4.3, 4.1, 0, 0],
];
export const FOREARM = 25;

/** Everything skin, in hand space. */
export function sculptHand(p: PoseSpec, rig: Rig): Form {
  const f = new Form();
  const B = rig.bones;
  const palm = f.group(0.5);
  const cup = p.cup;
  const K = FINGER_NAMES.map((n) => knuckle(n, cup));

  // Metacarpals fan out from the wrist bones.
  const carpal = [V(-1.35, 0.9, 0), V(-0.5, 0.7, 0.12), V(0.45, 0.7, 0.1), V(1.3, 0.9, -0.1)];
  const head = [1.0, 1.02, 0.96, 0.88];
  K.forEach((k, i) => {
    f.cone(palm, 0, 0.55, carpal[i], k.clone().add(V(0, -0.3, -0.12)), 1.35, head[i]);
    // Knuckle: a small firm crest rather than a ball.
    f.ball(palm, 0, 0.35, k.clone().add(V(0, -0.05, 0.3)), head[i] * 0.66);
  });
  // The pad under the knuckles, the hollow of the palm, and the heel on the little finger side.
  f.cone(palm, 0, 0.5, K[0].clone().add(V(0.15, -0.9, -0.62)), K[3].clone().add(V(-0.1, -0.7, -0.5)), 0.84, 0.8);
  f.cone(palm, 0, 0.6, V(0, 2, -0.35), V(0.1, 7, -0.25), 1.25, 1.05);
  f.cone(palm, 0, 0.7, V(1.75, 1.7, -0.85), K[3].clone().multiplyScalar(0.75).add(V(0.15, 0, -0.75)), 1.3, 1.02);

  // Thumb root: the bone, the muscle at the heel of the palm, and the web to the index finger.
  const t0 = B[BONE.thumb], t1 = B[BONE.thumb + 1], t2 = B[BONE.thumb + 2];
  f.cone(palm, BONE.thumb, 0.55, at(t0, 0, 0.1, 0.1), at(t0, 0, 4.35, 0), 1.1, 0.93);
  f.cone(palm, BONE.thumb, 0.8, V(-0.55, 1.7, -1.15), at(t0, 0, 3.1, -0.35), 1.25, 1.02);
  f.cone(palm, BONE.thumb, 0.55, at(t1, 0, -0.2, 0), at(t1, 0, 1.5, 0), 0.94, 0.66);
  const webA = at(t0, 0, 3.0, 0);
  f.cone(palm, 0, 1, webA, K[0].clone().multiplyScalar(0.62), 0.62, 0.7);
  f.cone(palm, 0, 0.9, webA.clone().lerp(K[0], 0.12), K[0].clone().add(V(0.1, -1.7, -0.45)), 0.5, 0.62);

  const thumb = f.group(0.2);
  f.cone(thumb, BONE.thumb + 1, 0.3, at(t1, 0, 0, 0), at(t1, 0, THUMB_LEN[1], 0), 0.9, 0.8);
  f.cone(thumb, BONE.thumb + 1, 0.4, at(t1, 0, 0.9, -0.24), at(t1, 0, 2.2, -0.2), 0.78, 0.74);
  for (const s of [-0.17, 0.17]) {
    f.cone(thumb, BONE.thumb + 2, 0.3, at(t2, s, 0.1, 0), at(t2, s, THUMB_LEN[2], -0.02), 0.74, 0.6);
  }
  f.cone(thumb, BONE.thumb + 2, 0.4, at(t2, 0, 0.85, -0.18), at(t2, 0, 1.7, -0.14), 0.7, 0.62);

  FINGER_NAMES.forEach((name, i) => {
    const z = FINGERS[name];
    const s = z.size;
    const b = BONE[name];
    const [a, m, d] = [B[b], B[b + 1], B[b + 2]];
    // The root belongs to the palm, which is what makes the webs between fingers.
    f.cone(palm, b, 0.42, at(a, 0, -0.3, 0), at(a, 0, z.len[0] * 0.42, -0.06), head[i] * 0.96, 0.66 * s);
    // Skin between neighbours, so the gap closes softly instead of in a sliver.
    if (i < 3) {
      const n = FINGERS[FINGER_NAMES[i + 1]];
      f.cone(palm, 0, 0.4, at(a, 0, z.len[0] * 0.27, -0.15), at(B[BONE[FINGER_NAMES[i + 1]]], 0, n.len[0] * 0.27, -0.15), 0.52, 0.52);
    }
    const g = f.group(0.24);
    f.cone(g, b, 0.3, at(a, 0, 0.3, 0), at(a, 0, z.len[0], 0), 0.9 * s, 0.79 * s);
    f.cone(g, b, 0.4, at(a, 0, z.len[0] * 0.3, -0.24 * s), at(a, 0, z.len[0] * 0.66, -0.2 * s), 0.78 * s, 0.72 * s);
    f.ball(g, b, 0.2, at(m, 0, 0, 0.1), 0.72 * s);
    f.cone(g, b + 1, 0.3, at(m, 0, 0, 0), at(m, 0, z.len[1], 0), 0.77 * s, 0.68 * s);
    f.cone(g, b + 1, 0.35, at(m, 0, z.len[1] * 0.35, -0.2 * s), at(m, 0, z.len[1] * 0.65, -0.18 * s), 0.68 * s, 0.63 * s);
    for (const q of [-0.1, 0.1]) {
      f.cone(g, b + 2, 0.25, at(d, q * s, 0, 0), at(d, q * s, z.len[2], -0.03), 0.66 * s, 0.54 * s);
    }
    f.cone(g, b + 2, 0.35, at(d, 0, z.len[2] * 0.45, -0.14 * s), at(d, 0, z.len[2] * 0.85, -0.1 * s), 0.58 * s, 0.52 * s);
  });

  armCones(f, 1.1, BONE.forearm, B[1], 0, p.sleeveAt + 2.2);

  const F = rig.frame.elements;
  const { tool } = p;
  f.carve = (x, y, z) => tool(F[0] * x + F[4] * y + F[8] * z + F[12], F[1] * x + F[5] * y + F[9] * z + F[13], F[2] * x + F[6] * y + F[10] * z + F[14]) + 0.045;
  return f;
}

/** Two parallel rails, so the section is an oval. Each is its own group: overlapping joints must not swell. */
function armCones(f: Form, join: number, bone: number, m: THREE.Matrix4, grow: number, until: number, from = -9) {
  for (const q of [-1, 1]) {
    const g = f.group(join);
    for (let i = 0; i < ARM.length - 1; i++) {
      const [s0, a0, b0, x0, z0] = ARM[i];
      const [s1, a1, b1, x1, z1] = ARM[i + 1];
      if (s0 >= until || s1 <= from) continue;
      const e = Math.min(1, (until - s0) / (s1 - s0));
      const mix = (u: number, v: number) => u + (v - u) * e;
      f.cone(
        g, bone, 0.12,
        at(m, x0 + q * (a0 - b0), -s0, z0),
        at(m, mix(x0 + q * (a0 - b0), x1 + q * (a1 - b1)), -mix(s0, s1), mix(z0, z1)),
        b0 + grow, mix(b0, b1) + grow,
      );
    }
  }
}

/** The rolled sleeve, in forearm space (elbow at -y). */
export function sculptSleeve(p: PoseSpec, rig: Rig): Form {
  const f = new Form();
  const I = M4();
  const s0 = p.sleeveAt;
  const cloth = f.group(0.6);
  const elbow = V(0, -FOREARM, 0);
  armCones(f, 1.1, 0, I, 0.5, FOREARM, s0 + 1);
  if (p.upperArm) {
    const toArm = M4().multiplyMatrices(rig.frame, rig.bones[1]).setPosition(0, 0, 0).invert();
    const up = p.upperArm.clone().normalize().applyMatrix4(toArm);
    f.ball(cloth, 0, 1.2, elbow, 4.7);
    f.cone(cloth, 0, 1.6, elbow, elbow.clone().addScaledVector(up, 42), 4.75, 6.4);
  }
  // Three turns of cloth, each a soft ring standing off the sleeve.
  const ring = f.group(0.12);
  const girth = ARM.find((a) => a[0] >= s0) ?? ARM[4];
  const [w, h] = [girth[1] + 0.35, girth[2] + 0.35];
  for (const [ds, r] of [[0.6, 0.6], [1.7, 0.66]]) {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const c = [i, i + 1].map((k) => {
        const a = (k / n) * Math.PI * 2;
        return V(-0.25 + Math.cos(a) * w, -(s0 + ds) + Math.sin(a * 2 + ds) * 0.08, Math.sin(a) * h);
      });
      f.cone(ring, 0, 0.02, c[0], c[1], r, r);
    }
  }
  // Trim whatever hangs below the cuff.
  f.carve = (x, y, z) => Math.min(-y - s0 - 0.08, Math.max(-y - s0 - 0.75, (Math.hypot((x + 0.25) / w, z / h) - 1) * h + 0.3));
  f.relief = (x, y, z) => {
    const s = -y - s0;
    if (s < 2.4) return 0;
    const a = Math.atan2(z, x);
    const k = Math.min(1, (s - 2.4) / 2);
    return 0.11 * k * Math.sin(s * 1.5 + 2.2 * Math.sin(a + 0.6) + Math.sin(a * 2 + s * 0.35)) * (0.6 + 0.4 * Math.sin(a + s * 0.5));
  };
  return f;
}
