import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BufferGeometry, Material, Vector2 } from 'three';
import type { PartFactory } from '../types';
import { createFlow } from './grinder-flow';
import { coneGeometry, ringGeometry, ringSection } from './grinder-burrs';
import { AXIS_X, BURR_EXIT, BURR_TOP, CHUTE_EXIT, HOPPER_TOP, wallR } from './grinder-profile';

type P2 = [number, number];

export const createGrinder: PartFactory = async (ctx) => {
  const { THREE, tier, mat } = ctx;
  const high = tier === 'high';
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const axis = new THREE.Group();
  axis.position.x = AXIS_X;
  group.add(axis);

  const add = (g: BufferGeometry, m: Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(keep(g), m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    axis.add(o);
    return o;
  };
  /** Profile with its corners rounded, ready to spin. */
  const soft = (pts: [number, number, number?][], seg = 3) => {
    const out: Vector2[] = [];
    pts.forEach(([x, y, r = 0], i) => {
      const a = pts[i - 1], b = pts[i + 1];
      if (!r || !a || !b) return void out.push(new THREE.Vector2(x, y));
      const la = Math.hypot(a[0] - x, a[1] - y), lb = Math.hypot(b[0] - x, b[1] - y);
      const k = Math.min(r, la * 0.45, lb * 0.45);
      const p0: P2 = [x + ((a[0] - x) / la) * k, y + ((a[1] - y) / la) * k];
      const p1: P2 = [x + ((b[0] - x) / lb) * k, y + ((b[1] - y) / lb) * k];
      for (let j = 0; j <= seg; j++) {
        const t = j / seg, u = 1 - t;
        out.push(new THREE.Vector2(u * u * p0[0] + 2 * u * t * x + t * t * p1[0], u * u * p0[1] + 2 * u * t * y + t * t * p1[1]));
      }
    });
    return out;
  };
  const seg = high ? 80 : 44;
  const lathe = (pts: Vector2[], from = 0, len = Math.PI * 2, n = seg) => new THREE.LatheGeometry(pts, n, from, len);
  const back = (pts: Vector2[]) => lathe(pts, Math.PI / 2, Math.PI, seg / 2);

  /* ---- Stand ---- */
  const standM = keep(mat.brushed.clone());
  standM.roughnessMap = keep(mat.brushed.roughnessMap!.clone());
  standM.roughnessMap.repeat.set(0.09, 0.3);
  // Pure metal seen from above only mirrors the dark bar. A little diffuse, as on
  // bead-blasted steel, lets the window light model the big shapes.
  standM.metalness = 0.78;
  standM.color.set('#cbc6be');
  const slab = (w: number, d: number, r: number) => {
    const s = new THREE.Shape();
    const x = w / 2, z = d / 2;
    s.moveTo(-x + r, -z);
    s.lineTo(x - r, -z);
    s.absarc(x - r, -z + r, r, -Math.PI / 2, 0, false);
    s.lineTo(x, z - r);
    s.absarc(x - r, z - r, r, 0, Math.PI / 2, false);
    s.lineTo(-x + r, z);
    s.absarc(-x + r, z - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(-x, -z + r);
    s.absarc(-x + r, -z + r, r, Math.PI, Math.PI * 1.5, false);
    return s;
  };
  const pillar = (w: number, d: number, r: number, h: number, b: number) => {
    const g = new THREE.ExtrudeGeometry(slab(w - 2 * b, d - 2 * b, r), {
      depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: high ? 4 : 2, curveSegments: high ? 10 : 5,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, b, 0);
    const out = toCreasedNormals(g, 0.5);
    g.dispose();
    return out;
  };
  add(pillar(14, 14, 3, 31.6, 0.15), standM, 0, 2.3, -13);
  add(pillar(14.3, 14.3, 3.1, 0.5, 0.12), standM, 0, 33.9, -13);
  add(pillar(15, 26, 3.2, 1.7, 0.22), standM, 0, 0.6, -7);
  add(pillar(13.8, 24.8, 2.8, 0.6, 0.05), mat.rubber, 0, 0, -7);
  // Seam between column and foot.
  add(pillar(13.6, 13.6, 2.8, 0.1, 0.02), mat.rubber, 0, 2.27, -13);

  const switchBase = add(new THREE.CylinderGeometry(0.85, 0.85, 0.24, 40), mat.chrome, 5.55, 28.4, -5.95);
  switchBase.rotation.x = Math.PI / 2;
  const lever = add(new THREE.CapsuleGeometry(0.2, 0.95, 6, 16), mat.chrome, 5.55, 28.75, -5.3);
  lever.rotation.x = 0.9;

  /* ---- Fork: the lugs rest on it, the ring hangs between the prongs ---- */
  for (const sx of [-1, 1]) {
    add(new RoundedBoxGeometry(0.75, 0.8, 7.6, 4, 0.18), mat.steel, sx * 4.5, 15.7, -2.9);
  }
  add(new RoundedBoxGeometry(9.75, 2.4, 0.9, 4, 0.2), mat.steel, 0, 15.6, -6.1);

  /* ---- Housing ---- */
  const shellM = keep(mat.steel.clone());
  shellM.roughness = 0.4;
  shellM.metalness = 0.72;
  shellM.side = THREE.DoubleSide;
  shellM.clippingPlanes = [ctx.planes.grinder];
  const shell = add(
    lathe(soft([[1.26, 23.3], [1.62, 23.42, 0.1], [4.1, 25.9, 0.3], [4.32, 26.4, 0.3], [4.32, 31.72, 0.08], [4.2, 31.8], [4.2, 33.55], [4.32, 33.6, 0.06], [4.32, 34, 0.16], [3.3, 34.1]])),
    shellM,
  );
  const arm = add(new RoundedBoxGeometry(6.4, 6.6, 7, 4, 0.5), standM, 0, 29.9, -6.2);
  arm.receiveShadow = true;

  // The adjustment collar: red, knurled for grip.
  const collarP = soft([[4.2, 31.86], [4.66, 31.9, 0.12], [4.72, 32.3, 0.1], [4.72, 33.1, 0.1], [4.66, 33.5, 0.12], [4.2, 33.52]], 2);
  const collarG = lathe(collarP, 0, Math.PI * 2, high ? 270 : 135);
  {
    const p = collarG.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = Math.min(1, Math.max(0, Math.min(y - 32.02, 33.38 - y) / 0.14));
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const r = 1 - 0.018 * k * Math.pow(Math.abs(Math.sin(a * 45)), 3);
      p.setX(i, p.getX(i) * r);
      p.setZ(i, p.getZ(i) * r);
    }
    collarG.computeVertexNormals();
  }
  const collar = add(collarG, ctx.cutMat('red', 'grinder'));

  // Inside, back half only.
  const boreM = keep(mat.steel.clone());
  boreM.roughness = 0.42;
  boreM.vertexColors = true;
  const bore = back(soft([
    [0.95, 23.2], [0.95, 23.4, 0.1], [3.12, 26.2, 0.2], [3.3, 26.6, 0.1], [3.3, BURR_EXIT - 0.02], [3.72, BURR_EXIT - 0.02],
  ]));
  const throat = back([...Array(15)].map((_, i) => new THREE.Vector2(wallR(BURR_TOP + 0.02 + (i / 14) * 2.7), BURR_TOP + 0.02 + (i / 14) * 2.7)));
  for (const g of [bore, throat]) {
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      // Dust coats the funnel, thickest where the grounds slide.
      const k = g === bore ? 0.3 + 0.35 * Math.min(1, Math.max(0, (p.getY(i) - 25.4) / 1.4)) : 0.85;
      c.set([k, k * (0.55 + 0.45 * k), k * (0.32 + 0.68 * k)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const ix = g.index!.array;
    for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
    g.computeVertexNormals();
    add(g, boreM);
  }

  // The front of the neck, seen from above through the hopper until the shell opens.
  add(lathe([31.5, 31.9, 32.3, 33, 34.1].map((y) => new THREE.Vector2(wallR(y), y)), -Math.PI / 2, Math.PI, seg / 2), shellM);

  const caps: { visible: boolean }[] = [];
  /* ---- Cut faces, sitting on the final plane ---- */
  const faceM = keep(new THREE.MeshPhysicalMaterial({ color: '#8e1716', roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.4, side: THREE.DoubleSide }));
  const burrFaceM = keep(mat.brushed.clone());
  burrFaceM.side = THREE.DoubleSide;
  burrFaceM.color.set('#d9d4cb');
  burrFaceM.roughnessMap = keep(mat.brushed.roughnessMap!.clone());
  burrFaceM.roughnessMap.repeat.set(0.3, 0.25);
  for (const side of [1, -1] as const) {
    const s = new THREE.Shape();
    ([[1.26, 23.3], [1.62, 23.42], [4.05, 25.85], [4.32, 26.4], [4.32, 31.76], [4.2, 31.86], [4.66, 31.92], [4.72, 32.3], [4.72, 33.1], [4.66, 33.48], [4.2, 33.52], [4.32, 33.62], [4.32, 34],
      [2.1, 34.05], [2.1, 33.6], ...[33, 32.6, 32.3, 32.1, 31.9, 31.7, 31.5].map((y): P2 => [wallR(y), y]), [2.77, BURR_TOP + 0.04], [3.74, BURR_TOP + 0.04], [3.74, BURR_EXIT - 0.04], [3.3, BURR_EXIT - 0.04], [3.3, 26.6], [3.12, 26.2], [0.97, 23.5], [0.95, 23.3]] as P2[])
      .forEach(([x, y], i) => (i ? s.lineTo(side * x, y) : s.moveTo(side * x, y)));
    const cap = add(new THREE.ShapeGeometry(s), faceM, 0, 0, 0.002);
    const ring = add(new THREE.ShapeGeometry(ringSection(side)), burrFaceM, 0, 0, 0.004);
    cap.castShadow = ring.castShadow = false;
    caps.push(cap, ring);
  }

  /* ---- Burrs ---- */
  const burrM = keep(mat.steel.clone());
  burrM.color.set('#c6c1b8');
  burrM.roughness = 0.3;
  burrM.vertexColors = true;
  const ringM = keep(burrM.clone());
  ringM.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)];
  add(ringGeometry(high), ringM);
  const cone = new THREE.Group();
  axis.add(cone);
  const spin = (g: BufferGeometry, m: Material) => {
    const o = add(g, m);
    cone.add(o);
    return o;
  };
  spin(coneGeometry(high), burrM);
  spin(lathe(soft([[0, 26.5], [2.2, 26.5, 0.05], [2.35, 26.62, 0.06], [2.35, 26.96, 0.05], [2.5, BURR_EXIT + 0.01]])), mat.steel);
  spin(lathe(soft([[0.6, 31.18], [0.62, 31.3, 0.04], [0, 31.34]]), 0, Math.PI * 2, 40), mat.brushed);
  const bolt = spin(new THREE.CylinderGeometry(0.4, 0.42, 0.5, 6, 1), mat.steel);
  bolt.position.y = 31.55;
  spin(lathe(soft([[0.46, 26.6], [0.46, 25.1, 0.08], [0, 25.1]]), 0, Math.PI * 2, 32), mat.steel);
  add(lathe(soft([[0.5, 25.75], [0.8, 25.7, 0.06], [0.8, 25.05, 0.12], [0, 24.95]]), 0, Math.PI * 2, 40), mat.brushed);
  for (const a of [0.5, Math.PI / 2, Math.PI - 0.5]) {
    const web = add(new RoundedBoxGeometry(1.6, 0.4, 0.22, 2, 0.08), mat.brushed, Math.cos(a) * 1.45, 25.4, -Math.sin(a) * 1.45);
    web.rotation.y = a;
  }

  /* ---- Chute ---- */
  add(lathe(soft([[0.95, 23.42], [0.95, CHUTE_EXIT + 0.05, 0.04], [1.02, CHUTE_EXIT, 0.04], [1.2, CHUTE_EXIT, 0.06], [1.26, 21.7, 0.1], [1.26, 23.2, 0.05], [1.5, 23.28, 0.05], [1.5, 23.45, 0.04], [1.2, 23.5]])), keep(Object.assign(mat.steel.clone(), { side: THREE.DoubleSide, metalness: 0.75, roughness: 0.32 })));

  /* ---- Hopper ---- */
  add(lathe(soft([[2.2, 34], [3.5, 34.02, 0.08], [3.55, 34.9, 0.14], [2.62, 35.05, 0.05], [2.5, 34.95]])), mat.chrome);
  const inner = [...Array(10)].map((_, i) => {
    const y = 34.6 + (i / 9) * (HOPPER_TOP - 34.72);
    return new THREE.Vector2(wallR(y) + 0.03, y);
  });
  const outer = inner.map((v) => new THREE.Vector2(v.x + 0.14, v.y)).slice(0, -1);
  const lip = [[4.62, HOPPER_TOP - 0.42], [4.68, HOPPER_TOP - 0.3], [4.68, HOPPER_TOP - 0.1], [4.6, HOPPER_TOP], [4.48, HOPPER_TOP], [4.42, HOPPER_TOP - 0.08]].map(([x, y]) => new THREE.Vector2(x, y));
  const hopper = add(lathe([...outer, ...lip, ...inner.reverse()]), mat.glass);
  hopper.castShadow = false;
  hopper.renderOrder = 4;

  const flow = await createFlow(ctx);
  group.add(flow.group);

  const at = (x: number, y: number, z: number) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    axis.add(o);
    return o;
  };

  return {
    group,
    anchors: { burrTop: at(2.1, 30.1, 0.1), burrExit: at(2.62, 27.05, 0.1) },
    update(f) {
      cone.rotation.y = f.burrAngle;
      // The shell keeps its shadow only while it is whole, or it would darken what it reveals.
      shell.castShadow = collar.castShadow = f.grindCut < 0.02;
      for (const c of caps) c.visible = f.grindCut > 0;
      flow.update(f);
    },
    dispose() {
      flow.dispose();
      trash.forEach((x) => x.dispose());
    },
  };
};
