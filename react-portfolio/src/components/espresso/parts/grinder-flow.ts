import * as THREE from 'three';
import type { FrameState, PartContext } from '../types';
import { BASKET_R, FLOOR, clamp01, lerp, smooth } from '../timeline';
import { beanMaterial, crumb, shatter } from './beans-shape';
import { COUNT, LEAD, getBeanSim } from './beans-sim';
import { AXIS_X, BURR_EXIT, CHUTE_EXIT, coneR, funnelR, wallR } from './grinder-profile';

/*
 * What happens to a bean: it cracks into six pieces that still fit together,
 * the pieces are dragged down a narrowing gap and worn away, grit fills in
 * around them, and powder drops through the funnel onto the heap. Grit and
 * powder are slots on a short loop: each cycle reseeds from (slot, cycle), so
 * any moment can be drawn without knowing the one before.
 */

const PIECES = 6;
const CRUSH = LEAD + 0.08;

/** What each setting does to the pieces: how big, how many, how much they cling together. */
const GRINDS = {
  coarse: { grit: 1.9, dust: 2.7, share: 0.4, cling: 0, crumb: 1, veil: 0.45 },
  right: { grit: 1, dust: 1, share: 1, cling: 0.93, crumb: 2.6, veil: 1 },
  fine: { grit: 0.78, dust: 0.72, share: 1, cling: 0.86, crumb: 6, veil: 1.9 },
};

