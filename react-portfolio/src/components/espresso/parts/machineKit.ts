import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * Hard-surface helpers for the machine and its gauges. Everything metal here is
 * a filleted 2D outline that gets extruded or turned, then given area-weighted
 * normals: big faces stay dead flat and only the bevel rolls, which is what
 * makes a panel look pressed rather than inflated.
 */

/** Low tier: half the steps in every corner and bevel. Set before building; builds are synchronous. */
let coarse = false;
export const setCoarse = (on: boolean) => {
  coarse = on;
};
const steps = (n: number) => (coarse ? Math.ceil(n / 2) : n);

/** x, y and an optional corner radius. */
export type P2 = [number, number, number?];

/** Rounds the corners of an outline. Open outlines keep their two ends. */
export function fillet(pts: P2[], closed = true, seg = 4): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  const n = pts.length;
  seg = steps(seg);
  for (let i = 0; i < n; i++) {
    const [x, y, r = 0] = pts[i];
    if (!r || (!closed && (i === 0 || i === n - 1))) {
      out.push(new THREE.Vector2(x, y));
      continue;
    }
    const a = pts[(i + n - 1) % n];
    const b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - x, a[1] - y);
    const lb = Math.hypot(b[0] - x, b[1] - y);
    const ax = (a[0] - x) / la, ay = (a[1] - y) / la;
    const bx = (b[0] - x) / lb, by = (b[1] - y) / lb;
    const half = Math.acos(Math.max(-1, Math.min(1, ax * bx + ay * by))) / 2;
    const cut = Math.min(r / Math.tan(half), la * 0.49, lb * 0.49);
    const rad = cut * Math.tan(half);
    const hx = ax + bx, hy = ay + by;
    const hl = Math.hypot(hx, hy) || 1;
    const c = rad / Math.sin(half);
    const cx = x + (hx / hl) * c, cy = y + (hy / hl) * c;
    const a0 = Math.atan2(y + ay * cut - cy, x + ax * cut - cx);
    let da = Math.atan2(y + by * cut - cy, x + bx * cut - cx) - a0;
    if (da > Math.PI) da -= 2 * Math.PI;
    if (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= seg; k++) {
      const t = a0 + (da * k) / seg;
      out.push(new THREE.Vector2(cx + Math.cos(t) * rad, cy + Math.sin(t) * rad));
    }
  }
  return out;
}

