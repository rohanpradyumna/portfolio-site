import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PartFactory } from '../types';
import { applyPose, FLOOR, RIM_Y } from '../timeline';
import { normalFromHeight, paint, tileNoise } from '../noise';
import { lathe, solidWood, turned, withTangents, workshop, type ProfilePoint } from './tools-lib';

/**
 * Exact shapes in each tool's own space, so the hands can grip them. Heights
 * are measured from the pose origin: needle tips, flange plane, base underside.
 * Profiles are [radius, y], bottom to top.
 */
export const TOOL_SHAPES = {
  wdt: {
    needleTop: 4.5,
    collar: { r: 0.64, y0: 4.5, y1: 5.02 },
    grip: [
      [0.56, 5], [0.6, 5.35], [0.66, 6.2], [0.75, 7.6], [0.77, 8.8], [0.7, 10], [0.56, 10.7], [0.3, 10.96], [0, 11],
    ] as [number, number][],
  },
  leveller: { flangeR: 3.35, flangeH: 0.3, bodyR: 3.12, bodyTop: 2.7, wedgeR: 2.885, wedgeDepth: 0.6 },
  tamper: {
    baseR: 2.885,
    baseH: 1.4,
    neck: [[2.7, 1.44], [1.9, 1.56], [1.2, 1.86], [0.84, 2.4], [0.72, 3], [0.74, 3.6], [0.9, 4.1]] as [number, number][],
    knob: [
      [0.92, 4.28], [1.02, 4.6], [1.34, 5.3], [1.7, 6.15], [1.86, 6.9], [1.8, 7.55], [1.48, 8.1], [0.85, 8.42], [0, 8.5],
    ] as [number, number][],
    height: 8.5,
  },
  screen: { r: 2.87, h: 0.17 },
};

const MAT_TOP = 0.33;
const DISH = { x: 9.5, z: 4, r: 3.02 };

