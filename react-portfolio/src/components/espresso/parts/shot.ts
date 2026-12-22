import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FrameState, PartFactory } from '../types';
import { FLOOR, applyPose, clamp01, keys, lerp } from '../timeline';
import { canvas, paint, tileNoise } from '../noise';
import { CREMA_TILE, cremaMaterial, cremaTextures } from './shot-crema';
import { lathe, workshop } from './tools-lib';

/* World anchors of the pour. The locked basket sits on the group axis at x 44. */
const AXIS_X = 44;
const UNDER = 26 + FLOOR - 0.04;
const T0 = 70.8;
const T1 = 85.6;
/** Liquid height at 36 g, before crema. High enough that the last shot can see into the cup. */
const LEVEL = 3.35;
const SAUCER = { x: 36, z: 26 };

const ss = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/* ---- Pour curves: how far below the basket the strands meet, and how wide the cone clings. */
const mergeDepth = keys([[71.4, 20], [72.3, 15], [73, 5.5], [73.7, 2.5], [74.3, 1.95], [84, 1.8], [84.6, 0.7]]);
const drawIn = keys([[72, 1.25], [73.6, 2.1], [84, 2.4]]);
const cling = keys([[72, 2.05], [75, 2.1], [80, 1.85], [84, 1.5], [84.35, 0.75], [84.7, 0.16]]);
const web = keys([[72.7, 0], [73.5, 0.55], [74.2, 1], [84.2, 1], [84.7, 0.6]]);
const tailTop = keys([[84.45, 0], [84.95, 14]]);

/* ---- Cup, in its own space: base at y 0. */
const CUP_IN: [number, number][] = [
  [0, 0.72], [0.8, 0.73], [1.4, 0.88], [1.92, 1.32], [2.27, 2.1], [2.48, 3], [2.61, 3.9], [2.7, 4.8], [2.755, 5.55], [2.76, 5.82],
];
const CUP_OUT: [number, number][] = [
  [1.8, 0.3], [2.02, 0.56], [2.38, 1.2], [2.65, 2.1], [2.82, 3.1], [2.93, 4.1], [3.01, 5], [3.055, 5.6], [3.06, 5.82],
];