const h1 = (n: number) => {
  let x = Math.imul(n ^ (n >>> 15), 2246822519);
  x = Math.imul(x ^ (x >>> 13), 3266489917);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

export async function createFlow(ctx: PartContext) {
  const { tier } = ctx;
  const high = tier === 'high';
  const sim = await getBeanSim(ctx);
  const rng = ctx.rng('flow');
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
    const o = keep(new THREE.InstancedMesh(keep(g), m, n));
    o.frustumCulled = false;
    o.castShadow = o.receiveShadow = true;
    o.count = 0;
    group.add(o);
    return o;
  };

  const beanM = keep(beanMaterial(tier, false));
  const shards = shatter(PIECES, rng, high ? 3 : 2);
  const pieces = shards.map((s) => inst(s.geo, beanM, 40));

  const gritN = high ? 620 : 280;
  const grit = [0, 1].map(() => inst(crumb(rng, 7), beanM, gritN));

  const dustM = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, envMapIntensity: 0.7 }));
  // Between the grains you can pick out hangs a veil of finer ones: speckle
  // sliding down thin shells at the speed the grains fall.
  const veilU = { uT: { value: 0 }, uRate: { value: 0 }, uFine: { value: 1 } };
  let grade = GRINDS.right;
  const veil = (path: [number, number][], from: number, len: number, density: number, speed: number, radius: number) => {
    const g = keep(new THREE.LatheGeometry(path.map(([x, y]) => new THREE.Vector2(x, y)), 48, from, len));
    const m = keep(new THREE.MeshStandardMaterial({ color: '#4b3123', roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.7 }));
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, veilU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vV;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvV = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vV; uniform float uT, uRate, uFine;
          vec3 vh(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q += dot(q, q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
          float specks(vec2 p, float keep_, out float tone){
            vec2 c = floor(p); vec3 h = vh(mod(c, 4096.)); tone = h.z;
            float r = length(p-c-.5-(h.xy-.5)*.5);
            return step(h.x*.6+h.y*.4, keep_)*step(r, .22+.24*h.z);
          }`)
        .replace('#include <map_fragment>', `
          float ang = atan(vV.z, vV.x);
          float down = -vV.y + 50. - uT*${speed.toFixed(1)};
          float gust = .7 + .3*sin(down*1.7 + 3.*sin(ang*3. + down*.6));
          float k = uRate*gust*${density.toFixed(2)};
          float t1, t2;
          const float r0 = ${radius.toFixed(2)};
          float a = specks(vec2(ang*r0*30., down*26.)*uFine, k, t1);
          float b = specks(vec2(ang*r0*47.+9., down*39.+.31*uT)*uFine, k, t2);
          if (max(a, b) < .5) discard;
          diffuseColor.rgb *= .5 + .95*(a > .5 ? t1 : t2);`);
    };
    m.customProgramCacheKey = () => `veil-${density}-${speed}-${radius}`;
    const o = new THREE.Mesh(g, m);
    o.position.x = AXIS_X;
    group.add(o);
  };
  const H = Math.PI / 2;
  veil([[2.63, 27.02], [2.6, 25.85], [2.05, 25.2]], H, Math.PI, 0.7, 13, 2.5);
  veil([[2.5, 27], [2.42, 25.75], [1.6, 24.8]], H, Math.PI, 0.45, 15, 2.2);
  veil([[2.95, 26.12], [2.0, 25], [1.02, 23.82], [0.93, 23.3]], H, Math.PI, 0.95, 11, 2);
  veil([[0.62, 21.6], [0.5, 20.6], [0.5, 19], [0.62, 16.6]], 0, Math.PI * 2, 0.62, 36, 0.55);
  veil([[0.36, 21.6], [0.3, 20.6], [0.32, 19], [0.4, 16.6]], 0, Math.PI * 2, 0.85, 38, 0.33);

  const dustN = high ? 6000 : 2400;
  const dustG = new THREE.OctahedronGeometry(1, 0);
  const dp = dustG.attributes.position;
  for (let i = 0; i < dp.count; i++) {
    const k = 0.75 + 0.5 * h1(Math.round((dp.getX(i) * 3 + dp.getY(i) * 5 + dp.getZ(i) * 7) * 100));
    dp.setXYZ(i, dp.getX(i) * k, dp.getY(i) * k, dp.getZ(i) * k);
  }
  dustG.computeVertexNormals();
  const dust = inst(dustG, dustM, dustN);
  dust.castShadow = false;
  const c = new THREE.Color(), base = new THREE.Color('#4f3324');
  for (let i = 0; i < dustN; i++) dust.setColorAt(i, c.copy(base).multiplyScalar(0.55 + rng() * 0.75));
  for (const g of grit) for (let i = 0; i < gritN; i++) g.setColorAt(i, c.setScalar(0.65 + rng() * 0.6));

  // Beans in the order they crack, so each frame only visits the few that are breaking.
  const order = Array.from({ length: COUNT }, (_, i) => i).sort((a, b) => sim.crushT[a] - sim.crushT[b]);

  const p = new THREE.Vector3(), s = new THREE.Vector3(), ax = new THREE.Vector3();
  const q = new THREE.Quaternion(), qs = new THREE.Quaternion();
  const m = new THREE.Matrix4();

  const crack = (t: number) => {
    let n = 0;
    for (const i of order) {
      const a = (t - sim.crushT[i]) / CRUSH;
      if (a < 0) break;
      if (a >= 1.25 || n >= 40) continue;
      const o = i * 7;
      const P = sim.crushP;
      for (let k = 0; k < PIECES; k++) {
        const r1 = h1(i * 97 + k * 13 + 1), r2 = h1(i * 57 + k * 31 + 2), r3 = h1(i * 11 + k * 71 + 3);
        const b = clamp01(a * (0.85 + r1 * 0.5));
        q.set(P[o + 3], P[o + 4], P[o + 5], P[o + 6]);
        p.copy(shards[k].at).multiplyScalar(sim.scale[i] * (1 + 0.9 * smooth(b * 3))).applyQuaternion(q);
        p.x += P[o] - AXIS_X;
        p.y += P[o + 1];
        p.z += P[o + 2];
        const y = lerp(p.y, BURR_EXIT + 0.05, 0.3 * b + 0.7 * b * b);
        let r = Math.hypot(p.x, p.z);
        const lo = coneR(y), hi = Math.max(lo + 0.03, wallR(y));
        const gap = hi - lo;
        const size = Math.min(1, (gap * 1.05) / 0.5) * sim.scale[i];
        const pad = Math.min(gap * 0.5, 0.2 * size);
        r = Math.min(hi - pad, Math.max(lo + pad, r));
        const phi = Math.atan2(-p.z, p.x) + (r2 - 0.35) * 0.5 * b;
        p.set(Math.cos(phi) * r + AXIS_X, y, Math.min(0.32, -Math.sin(phi) * r));
        ax.set(r1 - 0.5, r2 - 0.5, r3 - 0.5).normalize();
        q.premultiply(qs.setFromAxisAngle(ax, b * (2 + 5 * r3)));
        const gone = b >= 1 ? 0 : size;
        pieces[k].setMatrixAt(n, m.compose(p, q, s.setScalar(gone)));
      }
      n++;
    }
    for (const o of pieces) {
      o.count = n;
      o.instanceMatrix.needsUpdate = true;
    }
  };

  const grind = (t: number) => {
    const LIFE = 0.5;
    for (let v = 0; v < 2; v++) {
      const g = grit[v];
      let n = 0;
      for (let i = 0; i < gritN; i++) {
        const x = t / LIFE + h1(i * 7 + v * 5003);
        const cyc = Math.floor(x), a = x - cyc;
        const seed = (i + v * 5003) * 4099 + cyc * 131;
        const r1 = h1(seed), r2 = h1(seed + 1), r3 = h1(seed + 2), r4 = h1(seed + 3), r5 = h1(seed + 4);
        if (sim.rate(t - a * LIFE + 0.5) < r1) continue;
        // Most of it where the section can show it, the rest round the back.
        const phi = (r2 < 0.5 ? 0 : Math.PI) + (r3 * r3 * 1.5 - 0.08) * (r2 < 0.5 ? 1 : -1);
        const y = lerp(30.3 - r4 * r4 * 2.6, BURR_EXIT, 0.35 * a + 0.65 * a * a);
        const lo = coneR(y), gap = Math.max(0.05, wallR(y) - lo);
        const size = Math.min((0.05 + 0.075 * r5) * grade.grit, gap * 0.42 + Math.max(0, grade.grit - 1) * 0.045) * smooth(a * 6);
        const r = lo + size * 0.8 + (gap - size * 1.6) * h1(seed + 5);
        p.set(AXIS_X + Math.cos(phi) * r, y, -Math.sin(phi) * r);
        ax.set(r2 - 0.5, r3 - 0.5, r4 - 0.5).normalize();
        q.setFromAxisAngle(ax, r5 * 6 + a * 5);
        g.setMatrixAt(n++, m.compose(p, q, s.set(size, size * (0.6 + 0.5 * r3), size * (0.7 + 0.4 * r4))));
      }
      g.count = n;
      g.instanceMatrix.needsUpdate = true;
    }
  };

  const pour = (f: Readonly<FrameState>) => {
    const { t } = f;
    const LIFE = 0.42, G = 130, V0 = 9;
    const pf = f.portafilter.pos;
    let n = 0;
    for (let i = 0; i < dustN; i++) {
      const x = t / LIFE + h1(i * 3 + 77);
      const cyc = Math.floor(x), a = (x - cyc) * LIFE;
      const seed = i * 7919 + cyc * 263;
      const r1 = h1(seed), r2 = h1(seed + 1), r3 = h1(seed + 2), r4 = h1(seed + 3), r5 = h1(seed + 4);
      // Grounds leave in little gusts, never as a steady hose.
      const gust = 0.72 + 0.28 * Math.sin((t - a) * 23 + 4 * Math.sin((t - a) * 5.3));
      if (sim.rate(t - a + 0.02) * gust * grade.share < r1) continue;
      const y = BURR_EXIT - V0 * (0.8 + 0.4 * r4) * a - 0.5 * G * a * a * (0.92 + 0.16 * r3);
      const phi = r2 * Math.PI * 1.06 - 0.09;
      let px: number, pz: number;
      const w = 0.62 + 0.38 * Math.sqrt(r5);
      if (y > CHUTE_EXIT) {
        const r = Math.min(2.63, funnelR(y) - 0.05) * (y > 26 ? 0.985 + 0.015 * r5 : w);
        px = Math.cos(phi) * r;
        pz = -Math.sin(phi) * r;
      } else {
        // Clear of the chute the stream closes up, then loosens as it falls.
        const d = CHUTE_EXIT - y;
        const r = 0.72 * Math.sqrt(r5) * (0.8 + 0.05 * d) + d * d * 0.012 * r3;
        const phi2 = r2 * Math.PI * 2;
        const k = smooth(d / 1.2);
        px = lerp(Math.cos(phi) * w * 0.9, Math.cos(phi2) * r, k);
        pz = lerp(-Math.sin(phi) * w * 0.9, Math.sin(phi2) * r, k);
      }
      const lx = AXIS_X + px - pf.x, lz = pz - pf.z;
      const e = Math.min(1, (lx * lx + lz * lz) / (BASKET_R * BASKET_R));
      const top = pf.y + FLOOR + f.bed.height + f.bed.mound * (0.5 * (1 - e) * (1 - e) + 0.5 * (1 - Math.sqrt(e + 0.02)) + 0.06 * (1 - e));
      if (y < top) continue;
      p.set(AXIS_X + px, y, pz);
      q.set(r2 - 0.5, r3 - 0.5, r4 - 0.5, r5 - 0.5).normalize();
      // A few grounds cling together into soft crumbs once they are out.
      const big = r4 > grade.cling && grade.cling ? grade.crumb : 1.15;
      s.setScalar((0.016 + 0.024 * r3 * r3) * grade.dust * lerp(1, big, clamp01((CHUTE_EXIT + 1 - y) / 2)));
      dust.setMatrixAt(n++, m.compose(p, q, s));
    }
    dust.count = n;
    dust.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    update(f: Readonly<FrameState>) {
      group.visible = f.t > 15.5 && f.t < 24.2;
      if (!group.visible) return;
      grade = GRINDS[f.grind];
      veilU.uFine.value = grade.veil;
      crack(f.t);
      grind(f.t);
      pour(f);
      veilU.uT.value = f.t;
      veilU.uRate.value = sim.rate(f.t);
    },
    dispose: () => trash.forEach((x) => x.dispose()),
  };
}
