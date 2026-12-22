import * as THREE from 'three';
import type { FrameState, PartFactory } from '../types';
import { FLOOR, SHOT, clamp01, lerp, smooth } from '../timeline';
import { GLASS as BEAKER, LIP } from './beaker-shape';
import { workshop } from './tools-lib';
import { gapZ } from './puck';

/*
 * What a ruined shot does under the basket. The hole in the puck fires the
 * brew out sideways in thin, twitching needles that miss the glass and speckle
 * the tray. Every drop is worked out from the moment it left the basket, so
 * the spray is the same whichever way the film got here.
 */

const AXIS_X = 44;
const UNDER = 26 + FLOOR - 0.09;
const ROOT = { x: AXIS_X - 0.04, z: gapZ(0) };
/** Falls slower than life, like the rest of the pour, or it would only be a flicker. */
const G = 300;
/** Bars of the drip tray: where they are, and where their tops sit. */
const BAR0 = 27.2, BAR_STEP = 61.6 / 67, GRATE_Y = 10, SCALE_Y = 11.8, SCALE_HALF = 5.9;
/** Mouth of the beaker, from its base. Drops that leave inside it stay inside it. */
const GLASS = { r: -LIP.x, h: BEAKER.rim };

interface Jet { yaw: number; out: number; down: number; r: number; seed: number; from: number; spit: number }
const JETS: Jet[] = [
  { yaw: 0.42, out: 47, down: 27, r: 0.07, seed: 0, from: 0.14, spit: 0.25 },
  { yaw: 1.02, out: 36, down: 33, r: 0.045, seed: 4.7, from: 0.32, spit: 0.8 },
];