export const createTools: PartFactory = (ctx) => {
  const { mat, tier } = ctx;
  const w = workshop(tier);
  const { mesh, own, seg } = w;
  const group = new THREE.Group();
  const anchors: Record<string, THREE.Object3D> = {};
  let needleTips: THREE.Object3D | null = null;
  const anchor = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    anchors[name] = o;
    return o;
  };
  const texture = (c: HTMLCanvasElement, rx: number, ry: number) => {
    const t = own(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    return t;
  };

  // Turned steel. Lathe UVs run around the axis, so anisotropy draws the bright
  // hourglass that real lathe marks leave on a flat face.
  const satin = own(new THREE.MeshPhysicalMaterial({ color: '#d2cec7', metalness: 1, roughness: 0.36, anisotropy: 0.75 }));

  /* ---- WDT needles ---- */
  const wdt = new THREE.Group();
  group.add(wdt);
  {
    const s = TOOL_SHAPES.wdt;
    const needles: THREE.BufferGeometry[] = [];
    const rings: [n: number, top: number, tip: number, turn: number][] = [[5, 0.34, 0.7, 0], [3, 0.14, 0.3, 0.5]];
    for (const [n, top, tip, turn] of rings) {
      for (let i = 0; i < n; i++) {
        const a = ((i + turn) / n) * Math.PI * 2;
        const at = (r: number, y: number) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        const c = new THREE.QuadraticBezierCurve3(at(top, s.needleTop + 0.1), at(top + (tip - top) * 0.3, 2.4), at(tip, 0));
        needles.push(new THREE.TubeGeometry(c, seg(10), 0.025, 6));
        const point = new THREE.SphereGeometry(0.025, 6, 4);
        point.translate(...at(tip, 0.004).toArray());
        needles.push(point);
      }
    }
    mesh(mergeGeometries(needles), mat.chrome, wdt);
    needles.forEach((g) => g.dispose());
    const { r, y0, y1 } = s.collar;
    mesh(
      lathe([[0, y0], [r - 0.12, y0, 0.03], [r, y0 + 0.12, 0.06], [r, y0 + 0.24, 0.02], [r - 0.05, y0 + 0.28, 0.02], [r, y0 + 0.32, 0.02], [r, y1, 0.05], [r - 0.1, y1]], seg(30)),
      mat.steel, wdt,
    );
    mesh(solidWood(turned(s.grip, seg(20), seg(28)), 'y', 0.1, 0.3), mat.walnut, wdt);
    // One inlaid band near the top, where the eye rests while it stirs.
    const band = new THREE.TorusGeometry(0.695, 0.035, 6, seg(32));
    band.rotateX(Math.PI / 2).translate(0, 10.02, 0);
    mesh(band, mat.steel, wdt);
    needleTips = anchor('needleTips', group, 0, 0, 0);
  }

  // Its stand: a fork the collar hangs in, open toward the tamping station.
  {
    const stand = new THREE.Group();
    stand.position.set(10, 0, -9);
    group.add(stand);
    // In this group's space the slot opens toward -x and the post stands at +x.
    stand.rotation.y = Math.atan2(4, 4.5);
    mesh(solidWood(lathe([[0, 0], [2.5, 0, 0.05], [2.5, 0.7, 0.16], [0, 0.7]], seg(64)), 'x', 0.09, 0.15), mat.walnut, stand);
    const post = lathe([[0, 0.6], [0.42, 0.6], [0.42, 0.82, 0.06], [0.2, 0.92, 0.05], [0.2, 7.7, 0.06], [0, 7.7]], seg(24));
    post.translate(1.7, 0, 0);
    mesh(post, mat.steel, stand);
    const fork = new THREE.Shape();
    fork.moveTo(-0.62, 0.5);
    fork.lineTo(0, 0.5);
    fork.absarc(0, 0, 0.5, Math.PI / 2, -Math.PI / 2, true);
    fork.lineTo(-0.62, -0.5);
    fork.absarc(-0.62, -0.7, 0.2, Math.PI / 2, Math.PI * 1.5, false);
    fork.lineTo(0, -0.9);
    fork.bezierCurveTo(0.7, -0.9, 0.9, -0.38, 1.7, -0.38);
    fork.absarc(1.7, 0, 0.38, -Math.PI / 2, Math.PI / 2, false);
    fork.bezierCurveTo(0.9, 0.38, 0.7, 0.9, 0, 0.9);
    fork.lineTo(-0.62, 0.9);
    fork.absarc(-0.62, 0.7, 0.2, Math.PI / 2, Math.PI * 1.5, false);
    const g = new THREE.ExtrudeGeometry(fork, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelOffset: -0.04, bevelSegments: 2, curveSegments: seg(9) });
    g.rotateX(Math.PI / 2).translate(0, 7.46, 0);
    mesh(g, mat.steel, stand);
  }

  /* ---- Leveller ---- */
  const leveller = new THREE.Group();
  group.add(leveller);
  {
    const s = TOOL_SHAPES.leveller;
    const profile: ProfilePoint[] = [
      [0, -0.02], [s.flangeR, 0, 0.05], [s.flangeR, s.flangeH, 0.08], [2.95, s.flangeH, 0.04], [2.95, 0.52, 0.04],
      [s.bodyR, 0.6, 0.06],
    ];
    mesh(lathe(profile, seg(96)), mat.steel, leveller);
    const top = s.bodyTop;
    mesh(
      withTangents(lathe([[s.bodyR, top - 0.3, 0.04], [s.bodyR - 0.02, top, 0.14], [2.5, top, 0.05], [2.42, top - 0.1, 0.05], [0, top - 0.13]], seg(96))),
      satin, leveller,
    );
    // Diamond knurl on the barrel, straight from a lathe: two crossing sets of grooves.
    const knurlM = own(mat.steel.clone());
    knurlM.roughness = 0.34;
    knurlM.normalMap = texture(
      normalFromHeight(64, 7, (u, v) => {
        const tri = (x: number) => Math.abs(((x % 1) + 1) % 1 - 0.5) * 2;
        return Math.min(tri(u + v), tri(u - v), 0.8);
      }),
      110, 10,
    );
    const barrel = lathe([[s.bodyR, 0.6], [s.bodyR + 0.035, 0.66], [s.bodyR + 0.035, top - 0.36], [s.bodyR, top - 0.3]], seg(96));
    mesh(barrel, knurlM, leveller);
    const inlay = lathe([[0, 0], [1.05, 0, 0.03], [1.05, 0.06, 0.03], [0, 0.09]], seg(48));
    inlay.translate(0, top - 0.13, 0);
    mesh(solidWood(inlay, 'x', 0.09, 0.4), mat.walnut, leveller);

    // Three wedges like shallow propeller blades: each ramps from the plate down to 0.6.
    const blades: THREE.BufferGeometry[] = [];
    const N = seg(20);
    const M = 6;
    for (let b = 0; b < 3; b++) {
      const pos: number[] = [];
      const idx: number[] = [];
      const sweep = (Math.PI * 2) / 3;
      for (let i = 0; i <= N; i++) {
        const k = i / N;
        const a = (b + k) * sweep;
        const drop = -s.wedgeDepth * (0.08 + 0.92 * k);
        for (let j = 0; j <= M; j++) {
          const r = (j / M) * s.wedgeR;
          const edge = Math.min(1, (s.wedgeR - r) / 0.08);
          pos.push(Math.cos(a) * r, drop * (0.55 + 0.45 * Math.min(1, r / 0.8)) + (1 - edge) * 0.05, -Math.sin(a) * r);
        }
        pos.push(Math.cos(a) * s.wedgeR, 0, -Math.sin(a) * s.wedgeR);
      }
      const row = M + 2;
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < row - 1; j++) {
          const p = i * row + j;
          idx.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
        }
      }
      // The step where one blade ends and the next begins.
      const base = pos.length / 3;
      const a = (b + 1) * sweep;
      const low = s.wedgeDepth;
      for (const [r, y] of [[0, 0], [0, -low * 0.55], [0.8, -low], [s.wedgeR - 0.05, -low], [s.wedgeR, -low + 0.05], [s.wedgeR, 0]]) {
        pos.push(Math.cos(a) * r, y, -Math.sin(a) * r);
      }
      for (let i = 1; i < 5; i++) idx.push(base, base + i, base + i + 1);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      blades.push(toCreasedNormals(g, 0.6));
      g.dispose();
    }
    const bladeM = own(mat.steel.clone());
    bladeM.roughness = 0.32;
    bladeM.side = THREE.DoubleSide;
    mesh(mergeGeometries(blades), bladeM, leveller);
    blades.forEach((g) => g.dispose());
  }
  // Callouts must not spin with the tools, so these two follow position only.
  const levelFlange = anchor('levelFlange', group, 0, 0, 0);
  const tamperBase = anchor('tamperBase', group, 0, 0, 0);

  /* ---- Tamper ---- */
  const tamper = new THREE.Group();
  group.add(tamper);
  {
    const s = TOOL_SHAPES.tamper;
    const base: ProfilePoint[] = [
      [0, 0], [s.baseR, 0, 0.05], [s.baseR, 0.92, 0.02], [s.baseR - 0.035, 0.96, 0.02], [s.baseR - 0.035, 1.02, 0.02], [s.baseR, 1.06, 0.02],
      [s.baseR, s.baseH, 0.1], [s.neck[0][0], s.neck[0][1]],
    ];
    mesh(lathe(base, seg(96)), mat.steel, tamper);
    mesh(turned(s.neck, seg(16), seg(56)), mat.steel, tamper);
    mesh(lathe([[0.9, 4.1], [1.04, 4.12, 0.04], [1.04, 4.28, 0.05], [0.7, 4.3]], seg(48)), mat.chrome, tamper);
    mesh(solidWood(turned(s.knob, seg(22), seg(44)), 'y', 0.085, 0.62), mat.walnut, tamper);
  }

  /* ---- Puck screen ---- */
  const screen = new THREE.Group();
  group.add(screen);
  {
    const s = TOOL_SHAPES.screen;
    const clip = [ctx.planes.espresso];
    // Woven wire pressed flat: over-under crossings, plus the slight unevenness of sintering.
    const wobble = tileNoise('sinter', 8);
    const weave = (u: number, v: number) => {
      const x = u * 8, y = v * 8;
      const over = (Math.floor(x) + Math.floor(y)) % 2 === 0 ? 1 : -1;
      const wx = Math.sin((x % 1) * Math.PI), wy = Math.sin((y % 1) * Math.PI);
      const warp = Math.sqrt(wx) * (0.62 + 0.38 * over * wy);
      const weft = Math.sqrt(wy) * (0.62 - 0.38 * over * wx);
      return Math.max(warp, weft) * 0.9 + wobble(u * 8, v * 8) * 0.1;
    };
    const normal = texture(normalFromHeight(256, 5, weave), 1, 1);
    const shade = texture(paint(256, 256, (u, v) => {
      const k = 95 + 160 * Math.min(1, weave(u, v));
      return [k, k * 0.985, k * 0.96];
    }), 1, 1);
    shade.colorSpace = THREE.SRGBColorSpace;
    const meshM = own(new THREE.MeshStandardMaterial({ color: '#c9c4bb', map: shade, metalness: 1, roughness: 0.42, normalMap: normal, clippingPlanes: clip, side: THREE.DoubleSide }));
    const R = s.r - 0.16;
    const faces = [s.h - 0.012, 0.012].map((y, i) => {
      const g = new THREE.CircleGeometry(R, seg(96));
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / 0.96, p.getY(k) / 0.96);
      g.rotateX(i ? Math.PI / 2 : -Math.PI / 2).translate(0, y, 0);
      return g;
    });
    mesh(mergeGeometries(faces), meshM, screen);
    faces.forEach((g) => g.dispose());
    mesh(
      lathe([[R - 0.02, 0.01], [R + 0.03, 0, 0.02], [s.r, 0, 0.05], [s.r, s.h, 0.05], [R + 0.03, s.h, 0.02], [R - 0.02, s.h - 0.014]], seg(80), 2),
      ctx.cutMat('steel', 'espresso'), screen,
    );
    // Section cap on local x = 0, hidden inside the disc until the espresso cut arrives.
    const capM = own(new THREE.MeshStandardMaterial({ color: '#b9b3a8', metalness: 0.6, roughness: 0.6 }));
    const cap = new THREE.PlaneGeometry(s.r * 2 - 0.02, s.h - 0.03);
    cap.rotateY(-Math.PI / 2).translate(0, s.h / 2, 0);
    mesh(cap, capM, screen, false);
    anchor('screenEdge', screen, 1.9, s.h, -1.95);
  }

  /* ---- Mat, cradle and the little dish for the screen ---- */
  {
    // A rounded square with a soft bite where the dish nests. It is star-shaped
    // around the origin, so each ring is found by walking out along a ray.
    const sdf = (x: number, z: number) => {
      const qx = Math.abs(x) - 5, qz = Math.abs(z) - 5;
      const box = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 2.5;
      const bite = DISH.r + 0.22 - Math.hypot(x - DISH.x, z - DISH.z);
      const k = 0.7;
      const h = Math.max(k - Math.abs(box - bite), 0) / k;
      return Math.max(box, bite) + h * h * k * 0.25;
    };
    const n = seg(150);
    const rings: [inset: number, y: number][] = [
      [0, 0], [0, 0.3], [0.03, 0.37], [0.1, 0.4], [0.42, 0.4], [0.49, 0.38], [0.52, MAT_TOP], [3, MAT_TOP],
    ];
    const pos: number[] = [];
    const idx: number[] = [];
    rings.forEach(([inset, y], j) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        let lo = 0, hi = 12;
        for (let k = 0; k < 22; k++) {
          const m = (lo + hi) / 2;
          if (sdf(c * m, s * m) < -inset) lo = m;
          else hi = m;
        }
        pos.push(c * lo, y, s * lo);
        if (j) {
          const i2 = (i + 1) % n, p = (j - 1) * n, q = j * n;
          idx.push(p + i, q + i, p + i2, p + i2, q + i, q + i2);
        }
      }
    });
    const mid = pos.length / 3;
    pos.push(0, MAT_TOP, 0);
    for (let i = 0; i < n; i++) idx.push((rings.length - 1) * n + i, mid, (rings.length - 1) * n + ((i + 1) % n));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    mesh(toCreasedNormals(g, 0.7), mat.rubber, group);
    g.dispose();

    const dish = lathe([[0, 0], [DISH.r - 0.1, 0, 0.05], [DISH.r, 0.34, 0.1], [DISH.r - 0.1, 0.36, 0.03], [DISH.r - 0.13, 0.3, 0.02], [0, 0.3]], seg(64));
    dish.translate(DISH.x, 0, DISH.z);
    mesh(dish, mat.cupWhite, group);

    // Cradle: a turned walnut drum with a steel seat. The ring of the portafilter rests at y 4.1.
    const seat = 7 - 2.9;
    const drum = lathe(
      [[2.9, 0.6], [4.35, MAT_TOP, 0.04], [4.35, MAT_TOP + 0.5, 0.05], [4.2, MAT_TOP + 0.62, 0.05], [4.2, seat - 0.55, 0.12], [3.95, seat - 0.4, 0.05], [3, seat - 0.4]].map(
        (p) => p as ProfilePoint),
      seg(72),
    );
    mesh(solidWood(drum, 'x', 0.085, 0.8), mat.walnut, group);
    mesh(
      withTangents(lathe([[3.86, seat - 0.42], [3.86, seat, 0.08], [3.16, seat, 0.04], [2.95, seat - 0.02, 0.06], [2.95, 0.7]], seg(96))),
      satin, group,
    );
    const well = new THREE.CircleGeometry(2.97, seg(48));
    well.rotateX(-Math.PI / 2).translate(0, 0.72, 0);
    mesh(well, mat.rubber, group);

    // A low steel back rest: it guides the ring in, and stays clear of its path out.
    const arc = 0.95;
    const steps = seg(28);
    const inner = 3.68, outer = 3.86, y0 = seat - 0.2;
    const back = new THREE.Shape();
    back.absarc(0, 0, outer, Math.PI / 2 - arc, Math.PI / 2 + arc, false);
    back.absarc(0, 0, inner, Math.PI / 2 + arc, Math.PI / 2 - arc, true);
    const bg = new THREE.ExtrudeGeometry(back, { depth: 1.3, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelOffset: -0.05, bevelSegments: 3, curveSegments: steps });
    bg.rotateX(-Math.PI / 2).translate(0, y0, 0);
    mesh(toCreasedNormals(bg, 0.6), mat.steel, group);
    bg.dispose();
  }

  return {
    group,
    anchors,
    update(f) {
      applyPose(wdt, f.wdt);
      // Where the needles go in: the tips themselves are buried.
      needleTips?.position.set(f.wdt.pos.x, Math.max(f.wdt.pos.y, RIM_Y + FLOOR + f.bed.height), f.wdt.pos.z);
      applyPose(leveller, f.leveller);
      applyPose(tamper, f.tamper);
      applyPose(screen, f.puckScreen);
      const l = f.leveller.pos;
      levelFlange.position.set(l.x + 0.9, l.y + 0.16, l.z + 3.22);
      const p = f.tamper.pos;
      tamperBase.position.set(p.x + 0.9, p.y + 1.25, p.z + 2.74);
    },
    dispose: w.dispose,
  };
};