/** Non-indexed copy with area-weighted normals, split wherever faces meet at more than `crease` degrees. */
export function weighted(src: THREE.BufferGeometry, crease = 42): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src;
  if (g !== src) src.dispose();
  const p = g.attributes.position.array as Float32Array;
  const n = p.length / 9;
  const face = new Float32Array(n * 3);
  const area = new Float32Array(n);
  const at = new Map<number, number[]>();
  const id = (i: number) =>
    (Math.round(p[i] * 1000) + 60000) * 1.44e10 + (Math.round(p[i + 1] * 1000) + 60000) * 1.2e5 + Math.round(p[i + 2] * 1000) + 60000;
  for (let f = 0; f < n; f++) {
    const o = f * 9;
    const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2];
    const vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z);
    area[f] = l;
    if (l > 0) face.set([x / l, y / l, z / l], f * 3);
    for (let k = 0; k < 3; k++) {
      const key = id(o + k * 3);
      const list = at.get(key);
      if (list) list.push(f);
      else at.set(key, [f]);
    }
  }
  const lim = Math.cos((crease * Math.PI) / 180);
  const out = new Float32Array(p.length);
  for (let f = 0; f < n; f++) {
    const nx = face[f * 3], ny = face[f * 3 + 1], nz = face[f * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const o = f * 9 + k * 3;
      let x = 0, y = 0, z = 0;
      for (const q of at.get(id(o))!) {
        const a = face[q * 3], b = face[q * 3 + 1], c = face[q * 3 + 2];
        if (a * nx + b * ny + c * nz < lim) continue;
        x += a * area[q];
        y += b * area[q];
        z += c * area[q];
      }
      const l = Math.hypot(x, y, z) || 1;
      out[o] = x / l;
      out[o + 1] = y / l;
      out[o + 2] = z / l;
    }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

/** Box-projected UVs in centimetres / `size`. Grain (u) always runs level. */
export function boxUV(g: THREE.BufferGeometry, size: number, upright = false) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u = p.getX(i), v = p.getY(i);
    if (ax > ay && ax > az) u = p.getZ(i);
    else if (ay > az) v = p.getZ(i);
    uv[i * 2] = (upright ? v : u) / size;
    uv[i * 2 + 1] = (upright ? u : v) / size;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Outline extruded toward +z. The front face lands on `front`, the back `depth` behind it. */
export function slab(outline: P2[], depth: number, front: number, bevel = 0.12, holes: P2[][] = [], seg = 3, corner = 5) {
  const s = new THREE.Shape(fillet(outline, true, corner));
  for (const h of holes) s.holes.push(new THREE.Path(fillet(h, true, corner)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: steps(seg),
    curveSegments: 1,
    steps: 1,
  });
  g.translate(0, 0, front - depth + bevel);
  return boxUV(weighted(g), 12);
}

/** Rounded box given by its centre and size. */
export function block(cx: number, cy: number, cz: number, w: number, h: number, d: number, r = 0.15, bevel = 0.1, seg = 2) {
  const x = w / 2, y = h / 2;
  const g = slab([[x, -y, r], [x, y, r], [-x, y, r], [-x, -y, r]], d, d / 2, bevel, [], seg, 3);
  return g.translate(cx, cy, cz);
}

/** Turned about y. List the profile counter-clockwise: underside, out, up, over the top. */
export function turn(profile: P2[], segs: number, corner = 3, crease = 42) {
  const g = new THREE.LatheGeometry(fillet(profile, false, corner), segs);
  return weighted(g, crease);
}

/**
 * A closed (r, y) section swept through part of a turn, with end faces.
 * Angles in degrees from +x toward +z. `lift` may raise a point as it goes round.
 */
export function arc(section: P2[], a0: number, a1: number, segs: number, lift?: (i: number, k: number) => number) {
  const s = fillet(section, true, 3);
  const n = s.length;
  const pos: number[] = [];
  const pt = (i: number, k: number) => {
    const a = ((a0 + (a1 - a0) * k) * Math.PI) / 180;
    const q = s[i % n];
    pos.push(q.x * Math.cos(a), q.y + (lift ? lift(i % n, k) : 0), q.x * Math.sin(a));
  };
  for (let j = 0; j < segs; j++) {
    const k0 = j / segs, k1 = (j + 1) / segs;
    for (let i = 0; i < n; i++) {
      pt(i, k0); pt(i + 1, k0); pt(i + 1, k1);
      pt(i, k0); pt(i + 1, k1); pt(i, k1);
    }
  }
  for (const t of THREE.ShapeUtils.triangulateShape(s, [])) {
    pt(t[0], 0); pt(t[2], 0); pt(t[1], 0);
    pt(t[0], 1); pt(t[1], 1); pt(t[2], 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return weighted(g);
}

/** Bent pipe through waypoints. Straight runs cost one ring at each end; the elbows get the detail. */
export function pipe(pts: [number, number, number][], bend: number, r: number, elbow = 8, sides = 14) {
  const v = pts.map((p) => new THREE.Vector3(...p));
  const path: THREE.Vector3[] = [v[0]];
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i].clone().add(v[i - 1].clone().sub(v[i]).setLength(bend));
    const b = v[i].clone().add(v[i + 1].clone().sub(v[i]).setLength(bend));
    const q = new THREE.QuadraticBezierCurve3(a, v[i], b);
    for (let k = 0; k <= elbow; k++) path.push(q.getPoint(k / elbow));
  }
  path.push(v[v.length - 1]);
  const n = path.length;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3();
  t.copy(path[1]).sub(path[0]).normalize();
  side.set(0, 1, 0).cross(t);
  if (side.lengthSq() < 0.01) side.set(1, 0, 0).cross(t);
  let run = 0;
  for (let i = 0; i < n; i++) {
    t.copy(path[Math.min(n - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
    side.addScaledVector(t, -side.dot(t)).normalize();
    up.crossVectors(t, side);
    if (i) run += path[i].distanceTo(path[i - 1]);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      d.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      pos.push(path[i].x + d.x * r, path[i].y + d.y * r, path[i].z + d.z * r);
      nor.push(d.x, d.y, d.z);
      uv.push(run / 12, k / sides);
      if (i && k) {
        const o = i * (sides + 1) + k, w = sides + 1;
        idx.push(o - w - 1, o - w, o, o - w - 1, o, o - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g.toNonIndexed();
}

/** Collects geometry per material and bakes each pile into one mesh. */
export function createBag() {
  const piles = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const made: THREE.BufferGeometry[] = [];
  return {
    add(m: THREE.Material, ...gs: THREE.BufferGeometry[]) {
      const list = piles.get(m) ?? [];
      for (const g of gs) list.push(g.index ? g.toNonIndexed() : g);
      piles.set(m, list);
    },
    bake(into: THREE.Object3D, cast = true, receive = true) {
      const out: THREE.Mesh[] = [];
      piles.forEach((gs, m) => {
        const g = mergeGeometries(gs, false);
        gs.forEach((x) => x.dispose());
        made.push(g);
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = cast && !m.transparent;
        mesh.receiveShadow = receive;
        into.add(mesh);
        out.push(mesh);
      });
      piles.clear();
      return out;
    },
    dispose() {
      made.forEach((g) => g.dispose());
    },
  };
}

/**
 * Tips the normals of faces looking along `axis` outward from their centre, like
 * a panel with a slight crown. A perfectly flat face mirrors a single point of
 * the room and reads as a flat fill; a real pressed panel never does that.
 */
export function crown(g: THREE.BufferGeometry, axis: 'x' | 'y' | 'z', amount: number) {
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3());
  const h = g.boundingBox!.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const p = g.attributes.position, n = g.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(n, i);
    const k = Math.max(0, Math.abs(v[axis]) - 0.8) * 5 * amount;
    if (!k) continue;
    if (axis !== 'x') v.x += ((p.getX(i) - c.x) / h.x) * k;
    if (axis !== 'y') v.y += ((p.getY(i) - c.y) / h.y) * k;
    if (axis !== 'z') v.z += ((p.getZ(i) - c.z) / h.z) * k;
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/*
 * What the machine's metal reflects: the same softboxes as the room, plus a
 * paned window and a lit counter below the horizon. The shared environment goes
 * nearly black down there, which turns polished steel to bronze.
 */
let studio: THREE.DataTexture | null = null;
let studioUsers = 0;

type Card = [az: number, el: number, w: number, h: number, soft: number, r: number, g: number, b: number];
const CARDS: Card[] = [
  [-51, 40, 21, 12, 3, 7, 6.6, 5.9],
  [-94, 15, 7, 25, 3, 4.5, 4, 3.3],
  [75, 14, 6, 23, 2.5, 2.9, 3.1, 3.4],
  [164, 64, 32, 6, 3, 5, 4.8, 4.4],
  [-20, 12, 4.4, 24, 1.8, 0.05, 0.04, 0.03],
  [32, 12, 5, 26, 2.2, 0.05, 0.04, 0.03],
  [7, 5, 14, 5, 3, 1.1, 0.98, 0.82],
];

export function takeStudio(): THREE.DataTexture {
  studioUsers++;
  if (studio) return studio;
  const W = 1024, H = 512;
  const data = new Uint16Array(W * H * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const one = half(1);
  const ease = (a: number, b: number, x: number) => {
    const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const c = [0, 0, 0];
  const over = (r: number, g: number, b: number, k: number) => {
    c[0] += (r - c[0]) * k;
    c[1] += (g - c[1]) * k;
    c[2] += (b - c[2]) * k;
  };
  for (let y = 0, i = 0; y < H; y++) {
    const el = ((y + 0.5) / H - 0.5) * 180;
    for (let x = 0; x < W; x++, i += 4) {
      const phi = ((x + 0.5) / W - 0.5) * 2 * Math.PI;
      const az = (Math.atan2(Math.cos(phi), Math.sin(phi)) * 180) / Math.PI;
      c[0] = 0.13; c[1] = 0.095; c[2] = 0.068;
      over(0.36, 0.3, 0.24, ease(-75, -5, el));
      // Grain on the counter, so glossy panels have something to stretch.
      const g = 0.5 + 0.5 * Math.sin(el * 1.7 + Math.sin(az * 0.05) * 2.2 + Math.sin(el * 0.43) * 3);
      over(0.62, 0.5, 0.39, ease(-6, -22, el) * g * g * 0.2);
      over(0.1, 0.075, 0.055, ease(-9, -3, el) * 0.7);
      over(0.44, 0.375, 0.305, ease(-1.6, 1.2, el));
      over(0.62, 0.565, 0.49, ease(6, 60, el));
      // Behind the groups there is only the dark bay, which gives round steel its edges.
      over(0.12, 0.108, 0.098, ease(100, 135, Math.abs(az)) * (1 - ease(18, 42, el)) * 0.85);
      for (const q of CARDS) {
        let da = Math.abs(az - q[0]);
        if (da > 180) da = 360 - da;
        const k = (1 - ease(q[2] - q[4], q[2] + q[4], da * Math.cos((el * Math.PI) / 180))) * (1 - ease(q[3] - q[4], q[3] + q[4], Math.abs(el - q[1])));
        if (k > 0) over(q[5], q[6], q[7], k);
      }
      // Four panes, a little to the left of the camera.
      const wx = (az + 33) * Math.cos((el * Math.PI) / 180), wy = el - 27;
      const pane = (1 - ease(6.6, 7.4, Math.abs(wx))) * (1 - ease(9.4, 10.4, Math.abs(wy))) * ease(0.35, 0.8, Math.abs(wx)) * ease(0.35, 0.8, Math.abs(wy));
      if (pane > 0) over(3.4, 3.3, 3.05, pane);
      data[i] = half(c[0]);
      data[i + 1] = half(c[1]);
      data[i + 2] = half(c[2]);
      data[i + 3] = one;
    }
  }
  studio = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  studio.mapping = THREE.EquirectangularReflectionMapping;
  studio.magFilter = studio.minFilter = THREE.LinearFilter;
  studio.wrapS = THREE.RepeatWrapping;
  studio.needsUpdate = true;
  return studio;
}

export function dropStudio() {
  if (--studioUsers > 0) return;
  studio?.dispose();
  studio = null;
  studioUsers = 0;
}