const h1 = (n: number) => {
  let x = Math.imul(n ^ (n >>> 15), 2246822519);
  x = Math.imul(x ^ (x >>> 13), 3266489917);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

const V = { x: 0, y: 0, z: 0 };
/** Velocity of what left the hole at shot second e. */
function leave(j: Jet, e: number, power: number) {
  const s = j.seed;
  const yaw = j.yaw + 0.1 * Math.sin(e * 5.3 + s) + 0.055 * Math.sin(e * 17 + s * 2) + 0.03 * Math.sin(e * 43 + s * 3);
  const k = power * (1 + 0.09 * Math.sin(e * 7.7 + s) + 0.06 * Math.sin(e * 29 + s));
  V.x = -Math.cos(yaw) * j.out * k;
  V.z = -Math.sin(yaw) * j.out * k;
  V.y = -j.down * (0.6 + 0.4 * k) * (1 + 0.13 * Math.sin(e * 11 + s * 1.7));
}
/** 1 running, 0 choked: a channel coughs as grounds shift in it. */
const cough = (j: Jet, e: number) => {
  const n = 0.5 + 0.25 * Math.sin(e * 6.1 + j.seed * 5) + 0.25 * Math.sin(e * 15.7 + j.seed * 3);
  return 1 - j.spit * (1 - smooth((n - 0.18) / 0.3));
};
/** Seconds to fall from the basket to height y. */
const fallTo = (y: number) => (V.y + Math.sqrt(V.y * V.y + 2 * G * (UNDER - y))) / G;
const onScale = (x: number, z: number) => Math.abs(x - AXIS_X) < SCALE_HALF && Math.abs(z) < SCALE_HALF;

/** When and at what height this velocity ends, and whether the glass catches it. */
const end = { t: 0, y: 0, caught: false };
function flight(rootX: number, rootZ: number, rim: number) {
  const tr = fallTo(rim);
  end.caught = Math.hypot(rootX + V.x * tr - AXIS_X, rootZ + V.z * tr) < GLASS.r;
  if (end.caught) {
    end.t = tr + 0.02;
    end.y = rim;
    return;
  }
  const ts = fallTo(SCALE_Y);
  end.y = onScale(rootX + V.x * ts, rootZ + V.z * ts) ? SCALE_Y : GRATE_Y;
  end.t = end.y === SCALE_Y ? ts : fallTo(GRATE_Y);
}

export const createRuin: PartFactory = (ctx) => {
  const { tier } = ctx;
  const high = tier === 'high';
  const w = workshop(tier);
  const group = new THREE.Group();

  const brew = w.own(new THREE.MeshPhysicalMaterial({ color: '#8a4a1c', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05 }));
  // Thin brew is lit from within, and against the dark bay that is what shows.
  brew.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * (.16 + .75 * pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.));`,
    );
  };
  const DARK = new THREE.Color('#6e3410'), PALE = new THREE.Color('#c98a48');

  /* ---- Needles ---- */
  const ROWS = high ? 110 : 60, COLS = high ? 7 : 5;
  const stride = COLS + 1, per = (ROWS + 1) * stride;
  const jetG = w.own(new THREE.BufferGeometry());
  const pos = new THREE.BufferAttribute(new Float32Array(per * JETS.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const nor = new THREE.BufferAttribute(new Float32Array(per * JETS.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  jetG.setAttribute('position', pos);
  jetG.setAttribute('normal', nor);
  {
    const idx: number[] = [];
    for (let j = 0; j < JETS.length; j++)
      for (let i = 0; i < ROWS; i++)
        for (let c = 0; c < COLS; c++) {
          const a = j * per + i * stride + c, b = a + stride;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    jetG.setIndex(idx);
  }
  const P = pos.array as Float32Array, N = nor.array as Float32Array;
  const needles = new THREE.Mesh(jetG, brew);
  needles.frustumCulled = false;
  needles.castShadow = true;
  group.add(needles);

  const d = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  const drawNeedles = (c: number, power: number, jet: number, rim: number) => {
    for (let n = 0; n < JETS.length; n++) {
      const j = JETS[n];
      const on = smooth((jet - j.from) / 0.2);
      leave(j, c, power);
      flight(ROOT.x, ROOT.z, rim);
      // Past here it is drops, not a stream.
      const reach = end.t * (n ? 0.62 : 0.8);
      for (let i = 0; i <= ROWS; i++) {
        const a = (i / ROWS) * reach, e = c - a;
        leave(j, e, power);
        const x = ROOT.x + V.x * a, y = UNDER + V.y * a - 0.5 * G * a * a, z = ROOT.z + V.z * a;
        d.set(V.x, V.y - G * a, V.z).normalize();
        side.set(d.z, 0, -d.x).normalize();
        up.crossVectors(side, d);
        const k = i / ROWS;
        // Ripples swell on the way out until they pinch the stream into beads.
        const swell = k * k * 1.5;
        const bead = 0.5 + 0.32 * Math.sin(e * 520 + j.seed) + 0.18 * Math.sin(e * 811 + j.seed);
        const neck = 1 + 0.9 * Math.exp(-a * 90);
        const r = j.r * on * neck * cough(j, e) * (0.75 + 0.25 * Math.sqrt(clamp01(jet))) * Math.max(0, 1 - swell * (1 - bead)) * (1 + swell * 0.5 * bead) * (1 - smooth((k - 0.9) / 0.1));
        for (let q = 0; q <= COLS; q++) {
          const t = (q / COLS) * Math.PI * 2, u = Math.cos(t), v = Math.sin(t);
          const o = (n * per + i * stride + q) * 3;
          N[o] = side.x * u + up.x * v;
          N[o + 1] = side.y * u + up.y * v;
          N[o + 2] = side.z * u + up.z * v;
          P[o] = x + N[o] * r;
          P[o + 1] = y + N[o + 1] * r;
          P[o + 2] = z + N[o + 2] * r;
        }
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  };

  /* ---- Droplets: torn off the needles, spat out on their own, bouncing where they land ---- */
  const DROPS = high ? 340 : 150;
  const LIFE = 0.44, HOP = 0.13;
  const drops = w.own(new THREE.InstancedMesh(w.geo(new THREE.SphereGeometry(1, high ? 8 : 6, high ? 6 : 4)), brew, DROPS));
  drops.frustumCulled = false;
  group.add(drops);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), A = new THREE.Vector3(), S = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);

  const drawDrops = (c: number, power: number, jet: number, rim: number) => {
    let n = 0;
    for (let i = 0; i < DROPS; i++) {
      const x = c / LIFE + h1(i * 5 + 11);
      const cyc = Math.floor(x), a = (x - cyc) * LIFE, e = c - a;
      const seed = i * 6151 + cyc * 389;
      const r1 = h1(seed), r2 = h1(seed + 1), r3 = h1(seed + 2), r4 = h1(seed + 3), r5 = h1(seed + 4), r6 = h1(seed + 5);
      const loose = r2 > 0.86;
      const j = JETS[r2 < 0.6 ? 0 : 1];
      if (e < 0 || r1 > (0.06 + 0.94 * smooth(jet / 0.75)) * (loose ? 1 : cough(j, e))) continue;
      leave(j, e, power);
      // Most ride with the needle and drift off it; the loose ones go where they like.
      const wide = loose ? 17 : 1.2 + 5 * r3 * r3;
      V.x += (r4 - 0.5) * wide;
      V.y += (r5 - 0.5) * wide;
      V.z += (r6 - 0.5) * wide;
      if (loose) V.x *= 0.45 + r3 * 0.6;
      flight(ROOT.x, ROOT.z, rim);
      let size = (0.022 + 0.05 * r3 * r6) * (loose ? 0.8 : 1);
      const age = a - end.t;
      if (age < 0) {
        const k = a / end.t;
        if (!loose) size *= smooth((k - 0.1 - 0.3 * r5) / 0.2);
        A.set(ROOT.x + V.x * a, UNDER + V.y * a - 0.5 * G * a * a, ROOT.z + V.z * a);
        d.set(V.x, V.y - G * a, V.z).normalize();
        S.set(size, size * (1.25 + r4 * 0.9), size);
      } else {
        if (end.caught || age > HOP) continue;
        const b = r4 * Math.PI * 2, out = 5 + 14 * r5, lift = 12 + 13 * r6;
        A.set(
          ROOT.x + V.x * end.t + Math.cos(b) * out * age, end.y + Math.max(0, lift * age - 0.5 * G * age * age), ROOT.z + V.z * end.t + Math.sin(b) * out * age,
        );
        d.copy(Y);
        S.setScalar(size * 0.6 * (1 - smooth(age / HOP)));
      }
      drops.setMatrixAt(n++, M.compose(A, Q.setFromUnitVectors(Y, d), S));
    }
    drops.count = n;
    drops.instanceMatrix.needsUpdate = true;
  };

  /* ---- What stays behind ---- */
  const SPOTS = high ? 300 : 150;
  const wet = w.own(new THREE.MeshPhysicalMaterial({ color: '#34160a', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 }));
  const spots = w.own(new THREE.InstancedMesh(w.geo(new THREE.SphereGeometry(1, high ? 10 : 7, 4, 0, Math.PI * 2, 0, Math.PI / 2)), wet, SPOTS));
  spots.frustumCulled = false;
  spots.receiveShadow = true;
  group.add(spots);
  const spotAt: { x: number; y: number; z: number; r: number; long: number; at: number }[] = [];
  {
    const r = ctx.rng('ruin-spots');
    let guard = 0;
    while (spotAt.length < SPOTS && guard++ < SPOTS * 6) {
      const j = JETS[r() < 0.66 ? 0 : 1];
      leave(j, r() * 40, powerOf(0.25 + 0.55 * Math.sqrt(r())));
      const wide = 2 + 16 * r() ** 2;
      V.x += (r() - 0.5) * wide;
      V.y += (r() - 0.5) * wide;
      V.z += (r() - 0.5) * wide;
      flight(ROOT.x, ROOT.z, 11.8 + GLASS.h);
      if (end.caught) continue;
      let x = ROOT.x + V.x * end.t;
      const z = ROOT.z + V.z * end.t;
      let size = 0.055 + 0.17 * r() ** 2;
      const bar = end.y === GRATE_Y;
      if (bar) {
        // Only what hits a bar stays in sight, so put it on the nearest one.
        x = BAR0 + Math.round((x - BAR0) / BAR_STEP) * BAR_STEP + (r() - 0.5) * 0.18;
        size = Math.min(size, 0.17);
        if (z < -13 || z > 8.4) continue;
      }
      spotAt.push({ x, y: end.y - (bar ? 0.012 : 0.004), z, r: size, long: bar ? 1 + r() * 0.9 : 0.85 + r() * 0.3, at: r() * 0.95 });
    }
  }
  const drawSpots = (soak: number) => {
    let n = 0;
    for (const s of spotAt) {
      const k = smooth((soak - s.at) / 0.03);
      if (k <= 0) continue;
      spots.setMatrixAt(n++, M.makeScale(s.r * k, s.r * 0.34 * k, s.r * s.long * k).setPosition(s.x, s.y, s.z));
    }
    spots.count = n;
    spots.instanceMatrix.needsUpdate = true;
  };

  const anchor = new THREE.Object3D();
  leave({ ...JETS[0], seed: 0 }, 0, powerOf(0.7));
  anchor.position.set(ROOT.x + V.x * 0.05, UNDER + V.y * 0.05 - 0.5 * G * 0.0025, ROOT.z + V.z * 0.05);
  group.add(anchor);

  return {
    group,
    anchors: { jet: anchor },
    update(f: Readonly<FrameState>) {
      const soak = clamp01((f.yieldG * f.channel) / 26);
      spots.visible = soak > 0.001;
      if (spots.visible) drawSpots(soak);
      const live = f.jet > 0.004;
      needles.visible = live && f.jet > JETS[0].from;
      drops.visible = live;
      if (!live) return;
      // The shot clock stops with the pump, but what is in the air keeps falling.
      const c = f.shotSec + Math.max(0, f.pourT - SHOT.stop);
      const power = powerOf(f.jet);
      const rim = f.beaker.pos.y + GLASS.h;
      brew.color.lerpColors(DARK, PALE, clamp01(f.blond));
      if (needles.visible) drawNeedles(c, power, f.jet, rim);
      drawDrops(c, power, f.jet, rim);
    },
    dispose: w.dispose,
  };
};

/** Speed at the hole for a given jet, 1 at full bore. */
function powerOf(jet: number) {
  return lerp(0.34, 1, Math.sqrt(clamp01(jet / 0.8)));
}
