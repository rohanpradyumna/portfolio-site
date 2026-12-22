import type * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Part, PartContext } from '../types';
import { FLOOR, RIM_Y, applyPose, lerp, smooth } from '../timeline';
import { seeded, tileNoise } from '../noise';

/*
 * The coffee bed. One height function, bedH(), written in GLSL and driven only
 * by FrameState, shapes everything: the surface, the granules riding on it and
 * the top edge of the section face. Normals come from the same function per
 * pixel, so lumps and furrows light correctly at any zoom.
 */

const R = 2.88;
/** Square domain, in cm, that the lump and rake maps cover. */
const DOM = 6;
const RAKE_N = 160;
const RAKE_FROM = 27.05;
const RAKE_TO = 32.6;
const RAKE_DT = 0.008;
const TRAIL = 1.9;
/** Grams of coffee per re-seeding of the growing heap. Lands exactly mid-phase at 18 g. */
const PHASE = 16.5 / 18;

/** Where the eight needles cross the surface, relative to the tool centre. */
const NEEDLES: [number, number][] = [
  ...Array.from({ length: 5 }, (_, i): [number, number] => [Math.cos((i / 5) * 6.28319) * 0.48, Math.sin((i / 5) * 6.28319) * 0.48]),
  ...Array.from({ length: 3 }, (_, i): [number, number] => [Math.cos(((i + 0.5) / 3) * 6.28319) * 0.2, Math.sin(((i + 0.5) / 3) * 6.28319) * 0.2]),
];

/** Where the gap runs through the section, as z by height above the floor. */
export const GAP_Z = -1.12;
export const gapZ = (y: number) => GAP_Z + 0.15 * Math.sin(y * 3.3 + 0.5) + 0.06 * Math.sin(y * 8.1 + 2) + 0.025 * Math.sin(y * 17 + 1);
/** How far the rest of the bed trails the gap, by distance from it. Mirrored in the section shader. */
const behind = (away: number) => 0.25 + 1.05 * smooth((away - 0.25) / 2.75);

/** Grain size, lumpiness and tooth of each grind, relative to the right one. */
const GRINDS = {
  coarse: { size: 2.5, granule: 2.1, lump: 0.4, clump: 0.42, tooth: 1.7 },
  right: { size: 1, granule: 1, lump: 1, clump: 1, tooth: 1 },
  fine: { size: 0.5, granule: 0.5, lump: 1.25, clump: 1.4, tooth: 0.6 },
};

const BED_GLSL = /* glsl */ `
  uniform sampler2D uLumpT, uRakeT;
  uniform float uStir, uRaw, uLump, uCeil, uGr, uTooth;
  uniform float uT, uHeight, uMound, uClump, uLevel, uCompress, uPolish, uWet, uG, uFlow, uBlond, uCut;
  const float BR = ${R.toFixed(3)};

  // The heap is re-seeded as it grows, cross-fading two noise offsets, so it
  // looks buried by new grounds instead of inflated.
  float lumpAt(vec2 p) {
    float a = uG * ${PHASE.toFixed(6)};
    float b = a + .5;
    float wa = 1. - abs(2. * fract(a) - 1.);
    vec2 oa = fract(sin(floor(a) * vec2(12.9, 78.2)) * 437.5), ob = fract(sin((floor(b) + 31.) * vec2(12.9, 78.2)) * 437.5);
    return mix(texture2D(uLumpT, p / ${DOM.toFixed(1)} + ob).r, texture2D(uLumpT, p / ${DOM.toFixed(1)} + oa).r, wa);
  }
  vec2 rakeAt(vec2 p) { return texture2D(uRakeT, p / ${DOM.toFixed(1)} + .5).rg; }
  /** How lumpy the bed still is here: needles break clumps where they pass. */
  float clumpAt(float tSwept) {
    float here = 1. - smoothstep(tSwept - .1, tSwept + .45, uT);
    return mix(uRaw, max(here * smoothstep(0., .12, uClump), .3 * uClump), uStir);
  }
  float bedH(vec2 p) {
    float q = min(dot(p, p) / (BR * BR), 1.);
    float dome = .5 * (1. - q) * (1. - q) + .5 * (1. - sqrt(q + .02)) + .06 * (1. - q);
    float early = 1. - smoothstep(0., .55, uHeight);
    float h = uHeight + uMound * dome - early * .3 * sqrt(q);
    float thick = smoothstep(0., .9, uHeight + uMound);
    vec2 rk = rakeAt(p);
    h += (lumpAt(p) - .42) * .66 * clumpAt(rk.y) * thick * uLump;
    float uneven = clamp((1. - uLevel) / .4, 0., 1.);
    h += (texture2D(uLumpT, p / ${DOM.toFixed(1)}).g - .5) * .3 * uneven * thick;
    h += rk.x * uneven * uStir;
    // Nothing pokes up through whatever is pressing down on it.
    return min(h, uCeil);
  }
`;

