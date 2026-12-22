import type { Vector3 } from 'three';
import type { HandPose } from '../types';
import { V, type PoseSpec } from './hands-rig';
import { turnedField } from './hands-sdf';
import { TOOL_SHAPES } from './tools';

/*
 * How each thing is held, in that thing's own space. Contacts are measured
 * from the real tool profiles, so a pad always lands on the surface.
 */

const RAD = Math.PI / 180;
const UP = V(0, 1, 0);

/* ---- Tamp: heel of the hand over the knob, finger and thumb down to the rim ---- */

const tamperField = (() => {
  const { baseR, baseH, neck, knob } = TOOL_SHAPES.tamper;
  return turnedField([[0, 0], [baseR, 0], [baseR, baseH - 0.05], [baseR - 0.05, baseH], ...neck, ...knob]);
})();
// The arm comes from the barista's right: h is the way it leans, s the thumb side.
const h = V(0.6, 0, 0.8);
const s = V(-0.8, 0, 0.6);
const around = (deg: number, r: number, y: number) =>
  h.clone().multiplyScalar(Math.cos(deg * RAD) * r).addScaledVector(s, Math.sin(deg * RAD) * r).setY(y);
const lean = (a: number) => h.clone().multiplyScalar(Math.sin(a * RAD)).addScaledVector(UP, Math.cos(a * RAD));

const tamp: PoseSpec = (() => {
  const a = 45;
  const dorsal = h.clone().multiplyScalar(-Math.cos(a * RAD)).addScaledVector(UP, Math.sin(a * RAD));
  // Pads sit in the corner between the top of the base and the basket rim.
  const edge = (deg: number) => ({ at: around(deg, 2.95, 1.3), n: around(deg, 0.35, 0.94) });
  return {
    distal: lean(a).negate(),
    dorsal,
    hold: [V(-0.3, 5.5, -3.35), V(0, 6.8, 0)],
    fingers: {
      index: { ...edge(140), dip: [0.35, 0] },
      middle: { ...edge(174), dip: [0.4, 0] },
      ring: { at: around(238, 1.0, 3.5), n: around(238, 1, 0.2), dip: [0.6, 5] },
      little: { at: around(264, 1.15, 4.7), n: around(264, 1, -0.2), dip: [0.6, 5] },
    },
    thumb: { ...edge(68), ip: 8 },
    cup: 0.7,
    forearm: lean(10),
    tool: (x, y, z) => tamperField(Math.hypot(x, z), y),
    sleeveAt: 15,
    // Square to the forearm: the elbow is the 90 degrees the caption talks about.
    upperArm: V(0.15, -0.16, 1),
  };
})();

/* ---- Pinch: thumb against index and middle, like a pencil held upright ---- */

const wdtField = turnedField([[0, 4.5], [0.64, 4.5], [0.64, 5.02], ...TOOL_SHAPES.wdt.grip]);

const pinch: PoseSpec = (() => {
  const distal = V(-0.76, -0.34, -0.55).normalize();
  const side = distal.clone().cross(UP).negate().normalize(); // thumb side, level
  const flat = side.clone().cross(distal); // back of the hand, facing up
  if (flat.y < 0) flat.negate();
  const roll = 32 * RAD;
  const dorsal = flat.clone().multiplyScalar(Math.cos(roll)).addScaledVector(side, -Math.sin(roll));
  const back = V(-distal.x, 0, -distal.z).normalize();
  const dir = (deg: number): Vector3 =>
    back.clone().multiplyScalar(Math.cos(deg * RAD)).addScaledVector(side, Math.sin(deg * RAD));
  const on = (deg: number, y: number) => ({ at: dir(deg).multiplyScalar(0.74).setY(y), n: dir(deg) });
  return {
    distal,
    dorsal,
    hold: [V(-2.5, 10.7, -4.9), V(0, 7.7, 0)],
    fingers: {
      index: { ...on(165, 8.1), dip: [0.45, 4] },
      middle: { ...on(235, 7.1), dip: [0.45, 4] },
      ring: [52, 50, 28, 2],
      little: [46, 44, 24, 3],
    },
    thumb: { ...on(30, 7.6), ip: 14 },
    cup: 0.35,
    forearm: V(0.8, 0.22, 0.58),
    tool: (x, y, z) => wdtField(Math.hypot(x, z), y),
    sleeveAt: 13,
  };
})();

/* ---- Handle: a relaxed wrap, thumb lying along the top ---- */

const axisY = (z: number) => -2.2 - 0.0857 * (z - 12);
const HANDLE_R: [z: number, r: number][] = [
  [7.4, 1.1], [9.6, 1.2], [11.4, 1.36], [13.4, 1.4], [15.6, 1.32], [17.4, 1.18], [19, 1.12],
];
const handleR = (z: number) => {
  const k = HANDLE_R;
  if (z <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (z < k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (z - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
  }
  return k[k.length - 1][1];
};

const handle: PoseSpec = (() => {
  // Angles round the handle: 0 is the barista's right, 90 the top, 180 the left.
  const on = (deg: number, z: number) => {
    const n = V(Math.cos(deg * RAD), Math.sin(deg * RAD), 0);
    return { at: n.clone().multiplyScalar(handleR(z)).add(V(0, axisY(z), z)), n };
  };
  const slant = 34 * RAD;
  const tilt = 15 * RAD;
  const up = V(Math.sin(tilt), Math.cos(tilt), 0);
  return {
    distal: V(0, 0, -Math.cos(slant)).addScaledVector(up, -Math.sin(slant)),
    dorsal: V(Math.cos(tilt), -Math.sin(tilt), 0),
    hold: [V(-0.3, 6.2, -2.6), V(0, axisY(13.8), 13.8)],
    fingers: {
      index: { ...on(178, 9.9), dip: [0.5, 5] },
      middle: { ...on(168, 11.7), dip: [0.55, 5] },
      ring: { ...on(166, 13.5), dip: [0.55, 5] },
      little: { ...on(172, 15.1), dip: [0.55, 5] },
    },
    thumb: { ...on(100, 8.8), ip: 10 },
    cup: 0.4,
    forearm: V(0.32, 0, 0.94),
    tool: (x, y, z) => Math.max(Math.hypot(x, y - axisY(z)) - handleR(z), z - 19),
    sleeveAt: 13,
  };
})();

export const POSES: Record<HandPose, PoseSpec> = { pinch, tamp, handle };