export const createShot: PartFactory = (ctx) => {
  const { mat, tier } = ctx;
  const w = workshop(tier);
  const { mesh, own, geo, seg } = w;
  const high = tier === 'high';
  const group = new THREE.Group();
  const anchors: Record<string, THREE.Object3D> = {};

  /* ---- Cup ---- */
  const cup = new THREE.Group();
  group.add(cup);
  {
    const N = seg(80);
    // Deeper and glossier than the mugs on top of the machine: this one gets the close-up.
    const glaze = own(mat.cupRed.clone());
    glaze.color.set('#a5171a');
    glaze.roughness = 0.2;
    mesh(lathe([[1.36, 0.2], [1.44, 0, 0.05], [1.7, 0, 0.07], [1.8, 0.3]], N), glaze, cup);
    // The lip rolls from red outside to white inside.
    const lip: THREE.Vector2[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      lip.push(new THREE.Vector2(2.91 + Math.cos(a) * 0.15, 5.82 + Math.sin(a) * 0.17));
    }
    const spline = (p: [number, number][], n: number) => new THREE.SplineCurve(p.map(([r, y]) => new THREE.Vector2(r, y))).getSpacedPoints(n);
    mesh(new THREE.LatheGeometry([...spline(CUP_OUT, seg(16)).slice(0, -1), ...lip.slice(0, 4)], N), glaze, cup);
    mesh(new THREE.LatheGeometry([...lip.slice(3, -1), ...spline(CUP_IN, seg(20)).reverse()].map((v) => v.set(Math.max(0, v.x), v.y)), N), mat.cupWhite, cup);
    const under = new THREE.CircleGeometry(1.45, 32);
    under.rotateX(Math.PI / 2).translate(0, 0.16, 0);
    mesh(under, glaze, cup);

    // Handle: an oval section swept round a loop, flaring where it meets the wall.
    const path = new THREE.CatmullRomCurve3(
      [[2.87, 4.6], [3.45, 4.84], [4.3, 4.68], [4.68, 3.9], [4.4, 2.98], [3.6, 2.24], [2.5, 1.96]].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    );
    const steps = seg(34), around = seg(12);
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const p = path.getPointAt(k), t = path.getTangentAt(k);
      const flare = 1 + 0.55 * Math.exp(-k * 14) + 0.45 * Math.exp(-(1 - k) * 12);
      for (let j = 0; j <= around; j++) {
        const a = (j / around) * Math.PI * 2;
        const out = Math.cos(a) * 0.23 * flare, side = Math.sin(a) * 0.36 * flare;
        pos.push(p.x - t.y * out, p.y + t.x * out, side);
        if (i && j) {
          const q = i * (around + 1) + j, r = q - around - 1;
          idx.push(r - 1, r, q - 1, r, q, q - 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.rotateY(-0.42);
    mesh(g, glaze, cup);
  }

  /* ---- The drink: level follows the real volume of the cup ---- */
  const innerR = keys(CUP_IN.map(([r, y]) => [y, r]));
  const levelOf = (() => {
    const pts: [number, number][] = [[0, CUP_IN[0][1]]];
    let v = 0;
    const dy = 0.05;
    for (let y = CUP_IN[0][1]; y < LEVEL - 1e-6; y += dy) {
      v += Math.PI * innerR(y + dy / 2) ** 2 * dy;
      pts.push([v, y + dy]);
    }
    return keys(pts.map(([a, y]) => [(a / v) * 36, y]));
  })();
  // Crema is foam: it floats above the liquid and lifts the surface.
  const surfaceOf = (f: Readonly<FrameState>) => levelOf(f.yieldG) + f.crema * 0.75;

  const uCrema = { value: 0 }, uPour = { value: 0 };
  const tex = cremaTextures(512);
  own(tex.map);
  own(tex.normal);
  const drink = new THREE.Group();
  cup.add(drink);
  const DR = 9, DA = seg(64);
  const disc = new THREE.RingGeometry(0.0001, 1, DA, DR);
  disc.rotateX(-Math.PI / 2);
  {
    const p = disc.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      p.setY(i, 0.055 * ss(0.93, 1, r) ** 2);
    }
    disc.computeVertexNormals();
  }
  const surface = mesh(disc, own(cremaMaterial(tex.map, tex.normal, { uCrema, uPour })), drink);
  surface.castShadow = false;

  // Bubbles crowd the wall, where the foam is thinnest.
  const BUB = high ? 200 : 90;
  const bubbleM = own(new THREE.MeshPhysicalMaterial({ color: '#9c7048', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.72 }));
  const bubbles = new THREE.InstancedMesh(geo(new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2)), bubbleM, BUB);
  own(bubbles);
  {
    const r = ctx.rng('rim-bubbles');
    const m = new THREE.Matrix4();
    for (let i = 0; i < BUB; i++) {
      const s = 0.005 + 0.017 * r() ** 2.6;
      // Clusters, not an even necklace.
      const a = (Math.floor(r() * 9) / 9) * Math.PI * 2 + (r() - 0.5) * (r() < 0.6 ? 0.35 : 2);
      const d = 1 - s * 0.6 - 0.045 * r() ** 2;
      m.makeScale(s, s * 0.8, s).setPosition(Math.cos(a) * d, 0.02 * ss(0.93, 1, d), Math.sin(a) * d);
      bubbles.setMatrixAt(i, m);
    }
  }
  drink.add(bubbles);

  /* ---- Saucer and spoon ---- */
  {
    const saucer = new THREE.Group();
    saucer.position.set(SAUCER.x, 0, SAUCER.z);
    group.add(saucer);
    const N = seg(88);
    mesh(
      lathe(
        [[0, 0.3], [2.3, 0.3], [2.4, 0, 0.05], [2.75, 0, 0.08], [2.9, 0.42, 0.2], [4.6, 0.98, 0.8], [6, 1.62, 0.02], [6.08, 1.76, 0.07], [5.95, 1.8, 0.05],
          [4.5, 1.2, 0.9], [2.75, 1.03, 0.25], [2.2, 1.12, 0.12], [2.02, 1, 0.08], [0, 1]], N, 3),
      mat.cupWhite, saucer,
    );
    const line = new THREE.TorusGeometry(6.02, 0.062, 6, N);
    line.rotateX(Math.PI / 2).translate(0, 1.76, 0);
    mesh(line, mat.cupRed, saucer);

    // Demitasse spoon: one grid, dished at the bowl, folded over an underside.
    const L = seg(46), W = 8;
    const stem = keys([[0.2, 0], [0.3, 0.17], [0.42, 0.14], [0.8, 0.22], [0.95, 0.32]]);
    const oval = (k: number, mid: number, half: number) => Math.sqrt(Math.max(0, 1 - ((k - mid) / half) ** 2));
    // An egg-shaped bowl flowing into the stem, and a rounded end on the handle.
    const width = (k: number) => Math.hypot(0.82 * oval(k, 0.14, 0.14), stem(k)) * (k > 0.95 ? oval(k, 0.95, 0.05) : 1) + 0.004;
    const lift = keys([[0, 0.2], [0.14, 0.12], [0.3, 0.36], [0.5, 0.72], [0.8, 0.6], [1, 0.52]]);
    const dish = (k: number) => 0.24 * oval(k, 0.14, 0.14) ** 1.5;
    const pos: number[] = [], idx: number[] = [];
    for (let side = 0; side < 2; side++) {
      const base = pos.length / 3;
      for (let i = 0; i <= L; i++) {
        const k = 0.5 - 0.5 * Math.cos((i / L) * Math.PI);
        for (let j = 0; j <= W; j++) {
          const v = (j / W) * 2 - 1;
          const crown = (1 - v * v) * (k > 0.3 ? 0.04 : 0);
          const top = lift(k) - dish(k) * (1 - v * v) + crown;
          pos.push(k * 9.6 - 1.3, side ? top - 0.07 * (1 - v ** 8) - crown : top, v * width(k));
          if (i && j) {
            const q = base + i * (W + 1) + j, r = q - W - 1;
            if (side) idx.push(r - 1, q - 1, r, r, q - 1, q);
            else idx.push(r - 1, r, q - 1, r, q, q - 1);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const spoon = mesh(g, mat.chrome, saucer);
    spoon.position.set(-1.6, 1.44, 4);
    spoon.rotation.set(0, 0.05, -0.03);
  }

  /* ---- Shot scale ---- */
  const DW = 1024, DH = 176;
  const [screenC, screenG] = canvas(DW, DH);
  const screenT = own(new THREE.CanvasTexture(screenC));
  screenT.colorSpace = THREE.SRGBColorSpace;
  screenT.anisotropy = 8;
  {
    const scale = new THREE.Group();
    scale.position.set(AXIS_X, 10, 0);
    group.add(scale);
    const slab = (size: number, r: number, h: number, bevel: number, y: number) => {
      const s = new THREE.Shape();
      const a = size / 2 - r;
      s.absarc(a, a, r, 0, Math.PI / 2, false);
      s.absarc(-a, a, r, Math.PI / 2, Math.PI, false);
      s.absarc(-a, -a, r, Math.PI, Math.PI * 1.5, false);
      s.absarc(a, -a, r, Math.PI * 1.5, Math.PI * 2, false);
      const g = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: seg(12) });
      g.rotateX(-Math.PI / 2).translate(0, y + bevel, 0);
      const c = toCreasedNormals(g, 0.5);
      g.dispose();
      return c;
    };
    const shell = own(new THREE.MeshStandardMaterial({ color: '#26221f', roughness: 0.48 }));
    const plate = own(new THREE.MeshPhysicalMaterial({ color: '#161311', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 }));
    mesh(slab(12, 0.9, 1.5, 0.1, 0.05), shell, scale);
    mesh(slab(11.7, 0.8, 0.25, 0.06, 1.55), plate, scale);
    const screenM = own(new THREE.MeshPhysicalMaterial({ color: '#0b0908', roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.08, emissive: '#ffffff', emissiveMap: screenT, emissiveIntensity: 1.15 }));
    const panel = new THREE.PlaneGeometry(6.6, 1.134);
    panel.translate(0, 0.8, 6.012);
    mesh(panel, screenM, scale, false);
    const a = new THREE.Object3D();
    a.position.set(2.5, 0.95, 6.05);
    scale.add(a);
    anchors.shotDisplay = a;
  }

  // Seven-segment digits drawn by hand: no font to wait for, and it looks like a scale.
  const SEGS: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };
  const DGH = 116, DGW = 62, TH = 15;
  const bar = (x: number, y: number, vertical: boolean, len: number) => {
    const h = TH / 2;
    screenG.beginPath();
    if (vertical) {
      screenG.moveTo(x, y); screenG.lineTo(x + h, y + h); screenG.lineTo(x + h, y + len - h);
      screenG.lineTo(x, y + len); screenG.lineTo(x - h, y + len - h); screenG.lineTo(x - h, y + h);
    } else {
      screenG.moveTo(x, y); screenG.lineTo(x + h, y - h); screenG.lineTo(x + len - h, y - h);
      screenG.lineTo(x + len, y); screenG.lineTo(x + len - h, y + h); screenG.lineTo(x + h, y + h);
    }
    screenG.fill();
  };
  const digit = (ch: string, x: number, y: number) => {
    const on = SEGS[ch], half = DGH / 2, e = 2;
    if (on.includes('a')) bar(x + e, y, false, DGW - e * 2);
    if (on.includes('g')) bar(x + e, y + half, false, DGW - e * 2);
    if (on.includes('d')) bar(x + e, y + DGH, false, DGW - e * 2);
    if (on.includes('f')) bar(x, y + e, true, half - e * 2);
    if (on.includes('b')) bar(x + DGW, y + e, true, half - e * 2);
    if (on.includes('e')) bar(x, y + half + e, true, half - e * 2);
    if (on.includes('c')) bar(x + DGW, y + half + e, true, half - e * 2);
  };
  const dot = (x: number, y: number) => {
    screenG.beginPath();
    screenG.arc(x, y, 9, 0, Math.PI * 2);
    screenG.fill();
  };
  let drawn = -1;
  const drawScreen = (secs: number, tenths: number) => {
    const key = secs * 10000 + tenths;
    if (key === drawn) return;
    drawn = key;
    screenG.setTransform(1, 0, 0, 1, 0, 0);
    screenG.fillStyle = '#000';
    screenG.fillRect(0, 0, DW, DH);
    screenG.setTransform(1, 0, -0.07, 1, 12, 0);
    const y = 30;
    screenG.fillStyle = '#ffc98a';
    digit('0', 60, y);
    dot(158, y + 34);
    dot(158, y + 84);
    digit(String(Math.floor(secs / 10) % 10), 192, y);
    digit(String(secs % 10), 290, y);
    screenG.fillStyle = '#fff4e2';
    const whole = Math.floor(tenths / 10);
    if (whole >= 10) digit(String(Math.floor(whole / 10) % 10), 560, y);
    digit(String(whole % 10), 658, y);
    dot(750, y + DGH);
    digit(String(tenths % 10), 780, y);
    // A small g, in the same strokes.
    const gx = 892, gy = y + 48, gs = 44;
    bar(gx, gy, false, gs);
    bar(gx, gy + gs, false, gs);
    bar(gx, gy, true, gs);
    bar(gx + gs, gy, true, gs);
    bar(gx + gs, gy + gs, true, gs - 4);
    bar(gx, gy + gs * 2 - 4, false, gs);
    screenT.needsUpdate = true;
  };

  /* ---- The pour ---- */
  const pour = new THREE.Group();
  pour.position.set(AXIS_X, 0, 0);
  group.add(pour);

  // Streaks run along the flow. R is stripe pattern, G is fine variation.
  const s1 = tileNoise('stripe', 20, 3), s2 = tileNoise('stripe2', 52, 4), s3 = tileNoise('stripe3', 8, 8);
  const stripes = own(
    new THREE.CanvasTexture(
      paint(256, 256, (u, v) => {
        const wob = (s3(u * 8, v * 8) - 0.5) * 0.7;
        const a = s1(u * 20 + wob, v * 3) * 0.62 + s2(u * 52 + wob * 2, v * 4) * 0.38;
        return [a * 255, s2(u * 52, v * 4 + 2) * 255, 0];
      }),
    ),
  );
  stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
  stripes.anisotropy = 8;
  const uBlond = { value: 0 };
  const streamM = own(new THREE.MeshPhysicalMaterial({ map: stripes, roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide }));
  streamM.onBeforeCompile = (sh) => {
    sh.uniforms.uBlond = uBlond;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBlond;')
      .replace(
        '#include <map_fragment>',
        `vec4 st = texture2D(map, vMapUv);
        float cut_ = mix(.57, .3, uBlond);
        float k = smoothstep(cut_ - .09, cut_ + .11, st.r);
        vec3 dark = mix(vec3(.030, .0085, .003), vec3(.20, .072, .020), uBlond);
        vec3 light = mix(vec3(.31, .108, .028), vec3(.60, .30, .105), uBlond);
        diffuseColor.rgb = mix(dark, light, k) * (.88 + .24 * st.g);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Light leaks through where the liquid is thin.
        float thin = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.5);
        totalEmissiveRadiance += vec3(.42, .13, .026) * thin * mix(.35, .8, uBlond);`,
      );
  };

  /** Regular grid mesh rewritten each frame. Normals come from its own neighbours. */
  const grid = (rows: number, cols: number, sheets = 1) => {
    const stride = cols + 1;
    const per = (rows + 1) * stride;
    const pos = new THREE.BufferAttribute(new Float32Array(per * sheets * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const nor = new THREE.BufferAttribute(new Float32Array(per * sheets * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new THREE.BufferAttribute(new Float32Array(per * sheets * 2), 2).setUsage(THREE.DynamicDrawUsage);
    const idx: number[] = [];
    for (let s = 0; s < sheets; s++) {
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          const a = s * per + i * stride + j, b = a + stride;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    const g = geo(new THREE.BufferGeometry());
    g.setAttribute('position', pos);
    g.setAttribute('normal', nor);
    g.setAttribute('uv', uv);
    g.setIndex(idx);
    const P = pos.array as Float32Array, N = nor.array as Float32Array;
    const flush = () => {
      for (let s = 0; s < sheets; s++) {
        for (let i = 0; i <= rows; i++) {
          const up = s * per + Math.max(0, i - 1) * stride, dn = s * per + Math.min(rows, i + 1) * stride;
          for (let j = 0; j <= cols; j++) {
            const l = (j - 1 + cols) % cols, r = (j + 1) % cols;
            const row = s * per + i * stride;
            const a = (row + l) * 3, b = (row + r) * 3, c = (up + j) * 3, d = (dn + j) * 3;
            const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
            const vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const q = 1 / (Math.hypot(nx, ny, nz) || 1);
            nx *= q; ny *= q; nz *= q;
            const o = (row + j) * 3;
            N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
          }
        }
      }
      pos.needsUpdate = nor.needsUpdate = uv.needsUpdate = true;
    };
    return { g, P, UV: uv.array as Float32Array, stride, per, flush };
  };

  const TR = high ? 64 : 44, TC = high ? 40 : 24;
  const tail = grid(TR, TC);
  const tailMesh = mesh(tail.g, streamM, pour);
  tailMesh.frustumCulled = false;
  const cosT = Array.from({ length: TC + 1 }, (_, j) => Math.cos((j / TC) * Math.PI * 2));
  const sinT = Array.from({ length: TC + 1 }, (_, j) => Math.sin((j / TC) * Math.PI * 2));

  // Strand roots stay on the uncut half of the basket, several right at the section.
  const ROOTS: [x: number, z: number, start: number, r: number][] = [
    [0.12, 1.75, 71.5, 0.08], [0.1, -1.6, 71.9, 0.075], [0.16, 0.62, 71.7, 0.085], [0.2, -0.55, 72.1, 0.07],
    [1.2, 1.5, 72.0, 0.07], [1.9, 0.35, 71.6, 0.08], [1.45, -1.25, 72.2, 0.07], [0.95, 0.4, 72.35, 0.06], [0.8, -1.95, 72.5, 0.06],
  ];
  const SR = high ? 28 : 18, SC = high ? 8 : 6;
  const strands = grid(SR, SC, ROOTS.length);
  const strandMesh = mesh(strands.g, streamM, pour);
  strandMesh.frustumCulled = false;

  // Beads swell through the holes, then lean toward the nearest strand and feed it.
  const BEADS = high ? 190 : 100;
  const beadGeo = geo(new THREE.SphereGeometry(1, high ? 9 : 8, high ? 6 : 5));
  const beads = own(new THREE.InstancedMesh(beadGeo, mat.coffee, BEADS));
  beads.frustumCulled = false;
  beads.castShadow = false;
  pour.add(beads);
  const beadData = (() => {
    const r = ctx.rng('beads');
    const out: { x: number; z: number; tx: number; tz: number; s: number; t0: number; life: number }[] = [];
    let guard = 0;
    while (out.length < BEADS && guard++ < 9000) {
      const d = 2.62 * Math.sqrt(r()), a = (r() - 0.5) * Math.PI;
      const x = Math.cos(a) * d + 0.05, z = Math.sin(a) * d;
      const s = 0.034 + 0.062 * r() ** 1.6;
      if (x < s || out.some((b) => Math.hypot(b.x - x, b.z - z) < (b.s + s) * 0.86)) continue;
      let best = ROOTS[0], bd = 9;
      for (const q of ROOTS) {
        const e = Math.hypot(q[0] - x, q[1] - z);
        if (e < bd) { bd = e; best = q; }
      }
      out.push({ x, z, tx: best[0], tz: best[1], s, t0: T0 + r() * 1.3 + bd * 0.25, life: r() });
    }
    return out;
  })();

  // Single drops: a few before the strands run, and the last ones after the pump stops.
  const DROPS: [t: number, x: number, z: number, r: number][] = [
    [71.35, 0.12, 1.75, 0.08], [71.5, 1.9, 0.35, 0.08], [71.75, 0.1, -1.6, 0.075], [71.9, 1.45, -1.25, 0.07],
    [84.72, 0, 0, 0.12], [84.92, 0.02, 0, 0.12], [85.2, 0, 0, 0.125],
  ];
  const drops = own(new THREE.InstancedMesh(beadGeo, streamM, DROPS.length + 1));
  drops.frustumCulled = false;
  pour.add(drops);
  const M = new THREE.Matrix4();
  const G = 190;

  /* ---- Steam ---- */
  const steamU = { uT: { value: 0 }, uA: { value: 0 } };
  const steamN = own(new THREE.CanvasTexture((() => {
    const a = tileNoise('steam', 4), b = tileNoise('steam2', 8), c = tileNoise('steam3', 16);
    return paint(128, 128, (u, v) => {
      const k = a(u * 4, v * 4) * 0.5 + b(u * 8, v * 8) * 0.32 + c(u * 16, v * 16) * 0.18;
      return [k * 255, b(u * 8 + 3, v * 8 + 1) * 255, 0];
    });
  })()));
  steamN.wrapS = steamN.wrapT = THREE.RepeatWrapping;
  const steamM = own(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...steamU, uN: { value: steamN } },
    vertexShader: `attribute vec3 aCard; varying vec2 vUv; varying float vSeed;
      void main() {
        vUv = uv; vSeed = aCard.z;
        // Turn each card about the vertical so it always faces the lens.
        vec3 right = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
        vec4 c = modelMatrix * vec4(aCard.x, 0., aCard.y, 1.);
        vec3 p = c.xyz + right * position.x + vec3(0., position.y, 0.);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `uniform sampler2D uN; uniform float uT, uA; varying vec2 vUv; varying float vSeed;
      void main() {
        float y = vUv.y;
        float t = uT * .055;
        vec2 q = vec2(vUv.x * .55 + vSeed, y * .5 - t);
        vec2 warp = texture2D(uN, q * .7 + vSeed).rg - .5;
        // The column leans and widens as it climbs and cools.
        float x = (vUv.x - .5) + warp.x * (.12 + .5 * y) + sin(y * 5. + vSeed * 9. - uT * .5) * .05 * y;
        float wide = mix(.15, .3, y);
        float body = exp(-x * x / (wide * wide));
        float wisp = texture2D(uN, vec2(x * 1.1 + vSeed, y * .42 - t * 1.5) + warp * .35).r;
        float a = body * smoothstep(.36, .72, wisp) * smoothstep(0., .14, y) * pow(1. - y, 1.35);
        a *= smoothstep(0., .1, vUv.x) * smoothstep(1., .9, vUv.x);
        gl_FragColor = vec4(1., .975, .94, a * uA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const steam = (() => {
    const cards = [[-0.7, 0.4, 0.13, 5.4, 9.5], [0.75, -0.3, 0.57, 5, 8], [0.1, 0.9, 0.83, 4.2, 6.6]].map(([x, z, s, cw, ch]) => {
      const g = new THREE.PlaneGeometry(cw, ch);
      g.translate(0, ch / 2, 0);
      g.setAttribute('aCard', new THREE.Float32BufferAttribute([x, z, s, x, z, s, x, z, s, x, z, s], 3));
      return g;
    });
    const m = mesh(mergeGeometries(cards), steamM, cup, false);
    cards.forEach((c) => c.dispose());
    m.frustumCulled = false;
    m.renderOrder = 5;
    return m;
  })();

  const updatePour = (f: Readonly<FrameState>, landing: number) => {
    const t = f.t;
    pour.visible = t > T0 && t < T1;
    if (!pour.visible) return;
    uBlond.value = f.blond;
    const D = mergeDepth(t), e = drawIn(t), R = cling(t), W = web(t);
    const drop = UNDER - landing;
    const strength = Math.sqrt(clamp01(f.flow / 2.05));
    const gone = tailTop(t);
    const phase = t * 0.55;

    /* The cone and the single tail it draws into. */
    tailMesh.visible = D < drop && gone < drop;
    if (tailMesh.visible) {
      const { P, UV } = tail;
      const start = Math.max(W > 0 ? 0 : D * 0.8, gone);
      for (let i = 0; i <= TR; i++) {
        const k = i / TR;
        const depth = start + (drop - start) * (k * 0.45 + k * k * k * 0.55);
        const s = depth / D;
        const cone = gone > 0.05 ? 0 : R * W * Math.pow(Math.max(0, 1 - s), e);
        const fall = Math.max(0, depth - D * 0.8);
        let thin = 0.3 * strength * Math.pow(1 + fall * 0.9, -0.27);
        // Surface tension beads the stream slightly on its way down.
        thin *= 1 + 0.05 * Math.sin(depth * 2.6 - t * 17) * ss(1, 6, fall);
        thin *= lerp(ss(0.7, 1.05, s), 1, W);
        if (gone > 0.05) thin *= ss(0, 0.5, depth - gone + 0.02);
        thin += 0.04 * strength * ss(drop - 0.18, drop, depth);
        const swayK = ss(0, 7, fall) * 0.07;
        const sx = Math.sin(t * 2.1 + depth * 0.35) * swayK;
        const sz = Math.cos(t * 1.7 + depth * 0.31) * swayK;
        // With the basket cut open the cone is cut too: its near side is held at
        // the section plane, easing out to a whole round tail where it narrows.
        const limit = lerp(cone + thin, thin * ss(0.25, 1, s), f.cut);
        const twist = depth * 0.16;
        for (let j = 0; j <= TC; j++) {
          const c = cosT[j], sn = sinT[j];
          const a = (j / TC) * Math.PI * 2;
          const lobe = 1 + 0.1 * Math.sin(a * 3 + t * 0.7) + 0.07 * Math.sin(a * 5 - t * 0.9 + 1.3) + 0.035 * Math.sin(a * 11 + 0.6 + t * 0.4);
          const r = Math.hypot(cone * lobe, thin * (1 + 0.06 * Math.sin(a * 2 + depth * 1.1 - t * 3)));
          const o = (i * tail.stride + j) * 3;
          // A soft clamp, so the cut edge is a rounded lip and not a jagged crease.
          const h = c * r + limit, q0 = 0.05 + thin * 0.35;
          P[o] = (h + Math.sqrt(h * h + q0 * q0)) * 0.5 - limit + sx;
          P[o + 1] = UNDER - depth;
          P[o + 2] = sn * r + sz;
          const q = (i * tail.stride + j) * 2;
          UV[q] = j / TC + twist * 0.3;
          UV[q + 1] = depth * 0.09 - phase;
        }
      }
      tail.flush();
    }

    /* Separate strands, drawn together as the merge point climbs. */
    strandMesh.visible = t > 71.5 && t < 84.5;
    if (strandMesh.visible) {
      const { P, UV } = strands;
      for (let n = 0; n < ROOTS.length; n++) {
        const [rx, rz, t0, r0] = ROOTS[n];
        const age = Math.max(0, t - t0);
        // Hangs, stretches, then lets go.
        const reach = 0.12 * ss(0, 0.3, age) + age * 0.7 + 28 * Math.max(0, age - 0.25) ** 2;
        const end = Math.min(reach, drop, D * 0.97);
        const falling = reach < Math.min(drop, D);
        const pull = lerp(1, R / 2.05, ss(74, 76, t));
        const wide = r0 * ss(0, 0.25, age) * lerp(1, 0.72, W) * lerp(0.4, 1, strength);
        for (let i = 0; i <= SR; i++) {
          const k = i / SR;
          // While it hangs free, spend the samples on the round drop at the tip.
          const depth = falling ? end * (1 - (1 - k) ** 2) : end * (k * 0.35 + k * k * 0.65);
          const g = Math.pow(Math.max(0, 1 - depth / D), e) * pull;
          const wob = 0.03 * Math.sin(t * 3 + n * 2 + depth * 1.3) * ss(0, 3, depth);
          let r = wide * (1 + 1.3 * Math.exp(-depth / 0.13)) * Math.pow(1 + depth, -0.14);
          r *= 1 + 0.16 * Math.sin(depth * 5 - t * 20 + n) * ss(0.4, 3, depth) * (1 - W);
          if (falling) {
            // A heavy round drop leads each strand down.
            const tip = (end - depth) / (wide * 2.6 + 1e-4);
            r = r * ss(0, 0.5, tip) + (tip < 2 ? wide * 1.9 * Math.sqrt(Math.max(0, 1 - (tip - 1) ** 2)) * 0.75 : 0);
          }
          for (let j = 0; j <= SC; j++) {
            const a = (j / SC) * Math.PI * 2;
            const v = n * strands.per + i * strands.stride + j;
            P[v * 3] = rx * g + Math.cos(a) * r + wob;
            P[v * 3 + 1] = UNDER - depth;
            P[v * 3 + 2] = rz * g + Math.sin(a) * r;
            UV[v * 2] = (j / SC) * 0.25 + n * 0.137;
            UV[v * 2 + 1] = depth * 0.09 - phase + n * 0.31;
          }
        }
      }
      strands.flush();
    }

    /* Beads. */
    const fade = 1 - ss(84, 85.2, t) * 0.75;
    for (let i = 0; i < BEADS; i++) {
      const b = beadData[i];
      const grow = b ? ss(b.t0, b.t0 + 1.1, t) : 0;
      if (!b || grow <= 0) {
        M.makeScale(0, 0, 0);
      } else {
        const lean = 0.3 * ss(72.2, 74.2, t);
        const pulse = 1 + 0.1 * Math.sin(t * (1.6 + b.life) + b.life * 40);
        const r = b.s * grow * pulse * fade * lerp(1, 0.78, ss(74, 76, t));
        M.makeScale(r, r * (1.05 + 0.35 * grow * b.life), r).setPosition(lerp(b.x, b.tx, lean * b.life), UNDER - r * 0.35, lerp(b.z, b.tz, lean * b.life));
      }
      beads.setMatrixAt(i, M);
    }
    beads.instanceMatrix.needsUpdate = true;

    /* Drops: swell on the basket for a moment, then fall in closed form. */
    for (let i = 0; i < DROPS.length; i++) {
      const [t0, x, z, r] = DROPS[i];
      const age = t - t0;
      const y = UNDER - 0.12 - (age > 0 ? 0.5 * G * age * age : 0);
      if (age < -0.22 || y < landing) M.makeScale(0, 0, 0);
      else {
        const swell = ss(-0.22, 0, age);
        const long = 1 + 0.5 * ss(-0.1, 0.02, age) * (1 - ss(0.05, 0.2, age));
        M.makeScale(r * swell, r * swell * long, r * swell).setPosition(x, y, z);
      }
      drops.setMatrixAt(i, M);
    }
    // What is left clinging to the basket when the tail lets go.
    const hang = 0.15 * ss(84.4, 84.6, t) * (1 - ss(85.1, 85.55, t));
    M.makeScale(hang * 1.3, hang, hang * 1.3).setPosition(0, UNDER - hang * 0.3, 0);
    drops.setMatrixAt(DROPS.length, M);
    drops.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    anchors,
    update(f) {
      const t = f.t;
      applyPose(cup, f.cup);
      const level = surfaceOf(f);
      const r = innerR(level) + 0.015;
      drink.visible = f.yieldG > 0.02;
      drink.position.y = level;
      // The surface keeps moving for a moment after the cup is carried and set down.
      const carry = 0.035 * Math.sin((t - 86.4) * 6) * ss(86.4, 86.9, t) * (1 - ss(88, 88.4, t));
      const settle = t > 88.4 ? 0.03 * Math.sin((t - 88.4) * 11) * Math.exp(-(t - 88.4) * 2.4) : 0;
      drink.rotation.set(carry * 0.6, 0, carry + settle);
      drink.scale.set(r, 1, r);
      uCrema.value = f.crema;
      uPour.value = clamp01(f.flow / 1.6);
      // Keep the foam at real scale while the disc widens, and let the pour stir it.
      const rep = (r * 2) / CREMA_TILE;
      const spin = f.yieldG * 0.022;
      tex.map.repeat.set(rep, rep);
      tex.normal.repeat.set(rep, rep);
      tex.map.rotation = tex.normal.rotation = spin;
      bubbles.visible = f.crema > 0.25;
      const bs = ss(0.25, 0.8, f.crema);
      bubbles.scale.set(1, bs * r, 1);
      bubbles.position.y = 0.03;

      drawScreen(Math.floor(f.shotSec + 1e-4), Math.round(f.yieldG * 10));
      updatePour(f, f.cup.pos.y + level);

      steam.position.y = level + 0.1;
      steamU.uT.value = t;
      steamU.uA.value = 0.62 * ss(73.5, 80, t);
      steam.visible = t > 73.5;
    },
    dispose: w.dispose,
  };
};