export function createPuck(ctx: PartContext): Part {
  const { THREE, tier } = ctx;
  const hi = tier === 'high';
  const trash: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (trash.push(x), x);

  const group = new THREE.Group();
  const root = new THREE.Group();
  const bedG = new THREE.Group();
  bedG.position.y = FLOOR;
  root.add(bedG);
  group.add(root);

  /* ---- Maps -------------------------------------------------------------------- */

  // Packed particles: a weighted Voronoi of domes. rg normal, b height, a tone per grain.
  const GN = 512;
  const CELLS = 44;
  const gr = seeded('puck-grain');
  const cell = new Float32Array(CELLS * CELLS * 4);
  for (let i = 0; i < CELLS * CELLS; i++) {
    cell[i * 4] = gr();
    cell[i * 4 + 1] = gr();
    cell[i * 4 + 2] = 0.55 + gr() * gr() * 0.75;
    cell[i * 4 + 3] = gr();
  }
  const gh = new Float32Array(GN * GN);
  const gt = new Float32Array(GN * GN);
  for (let y = 0; y < GN; y++) {
    for (let x = 0; x < GN; x++) {
      const u = (x / GN) * CELLS, v = (y / GN) * CELLS;
      const cx = Math.floor(u), cy = Math.floor(v);
      let best = 9, tone = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = (((cy + j + CELLS) % CELLS) * CELLS + ((cx + i + CELLS) % CELLS)) * 4;
          const dx = cx + i + cell[k] - u, dy = cy + j + cell[k + 1] - v;
          const d = (dx * dx + dy * dy) / (cell[k + 2] * cell[k + 2]);
          if (d < best) {
            best = d;
            tone = cell[k + 3];
          }
        }
      }
      gh[y * GN + x] = Math.sqrt(Math.max(0, 1 - best * 0.8));
      gt[y * GN + x] = tone;
    }
  }
  const grainD = new Uint8Array(GN * GN * 4);
  const wrap = (n: number) => (n + GN) % GN;
  for (let y = 0; y < GN; y++) {
    for (let x = 0; x < GN; x++) {
      const i = y * GN + x;
      const dx = (gh[y * GN + wrap(x - 1)] - gh[y * GN + wrap(x + 1)]) * 1.6;
      const dy = (gh[wrap(y - 1) * GN + x] - gh[wrap(y + 1) * GN + x]) * 1.6;
      const l = Math.hypot(dx, dy, 1);
      grainD[i * 4] = ((dx / l) * 0.5 + 0.5) * 255;
      grainD[i * 4 + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      grainD[i * 4 + 2] = gh[i] * 255;
      grainD[i * 4 + 3] = gt[i] * 255;
    }
  }
  const grainT = keep(new THREE.DataTexture(grainD, GN, GN));
  grainT.wrapS = grainT.wrapT = THREE.RepeatWrapping;
  grainT.magFilter = THREE.LinearFilter;
  grainT.minFilter = THREE.LinearMipmapLinearFilter;
  grainT.generateMipmaps = true;
  grainT.anisotropy = 8;
  grainT.needsUpdate = true;

  // Half floats: eight-bit heights would show as terraces once lit.
  const half = THREE.DataUtils.toHalfFloat;
  const halfMap = (n: number, data: Uint16Array, repeat: boolean) => {
    const t = keep(new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType));
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };

  // r lumps, g slow undulation, b mid noise, a streak noise.
  const LN = 256;
  const lumpD = new Uint16Array(LN * LN * 4);
  {
    const n4 = tileNoise('puck-a', 5), n9 = tileNoise('puck-b', 11), n20 = tileNoise('puck-c', 23), n48 = tileNoise('puck-d', 48);
    const st = tileNoise('puck-e', 40, 6);
    const C = 9;
    const lr = seeded('puck-lumps');
    const pts = Array.from({ length: C * C }, () => [lr(), lr(), 0.55 + lr() * 0.6, lr()]);
    for (let y = 0; y < LN; y++) {
      for (let x = 0; x < LN; x++) {
        const u = x / LN, v = y / LN;
        const wu = u * C + (n20(u * 23, v * 23) - 0.5) * 0.45, wv = v * C + (n20(v * 23, u * 23) - 0.5) * 0.45;
        const cx = Math.floor(wu), cy = Math.floor(wv);
        let top = 0;
        for (let j = -1; j <= 1; j++) {
          for (let i = -1; i <= 1; i++) {
            const q = pts[((cy + j + C) % C) * C + ((cx + i + C) % C)];
            const d = Math.hypot(cx + i + q[0] - wu, cy + j + q[1] - wv) / q[2];
            if (d < 1) top = Math.max(top, Math.sqrt(1 - d * d) * (0.45 + q[3] * 0.55));
          }
        }
        const lump = top * 0.66 + n9(u * 11, v * 11) * 0.16 + n20(u * 23, v * 23) * 0.12 + n48(u * 48, v * 48) * 0.09;
        const i = (y * LN + x) * 4;
        lumpD[i] = half(lump);
        lumpD[i + 1] = half(n4(u * 5, v * 5) * 0.7 + n9(u * 11, v * 11) * 0.3);
        lumpD[i + 2] = half(n9(v * 11, u * 11) * 0.5 + n20(u * 23, v * 23) * 0.33 + n48(u * 48, v * 48) * 0.17);
        lumpD[i + 3] = half(st(u * 40, v * 6));
      }
    }
  }
  const lumpT = halfMap(LN, lumpD, true);

  // Hairline cracks a skipped stir leaves in a bed that looks flat. The longest
  // one crosses the section where the water will find its way down.
  const CN = 384;
  const crackD = new Uint8Array(CN * CN);
  {
    const cr = seeded('puck-cracks');
    const line = (x: number, z: number, dir: number, len: number, wide: number, fork: number) => {
      const step = 0.05, n = Math.round(len / step);
      let a = dir;
      for (let s = 0; s < n; s++) {
        if (s % 4 === 0) a = dir + (cr() - 0.5) * 1.9;
        x += Math.cos(a) * step;
        z += Math.sin(a) * step;
        const k = s / n;
        const w = wide * Math.pow(1 - k, 0.7) * (0.7 + cr() * 0.5);
        const cx = ((x + DOM / 2) / DOM) * CN, cz = ((z + DOM / 2) / DOM) * CN;
        const rad = Math.ceil((w * 2.2 * CN) / DOM) + 1;
        for (let j = Math.floor(cz) - rad; j <= cz + rad; j++) {
          for (let i = Math.floor(cx) - rad; i <= cx + rad; i++) {
            if (i < 0 || j < 0 || i >= CN || j >= CN) continue;
            const d = (Math.hypot(i - cx, j - cz) * DOM) / CN;
            const v = 255 * smooth(1.6 - d / w) * (0.35 + 0.65 * Math.min(1, (1 - k) * 2.5));
            if (v > crackD[j * CN + i]) crackD[j * CN + i] = v;
          }
        }
        if (fork && cr() < 0.035) line(x, z, dir + (cr() < 0.5 ? 0.9 : -0.9), len * 0.4 * (1 - k), w * 0.7, 0);
      }
    };
    line(0, GAP_Z, 0.35, 1.7, 0.042, 1);
    line(0, GAP_Z, 3.6, 1.5, 0.042, 1);
    line(-1.5, 1.2, -0.5, 1.4, 0.03, 1);
    line(1.6, 0.9, 1.9, 0.9, 0.026, 0);
  }
  const crackT = keep(new THREE.DataTexture(crackD, CN, CN, THREE.RedFormat));
  crackT.magFilter = THREE.LinearFilter;
  crackT.minFilter = THREE.LinearMipmapLinearFilter;
  crackT.generateMipmaps = true;
  crackT.anisotropy = 8;
  crackT.needsUpdate = true;

  // The needles' path, tabulated once. Furrows and broken clumps are both read from it.
  const steps = Math.round((RAKE_TO - RAKE_FROM) / RAKE_DT);
  const px = new Float32Array(steps + 1), pz = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const p = ctx.sample(RAKE_FROM + i * RAKE_DT).wdt.pos;
    px[i] = p.x;
    pz[i] = p.z;
  }
  const TEX = DOM / RAKE_N;
  const toCell = (cm: number) => (cm + DOM / 2) / TEX - 0.5;

  /** Time at which the needles have crossed each spot often enough to break its clumps. */
  const swept = new Float32Array(RAKE_N * RAKE_N).fill(32);
  {
    const cov = new Float32Array(RAKE_N * RAKE_N);
    const rad = 0.24;
    const rc = Math.ceil(rad / TEX);
    for (let s = 1; s <= steps; s++) {
      const ds = Math.hypot(px[s] - px[s - 1], pz[s] - pz[s - 1]) + 0.004;
      for (const [ox, oz] of NEEDLES) {
        const cx = toCell(px[s] + ox), cz = toCell(pz[s] + oz);
        for (let j = Math.floor(cz) - rc; j <= cz + rc; j++) {
          for (let i = Math.floor(cx) - rc; i <= cx + rc; i++) {
            if (i < 0 || j < 0 || i >= RAKE_N || j >= RAKE_N) continue;
            const d = Math.hypot(i - cx, j - cz) * TEX;
            const k = j * RAKE_N + i;
            if (d > rad || cov[k] > 1) continue;
            cov[k] += (1 - (d * d) / (rad * rad)) * ds * 1.1;
            if (cov[k] > 1) swept[k] = RAKE_FROM + s * RAKE_DT;
          }
        }
      }
    }
    // Soften, so the edge of a cleared patch crumbles rather than steps.
    const tmp = new Float32Array(swept.length);
    for (let pass = 0; pass < 3; pass++) {
      tmp.set(swept);
      for (let j = 1; j < RAKE_N - 1; j++) {
        for (let i = 1; i < RAKE_N - 1; i++) {
          const k = j * RAKE_N + i;
          swept[k] = (tmp[k] * 2 + tmp[k - 1] + tmp[k + 1] + tmp[k - RAKE_N] + tmp[k + RAKE_N]) / 6;
        }
      }
    }
  }
  const sweptAt = (x: number, z: number) => {
    const c = (n: number) => Math.min(RAKE_N - 1, Math.max(0, Math.round(toCell(n))));
    return swept[c(z) * RAKE_N + c(x)];
  };

  const rakeD = new Uint16Array(RAKE_N * RAKE_N * 4);
  for (let i = 0; i < swept.length; i++) rakeD[i * 4 + 1] = half(swept[i]);
  const rakeT = halfMap(RAKE_N, rakeD, false);
  const trail = new Float32Array(RAKE_N * RAKE_N);
  const furrow = new Float32Array(RAKE_N * RAKE_N);
  const shifts = NEEDLES.map(([x, z]) => [Math.round(x / TEX), Math.round(z / TEX)]);
  const KR = 12;
  const g1x = new Float32Array(KR * 2 + 1), g2x = new Float32Array(KR * 2 + 1);
  const g1z = new Float32Array(KR * 2 + 1), g2z = new Float32Array(KR * 2 + 1);
  const S1 = 0.075, S2 = 0.17, DEPTH = 0.3;
  let raked = -1;

  /**
   * Furrows left by the last second or so of raking: a trough with the grounds
   * it displaced heaped either side. Redrawn from the path every time, so any
   * frame can be reached from any other. One needle's trail is drawn, then
   * stamped at all eight offsets.
   */
  const rake = (t: number) => {
    const te = Math.min(RAKE_TO, Math.max(RAKE_FROM, t));
    if (te === raked) return;
    raked = te;
    trail.fill(0);
    furrow.fill(0);
    const last = Math.min(steps, Math.ceil((te - RAKE_FROM) / RAKE_DT));
    const first = Math.max(1, Math.floor((te - TRAIL - RAKE_FROM) / RAKE_DT));
    const n1 = DEPTH / (S1 * 2.5066), n2 = (DEPTH * (S1 / S2)) / (S2 * 2.5066);
    for (let s = first; s <= last; s++) {
      const age = te - (RAKE_FROM + s * RAKE_DT);
      const part = Math.min(1, 1 + age / RAKE_DT);
      const ds = Math.hypot(px[s] - px[s - 1], pz[s] - pz[s - 1]) * part;
      if (ds <= 0) continue;
      const w = ds * Math.exp(-Math.max(0, age) / 1.2) * Math.max(0, 1 - age / TRAIL);
      const cx = toCell(px[s]), cz = toCell(pz[s]);
      const ix = Math.round(cx), iz = Math.round(cz);
      for (let k = -KR; k <= KR; k++) {
        const dx = (ix + k - cx) * TEX, dz = (iz + k - cz) * TEX;
        g1x[k + KR] = Math.exp((-dx * dx) / (2 * S1 * S1));
        g2x[k + KR] = Math.exp((-dx * dx) / (2 * S2 * S2));
        g1z[k + KR] = Math.exp((-dz * dz) / (2 * S1 * S1)) * n1 * w;
        g2z[k + KR] = Math.exp((-dz * dz) / (2 * S2 * S2)) * n2 * w;
      }
      for (let j = 0; j <= KR * 2; j++) {
        const row = iz + j - KR;
        if (row < 0 || row >= RAKE_N) continue;
        const a = g1z[j], b = g2z[j];
        for (let i = 0; i <= KR * 2; i++) {
          const col = ix + i - KR;
          if (col >= 0 && col < RAKE_N) trail[row * RAKE_N + col] += g2x[i] * b - g1x[i] * a;
        }
      }
    }
    for (const [sx, sz] of shifts) {
      const j0 = Math.max(0, sz), j1 = Math.min(RAKE_N, RAKE_N + sz);
      const i0 = Math.max(0, sx), i1 = Math.min(RAKE_N, RAKE_N + sx);
      for (let j = j0; j < j1; j++) {
        const to = j * RAKE_N, from = (j - sz) * RAKE_N - sx;
        for (let i = i0; i < i1; i++) furrow[to + i] += trail[from + i];
      }
    }
    for (let i = 0; i < furrow.length; i++) rakeD[i * 4] = half(0.34 * Math.tanh(furrow[i] / 0.34));
    rakeT.needsUpdate = true;
  };

  /* ---- Shared uniforms and shading ------------------------------------------------ */

  const srgb = (hex: string) => ({ value: new THREE.Color(hex) });
  const U = {
    uLumpT: { value: lumpT }, uRakeT: { value: rakeT }, uGrainT: { value: grainT },
    uCrackT: { value: crackT }, uCrack: { value: 0 }, uStir: { value: 1 }, uRaw: { value: 1 }, uLump: { value: 1 }, uCeil: { value: 1e3 }, uGr: { value: 1 }, uGranule: { value: 1 }, uTooth: { value: 1 },
    uFlowT: { value: 0 }, uCh: { value: 0 }, uHole: { value: 0 }, uErode: { value: 0 }, uLag: { value: 1 },
    uT: { value: 0 }, uHeight: { value: 0 }, uMound: { value: 0 }, uClump: { value: 1 }, uLevel: { value: 0 },
    uCompress: { value: 0 }, uPolish: { value: 0 }, uWet: { value: 0 }, uG: { value: 0 }, uFlow: { value: 0 }, uBlond: { value: 0 }, uCut: { value: 0 },
    cLoose: srgb('#574134'), cDeep: srgb('#271b15'), cFleck: srgb('#8a725c'), cPress: srgb('#27160f'),
    cDry: srgb('#846a56'), cWet: srgb('#23150e'), cAmber: srgb('#6f4c33'), cPale: srgb('#6a4d38'), cWash: srgb('#c29a6c'),
  };
  // Coffee and water are solid, so their cut face travels with the engine's plane as
  // it slides in. It lives in the locked position, where local x is world x.
  const CUT_AT = /* glsl */ `vec2 cutAt(float z) {
    float x = max(mix(-5., 0., uCut), -BR);
    return vec2(x, z * sqrt(max(0., 1. - x * x / (BR * BR))));
  }`;
  const COLOURS = 'uniform sampler2D uGrainT; uniform vec3 cLoose, cDeep, cFleck, cPress, cDry, cWet, cAmber, cPale, cWash;\n';

  type Patch = { vert?: [string, string][]; frag?: [string, string][]; head?: string; fhead?: string };
  const patch = (m: T.Material, p: Patch, key: string) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${BED_GLSL}\n${p.head ?? ''}`);
      for (const [a, b] of p.vert ?? []) sh.vertexShader = sh.vertexShader.replace(a, b);
      if (p.frag) {
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${BED_GLSL}\n${COLOURS}\n${p.fhead ?? ''}`);
        for (const [a, b] of p.frag) sh.fragmentShader = sh.fragmentShader.replace(a, b);
      }
    };
    m.customProgramCacheKey = () => `puck-${key}`;
    return m;
  };
  const clip = [ctx.planes.espresso];

  /* ---- Surface ----------------------------------------------------------------------- */

  const RINGS = hi ? 52 : 34, SEGS = hi ? 112 : 72;
  {
    const pos: number[] = [0, 0, 0];
    const idx: number[] = [];
    for (let i = 1; i <= RINGS + 1; i++) {
      // The last ring drops to the floor and becomes the side wall.
      const r = i > RINGS ? R : (i / RINGS) * R;
      for (let j = 0; j < SEGS; j++) {
        const a = (j / SEGS) * Math.PI * 2;
        pos.push(Math.cos(a) * r, i > RINGS ? -1 : 0, -Math.sin(a) * r);
        const k = (j + 1) % SEGS;
        if (i === 1) idx.push(0, 1 + j, 1 + k);
        else {
          const p = 1 + (i - 2) * SEGS, q = 1 + (i - 1) * SEGS;
          idx.push(p + j, q + j, p + k, p + k, q + j, q + k);
        }
      }
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    const m = keep(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 1, clippingPlanes: clip, ior: 1.7 }));
    patch(m, {
      head: 'varying vec2 vP;',
      vert: [['#include <begin_vertex>', 'vec3 transformed = position; vP = position.xz; transformed.y = position.y < -.5 ? 0. : bedH(position.xz);']],
      fhead: `varying vec2 vP; uniform mat3 normalMatrix; uniform sampler2D uCrackT; uniform float uCrack; vec4 gA; vec4 gB; float bLump; vec2 bRake; float bEdge;
        float crackAt(vec2 p) { return uCrack > 0. ? uCrack * texture2D(uCrackT, p / ${DOM.toFixed(1)} + .5).r : 0.; }`,
      frag: [
        ['#include <map_fragment>', /* glsl */ `
          gA = texture2D(uGrainT, vP * uGr / 2.);
          gB = texture2D(uGrainT, mat2(.8, .6, -.6, .8) * vP * uGr / 3.7 + .31);
          bLump = lumpAt(vP);
          bRake = rakeAt(vP);
          float cl = clumpAt(bRake.y);
          bEdge = smoothstep(BR, BR - .4, length(vP));
          float soft = 1. - uCompress;
          float tone = gA.a * .6 + gB.a * .4;
          vec3 loose = mix(cDeep, cLoose, .35 + .75 * tone);
          // Shade gathers between grains, under lumps and along the furrows.
          loose *= mix(.5, 1.08, smoothstep(.0, .75, gA.b * .55 + gB.b * .45));
          loose *= mix(1., mix(.5, 1.12, smoothstep(.12, .7, bLump)), cl);
          loose *= clamp(1. + bRake.x * 2.4 * clamp((1. - uLevel) / .4, 0., 1.) * uStir, .5, 1.18);
          loose = mix(loose, cFleck, step(.97, gA.a) * .5 * gA.b);
          vec3 press = cPress * (.72 + .5 * tone) * mix(mix(.78, .92, uPolish), 1.05, gA.b);
          press = mix(press, cFleck, step(.988, gA.a) * .14 * gA.b);
          vec3 bed = mix(loose, press, smoothstep(0., .8, uCompress));
          // Lumps pressed flat are still there: denser, darker patches with seams between them.
          bed *= mix(mix(.74, 1.16, smoothstep(.62, .2, bLump)), 1., max(uStir, 1. - uCrack));
          bed *= 1. - .8 * crackAt(vP);
          bed = mix(bed, cWet * (.8 + .4 * tone), smoothstep(0., .06, uWet));
          bed *= mix(.42, 1., bEdge);
          diffuseColor.rgb = bed;`],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(1., .74, uCompress), .45, uPolish) + (gA.a - .5) * .12 * uCompress;'],
        // Loose grounds have no sheen at all. Pressed and polished, they earn a little.
        ['#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          // Turned by the tamper, so the sheen gathers into a soft bow tie, as it does on lathe work.
          float bow = pow(abs(dot(vP / max(length(vP), .05), vec2(-.42, .907))), 4.) * smoothstep(.1, 1.4, length(vP));
          material.specularColor *= vec3(1., .83, .7) * mix(.12, mix(.35, .6 + 1.1 * bow, uPolish), uCompress);`],
        ['#include <normal_fragment_maps>', /* glsl */ `
          float e = .035;
          float h0 = bedH(vP);
          vec3 bn = vec3(h0 - bedH(vP + vec2(e, 0.)), e, h0 - bedH(vP + vec2(0., e))) / e;
          float gk = mix(1.05, mix(.42, .1, uPolish), uCompress) * uTooth;
          if (uCrack > 0.) bn.xz += vec2(crackAt(vP + vec2(.02, 0.)) - crackAt(vP - vec2(.02, 0.)), crackAt(vP + vec2(0., .02)) - crackAt(vP - vec2(0., .02))) * .9;
          bn.xz -= ((gA.xy - .5) * 1.25 + (gB.xy - .5) * 1.1) * gk;
          // The finishing spin leaves faint concentric marks that catch the light in arcs.
          float br = length(vP);
          float rings = texture2D(uGrainT, vec2(br * .9, atan(vP.y, vP.x) * .03)).r - .5;
          rings += texture2D(uGrainT, vec2(br * 2.3 + .4, atan(vP.y, vP.x) * .05)).r - .5;
          bn.xz += vP / max(br, .05) * rings * .3 * uPolish;
          normal = normalize(normalMatrix * normalize(bn));`],
      ],
    }, 'bed');
    const o = new THREE.Mesh(g, m);
    o.receiveShadow = true;
    o.frustumCulled = false;
    bedG.add(o);
  }

  /* ---- Granules ---------------------------------------------------------------------------- */

  const GRAINS = hi ? 3200 : 1400;
  const grains = (() => {
    const base = new THREE.OctahedronGeometry(1, 0);
    const p = base.attributes.position;
    // Knock the octahedron out of true so no two views of it match.
    const jit = seeded('puck-chip');
    const memo = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const id = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
      if (!memo.has(id)) memo.set(id, 0.65 + jit() * 0.55);
      const s = memo.get(id)!;
      p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
    }
    base.computeVertexNormals();
    const g = keep(new THREE.InstancedBufferGeometry());
    g.setAttribute('position', p);
    g.setAttribute('normal', base.attributes.normal);
    const r = seeded('puck-granules');
    const a = new Float32Array(GRAINS * 4), b = new Float32Array(GRAINS * 4);
    for (let i = 0; i < a.length; i++) {
      a[i] = r();
      b[i] = r();
    }
    g.setAttribute('sa', new THREE.InstancedBufferAttribute(a, 4));
    g.setAttribute('sb', new THREE.InstancedBufferAttribute(b, 4));
    g.instanceCount = GRAINS;
    const head = /* glsl */ `
      attribute vec4 sa, sb;
      uniform float uGranule;
      varying float vTone;
      mat3 spin;
      vec3 gPos; float gSize;
      void placeGrain() {
        float c = uG * .75 + sa.x;
        float cyc = floor(c), k = fract(c);
        vec2 h = fract(sin(vec2(cyc * 1.37 + sa.y * 91.7, cyc * 2.11 + sa.z * 73.3)) * vec2(4375.85, 2571.31));
        float r = sqrt(h.x) * (BR - .06), a = h.y * 6.28319;
        vec2 p = vec2(cos(a), sin(a)) * r;
        vec2 rk = rakeAt(p);
        float cl = clumpAt(rk.y);
        float buried = smoothstep(.55, 1., k) * (1. - smoothstep(16.8, 18., uG));
        gSize = mix(.018, .062, sb.x * sb.x * sb.x) * mix(.62, 1.2, cl) * mix(1., .7, smoothstep(.6, 1., uLevel));
        gSize *= uGranule * smoothstep(0., .4, uHeight + uMound) * step(.001, bedH(p)) * (1. - smoothstep(0., .75, uCompress));
        gPos = vec3(p.x, bedH(p) + gSize * mix(.45, -1.2, buried), p.y);
        vec3 ax = normalize(vec3(sa.w, sb.y, sb.z) - .5);
        float an = sb.w * 6.28319, s = sin(an), co = cos(an), ic = 1. - co;
        spin = mat3(ax.x*ax.x*ic+co, ax.y*ax.x*ic+ax.z*s, ax.z*ax.x*ic-ax.y*s,
                    ax.x*ax.y*ic-ax.z*s, ax.y*ax.y*ic+co, ax.z*ax.y*ic+ax.x*s,
                    ax.x*ax.z*ic+ax.y*s, ax.y*ax.z*ic-ax.x*s, ax.z*ax.z*ic+co);
        vTone = fract(sb.y * 7.3 + sa.w * 3.1);
      }`;
    const begin: [string, string] = ['#include <begin_vertex>', 'vec3 transformed = spin * position * gSize + gPos;'];
    const m = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, clippingPlanes: clip }));
    patch(m, {
      head,
      vert: [['#include <beginnormal_vertex>', 'placeGrain(); vec3 objectNormal = spin * normalize(mix(normal, normalize(position), .55));'], begin],
      fhead: 'varying float vTone;',
      frag: [['#include <map_fragment>', 'diffuseColor.rgb = mix(mix(cDeep, cLoose, .4 + vTone * .85), cFleck, step(.97, vTone) * .6);']],
    }, 'grain');
    const depth = keep(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    patch(depth, { head, vert: [['#include <begin_vertex>', 'placeGrain(); ' + begin[1]]] }, 'grain-depth');
    const o = new THREE.Mesh(g, m);
    o.customDepthMaterial = depth;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    bedG.add(o);
    base.dispose();
    return o;
  })();

  /* ---- Clumps ------------------------------------------------------------------------------------ */

  // Lumps the grinder drops: each lands at a set gram count, is buried as the heap
  // rises past it, and the late ones sit on top until a needle knocks them apart.
  interface Clump { t: number; x: number; y: number; z: number; s: number; tb: number; px: number; pz: number; q: T.Quaternion; k: T.Vector3 }
  const NC = hi ? 64 : 44;
  const clumpList: Clump[] = [];
  const heapAt = (h: number, mound: number, x: number, z: number) => {
    const q = Math.min(1, (x * x + z * z) / (R * R));
    return h + mound * (0.5 * (1 - q) * (1 - q) + 0.5 * (1 - Math.sqrt(q + 0.02)) + 0.06 * (1 - q));
  };
  const clumpMesh = (() => {
    const ico = new THREE.IcosahedronGeometry(1, hi ? 3 : 2);
    ico.deleteAttribute('uv');
    ico.deleteAttribute('normal');
    // Shared vertices, so the lumps shade soft and crumbly instead of like cut stone.
    const g0 = mergeVertices(ico, 1e-3);
    ico.dispose();
    const p = g0.attributes.position;
    const na = tileNoise('puck-c1', 16), nb = tileNoise('puck-c2', 32);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const a = na(v.x * 1.7 + v.z * 0.9 + 8, v.y * 1.7 - v.z * 0.8 + 8) - 0.5;
      const b = nb(v.x * 4.6 + v.z * 2.1 + 16, v.y * 4.6 - v.z * 2.7 + 16) - 0.5;
      v.multiplyScalar(1 + a * 0.75 + b * 0.42);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g0.computeVertexNormals();
    const g = keep(g0);
    const m = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.98, clippingPlanes: clip }));
    patch(m, {
      head: 'varying vec3 vO; varying vec3 vN0;',
      vert: [['#include <begin_vertex>', `#include <begin_vertex>
        vO = position * length(instanceMatrix[1].xyz) + instanceMatrix[3].xyz * 3.; vN0 = normal;`]],
      fhead: 'varying vec3 vO; varying vec3 vN0;',
      frag: [
        ['#include <map_fragment>', /* glsl */ `
          vec3 tw = pow(abs(normalize(vN0)), vec3(4.)); tw /= tw.x + tw.y + tw.z;
          vec4 cg = texture2D(uGrainT, vO.zy / 1.6) * tw.x + texture2D(uGrainT, vO.xz / 1.6) * tw.y + texture2D(uGrainT, vO.xy / 1.6) * tw.z;
          diffuseColor.rgb = mix(cDeep, cLoose, .6 + .8 * cg.a) * mix(.5, 1.15, smoothstep(.1, .8, cg.b));`],
        ['#include <normal_fragment_maps>', 'normal = normalize(normal + vec3(cg.xy - .5, 0.) * 1.5);'],
      ],
    }, 'clump');
    const o = new THREE.InstancedMesh(g, m, NC);
    trash.push(o);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    bedG.add(o);

    const r = seeded('puck-clumps');
    for (let i = 0; i < NC; i++) {
      // Biased late: the last two grams are what the needles will meet.
      const g18 = i < NC * 0.45 ? 1 + r() * 14 : 15.2 + r() * 2.7;
      let lo = 16.8, hiT = 23.35;
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hiT) / 2;
        if (ctx.sample(mid).basketG < g18) lo = mid;
        else hiT = mid;
      }
      const s = 0.15 + r() * r() * 0.28;
      const rad = Math.sqrt(r()) * (R - 0.1 - s * 1.2);
      const a = r() * Math.PI * 2;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const f = ctx.sample(lo);
      const tb = Math.min(32.1, sweptAt(x, z) + (r() - 0.6) * 0.3);
      const c0 = Math.min(steps, Math.max(1, Math.round((tb - RAKE_FROM) / RAKE_DT)));
      const vx = px[c0] - px[c0 - 1], vz = pz[c0] - pz[c0 - 1];
      const vl = Math.hypot(vx, vz) || 1;
      clumpList.push({
        t: lo, x, z, y: heapAt(f.bed.height, f.bed.mound, x, z) + 0.06 + s * 0.6, s, tb, px: vx / vl, pz: vz / vl,
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.3, r() * 6.3, r() * 6.3)),
        k: new THREE.Vector3(0.8 + r() * 0.5, 0.75 + r() * 0.35, 0.8 + r() * 0.5),
      });
    }
    return o;
  })();
  const M = new THREE.Matrix4();
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();
  const settled = ctx.sample(24).bed;

  const placeClumps = (t: number, height: number, mound: number, clump: number, stirred: boolean, size: number, ceil: number) => {
    for (let i = 0; i < NC; i++) {
      const c = clumpList[i];
      const age = t - c.t;
      const gone = stirred ? smooth((t - c.tb) / 0.5) : 0;
      let s = c.s * size * smooth((age + 0.16) / 0.1) * (1 - gone) * Math.min(1, clump * 6);
      const now = heapAt(height, mound, c.x, c.z);
      let y = t < 24 ? c.y : c.y + now - heapAt(settled.height, settled.mound, c.x, c.z);
      if (y + c.s * 1.5 < now - 0.25) s = 0;
      if (age < 0) y += age * age * 60;
      // The leveller comes down on the ones no needle broke.
      if (y + s * 1.2 > ceil) y = ceil - s * 1.2;
      P.set(c.x + c.px * gone * 0.35, y - gone * c.s * 0.6, c.z + c.pz * gone * 0.35);
      S.copy(c.k).multiplyScalar(s);
      M.compose(P, c.q, S);
      clumpMesh.setMatrixAt(i, M);
    }
    clumpMesh.instanceMatrix.needsUpdate = true;
  };

  /* ---- Section face ---------------------------------------------------------------------------------- */

  const section = new THREE.Group();
  root.add(section);
  {
    const g = keep(new THREE.PlaneGeometry(R * 2, 1, hi ? 160 : 90, 1));
    g.rotateY(-Math.PI / 2).translate(0, 0.5, 0);
    const m = keep(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 1, side: THREE.DoubleSide }));
    patch(m, {
      head: `varying vec3 vS;\n${CUT_AT}`,
      vert: [['#include <begin_vertex>', 'vec2 at = cutAt(position.z); float top = bedH(at); vec3 transformed = vec3(at.x - .001, position.y * top, at.y); vS = vec3(at.y, transformed.y, top);']],
      fhead: `varying vec3 vS; uniform float uFlowT, uCh, uHole, uErode, uLag; vec4 sA; vec4 sB; float sWet; float sFlow; float sGap = 0.; float gx = 0.; float gw = 1.;
        float gapZ(float y) { return ${GAP_Z.toFixed(3)} + .15 * sin(y * 3.3 + .5) + .06 * sin(y * 8.1 + 2.) + .025 * sin(y * 17. + 1.); }`,
      frag: [
        ['#include <map_fragment>', /* glsl */ `
          sA = texture2D(uGrainT, vS.xy * vec2(1., 1.25) * uGr / 1.7);
          sB = texture2D(uGrainT, vS.yx * vec2(1.2, 1.) * uGr / 2.9 + .4);
          float down = vS.z - vS.y;
          vec4 big = texture2D(uLumpT, vec2(vS.x / 6., vS.y / 9.));
          // Water runs ahead along easy paths, so the front is a ragged band, never a line.
          float ragged = (texture2D(uLumpT, vec2(vS.x / 6., .37)).g - .5) * .34 + (big.b - .5) * .3 + (sA.b - .5) * .07;
          float front = mix(-.3, vS.z + .3, uWet);
          float edge = down - front + ragged + (1. - uStir) * (big.r - .4) * .35;
          float wash = 0.;
          if (uCh > .004) {
            // One crooked gap takes the water. The coffee beside it drinks from it,
            // and the further away the bed is, the longer it is left waiting.
            gx = vS.x - gapZ(vS.y);
            float away = abs(gx);
            edge += uCh * uLag * (.25 + 1.05 * smoothstep(.25, 3., away));
            float nib = texture2D(uLumpT, vec2(sign(gx) * .2 + .3, vS.y / 1.9)).b;
            float past = mix(-.3, vS.z + .35, uHole) - down;
            gw = uCh * (.05 + .17 * uErode) * (.45 + 1.2 * nib) * (1. + 1.5 * smoothstep(.32, 0., down) + .6 * smoothstep(.22, 0., vS.y));
            float bleed = gw + uCh * (.07 + .34 * sqrt(clamp(past, 0., 2.)));
            float beside = max(away - bleed + ragged * .4, -past * 1.6);
            float hk = max(.16 - abs(edge - beside), 0.) / .16;
            edge = min(edge, beside) - hk * hk * .04;
            sGap = smoothstep(gw + .014, gw - .014, away + (sA.b - .5) * .05) * smoothstep(0., .1, past);
            wash = uErode * uCh * smoothstep(gw + .26, gw + .03, away + (sA.b - .5) * .2);
          }
          sWet = smoothstep(.13, -.13, edge);
          float lead = smoothstep(.3, 0., abs(edge)) * step(.001, uWet) * step(uWet, .999);
          float tone = sA.a * .62 + sB.a * .38;
          float pit = mix(.55, 1.06, smoothstep(.05, .7, sA.b * .6 + sB.b * .4));
          vec3 dry = cDry * (.62 + .62 * tone) * pit;
          dry = mix(dry, cFleck, step(.95, sB.a) * .55 * sB.b);
          // Lumps that were never broken up are packed tighter than the coffee around them.
          dry *= mix(mix(1.1, .72, smoothstep(.3, .62, big.r)), 1., uStir);
          vec3 wet = cWet * (.7 + .8 * tone) * mix(1., pit, .7);
          // Streams of brew sliding down between the grains.
          float s1 = texture2D(uLumpT, vec2(vS.x / 2.3 + big.b * .09 + (sB.b - .5) * .012, vS.y / 7. + uFlowT * .085)).a;
          float s2 = texture2D(uLumpT, vec2(vS.x / 1.3 + .3 + big.g * .12, vS.y / 5. + uFlowT * .13)).a;
          float moving = max(uFlow, .4 * smoothstep(0., .1, uWet) * (1. - smoothstep(.9, 1., uWet)));
          sFlow = smoothstep(.45, .95, s1 * .55 + s2 * .55) * moving * (1. - .7 * uCh) * sWet * (.55 + .6 * tone);
          wet = mix(wet, cAmber * (.6 + .6 * tone), sFlow * .8);
          wet = mix(wet, cPale * (.65 + .6 * tone), uBlond * .4 * smoothstep(1.2, 0., down));
          wet = mix(wet, cWash * (.3 + .55 * tone) * pit, wash * .38);
          vec3 face = mix(dry, wet, sWet);
          face *= 1. - .35 * lead * sWet;
          face *= mix(.6, 1., smoothstep(0., .07, down)) * mix(.7, 1., smoothstep(0., .1, vS.y));
          if (sGap > 0.) {
            // Scoured pale by now, with the brew tearing through it.
            float side = gx / gw;
            float rush = texture2D(uLumpT, vec2(gx * .9 + .2, vS.y / 4. + uFlowT * 1.1)).a;
            vec3 tun = mix(cAmber * .55, cWash * (.62 + .5 * tone), .25 + .75 * uErode);
            tun = mix(tun, vec3(.62, .3, .1), smoothstep(.5, .85, rush) * .55 * min(1., uFlow * 1.5));
            // Lit from the left, so the left lip throws its shade into the hollow.
            tun *= mix(.16, 1., smoothstep(-1.1, -.1, side)) * mix(.5, 1., smoothstep(1.1, .7, side));
            face = mix(face, tun, sGap);
          }
          diffuseColor.rgb = face;`],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.96, .36 - .12 * sFlow, sWet) * mix(1., .6, sGap);'],
        ['#include <normal_fragment_maps>', 'normal = normalize(normal + vec3((sA.xy - .5) * mix(1.1, .7, sWet) * uTooth * (1. - .6 * sGap), 0.) + vec3((sB.xy - .5) * .5, 0.) - vec3(clamp(gx / gw, -1., 1.) * .7 * sGap, 0., 0.));'],
      ],
    }, 'section');
    const o = new THREE.Mesh(g, m);
    o.position.y = FLOOR;
    o.frustumCulled = false;
    section.add(o);
  }

  // Water standing between the puck screen and the shower screen.
  const waterTop = -0.52;
  const water = (() => {
    const g = keep(new THREE.PlaneGeometry(R * 2, 1, 1, 1));
    g.rotateY(-Math.PI / 2).translate(-0.004, 0.5, 0);
    const m = keep(ctx.mat.water.clone());
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFlowT = U.uFlowT;
      sh.uniforms.uLumpT = U.uLumpT;
      sh.uniforms.uCut = U.uCut;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vW; uniform float uCut; const float BR = ${R.toFixed(3)};\n${CUT_AT}`)
        .replace('#include <begin_vertex>', 'vec2 at = cutAt(position.z); vec3 transformed = vec3(at.x + position.x, position.y, at.y); vW = vec2(at.y, position.y);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform float uFlowT; uniform sampler2D uLumpT;')
        .replace('#include <map_fragment>', /* glsl */ `
          vec2 wob = vec2(texture2D(uLumpT, vec2(vW.x / 6., vW.y * .12 + uFlowT * .05)).b, texture2D(uLumpT, vec2(vW.x / 5. + uFlowT * .02, vW.y * .1)).b);
          float jets = smoothstep(.4, 1., texture2D(uLumpT, vec2(vW.x / 1.6 + wob.x * .03, vW.y * .1 + uFlowT * .35)).a);
          float skin = smoothstep(.9, .985, vW.y) + smoothstep(.07, .0, vW.y) * .6;
          float light = smoothstep(.45, .8, wob.x * .5 + wob.y * .5);
          diffuseColor.rgb = mix(vec3(.36, .68, .92), vec3(.96, 1., 1.), clamp(light * .5 + jets * .22 + skin, 0., 1.));
          diffuseColor.a = .56 + .3 * skin + .06 * jets + .14 * light;`);
    };
    m.customProgramCacheKey = () => 'puck-water';
    const o = new THREE.Mesh(g, m);
    o.renderOrder = 2;
    section.add(o);
    return o;
  })();

  const wetFront = new THREE.Object3D();
  root.add(wetFront);
  const channel = new THREE.Object3D();
  root.add(channel);

  return {
    group,
    anchors: { wetFront, channel },
    update(f) {
      const b = f.bed;
      applyPose(root, f.portafilter);
      bedG.visible = f.basketG > 0.002;
      U.uT.value = f.t;
      const grade = GRINDS[f.grind];
      U.uStir.value = f.stirred ? 1 : 0;
      U.uLump.value = grade.lump;
      U.uGr.value = 1 / grade.size;
      U.uGranule.value = grade.granule;
      U.uTooth.value = grade.tooth;
      let height = b.height, mound = b.mound, ceil = 1e3;
      U.uRaw.value = 1;
      U.uCrack.value = 0;
      if (!f.stirred && f.t > 24) {
        // No needles, so the heap stands as it fell until the leveller sits on it.
        const pressed = smooth((f.t - 34.8) / 1.5);
        height = lerp(Math.max(b.height, 2.35), b.height, pressed);
        mound = lerp(1.05, 0, pressed);
        U.uRaw.value = lerp(1, 0.07, pressed);
        U.uCrack.value = smooth((f.t - 36) / 1) * lerp(1, 0.8, b.polish);
        if (f.t > 34.2 && f.t < 37.4) ceil = f.leveller.pos.y - RIM_Y - FLOOR - 0.12;
      }
      U.uCeil.value = ceil;
      U.uHeight.value = height;
      U.uMound.value = mound;
      U.uClump.value = b.clump;
      U.uLevel.value = b.level;
      U.uCompress.value = b.compress;
      U.uPolish.value = b.polish;
      U.uWet.value = b.wetFront;
      U.uG.value = f.basketG;
      U.uFlow.value = Math.min(1, f.flow / 1.8);
      U.uBlond.value = f.blond;
      U.uCut.value = f.cut;
      if (f.stirred) rake(f.t);

      // The book's film time for this shot second: someone at the paddle can hold
      // the film still while the water keeps going.
      const sec = f.shotSec;
      U.uFlowT.value = (sec < 7 ? 63 + sec : 70 + (sec - 7) / 1.5) + Math.max(0, f.pourT - 84);
      U.uCh.value = f.channel;
      U.uHole.value = Math.min(1, b.wetFront * (1 + 2.6 * f.channel));
      U.uErode.value = smooth(f.yieldG / 20);
      U.uLag.value = 1 - 0.45 * smooth(f.yieldG / 34);

      grains.visible = b.compress < 0.75;
      clumpMesh.visible = b.clump > 0 && (f.stirred || f.t < 35.3);
      if (clumpMesh.visible) placeClumps(f.t, height, mound, b.clump * (f.stirred ? 1 : 1 - smooth((f.t - 34.95) / 0.3)), f.stirred, grade.clump, ceil);

      section.visible = f.cut > 0;
      const under = FLOOR + b.height + 0.172;
      water.visible = f.headspace > 0.01;
      water.position.y = under;
      water.scale.y = Math.max(0.001, (waterTop - under) * f.headspace);
      // Same mapping as the shader's front, held inside the puck at both ends.
      const late = f.channel * U.uLag.value * behind(0.6 - GAP_Z);
      const down = Math.min(b.height, Math.max(0, lerp(-0.3, b.height + 0.3, b.wetFront) - late));
      wetFront.position.set(0, FLOOR + b.height - down, 0.6);
      channel.position.set(0, FLOOR + b.height * 0.5, gapZ(b.height * 0.5));
    },
    dispose() {
      trash.forEach((x) => x.dispose());
    },
  };
}
