import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PartContext } from '../types';
import { canvas } from '../noise';

/* The dose scale: graphite body, steel plate, digits on a sloped glass front. */

const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];

function digit(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, on: string) {
  const t = w * 0.17, k = t * 0.62;
  const bar = (x0: number, y0: number, len: number, flat: boolean) => {
    g.beginPath();
    const pts = [[0, 0], [k, -k], [len - k, -k], [len, 0], [len - k, k], [k, k]];
    pts.forEach(([a, b], i) => {
      const px = x0 + (flat ? a : b), py = y0 + (flat ? b : a);
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    });
    g.fill();
  };
  const m = h / 2, q = 4;
  const parts: Record<string, [number, number, number, boolean]> = {
    a: [x + q, y, w - 2 * q, true], g: [x + q, y + m, w - 2 * q, true], d: [x + q, y + h, w - 2 * q, true],
    f: [x, y + q, m - 2 * q, false], b: [x + w, y + q, m - 2 * q, false],
    e: [x, y + m + q, m - 2 * q, false], c: [x + w, y + m + q, m - 2 * q, false],
  };
  for (const s in parts) {
    g.fillStyle = on.includes(s) ? '#fff1d6' : 'rgba(255,241,214,0.05)';
    bar(...parts[s]);
  }
}

export function createScale(ctx: PartContext) {
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);

  const side = new THREE.Shape();
  side.moveTo(-4.9, 0.42);
  side.lineTo(-4.9, 1.6);
  side.quadraticCurveTo(-4.9, 1.82, -4.68, 1.82);
  side.lineTo(3.3, 1.82);
  side.quadraticCurveTo(3.5, 1.82, 3.68, 1.72);
  side.lineTo(5.42, 0.74);
  side.quadraticCurveTo(5.6, 0.62, 5.6, 0.42);
  side.closePath();
  const bodyG = keep(new THREE.ExtrudeGeometry(side, { depth: 9.7, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.15, bevelSegments: 4, curveSegments: 6 }));
  const bodyM = keep(new THREE.MeshPhysicalMaterial({ color: '#2b2624', roughness: 0.5, metalness: 0.35, clearcoat: 0.25, clearcoatRoughness: 0.5 }));
  const body = new THREE.Mesh(bodyG, bodyM);
  body.rotation.y = -Math.PI / 2;
  body.position.x = 4.85;
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  const plate = new THREE.Mesh(keep(new RoundedBoxGeometry(9.5, 0.24, 7.9, 4, 0.1)), ctx.mat.brushed);
  plate.position.set(0, 2.08, -0.72);
  plate.castShadow = plate.receiveShadow = true;
  const gap = new THREE.Mesh(keep(new THREE.BoxGeometry(9, 0.1, 7.4)), ctx.mat.rubber);
  gap.position.set(0, 1.93, -0.72);
  group.add(plate, gap);

  const footG = keep(new THREE.CylinderGeometry(0.6, 0.55, 0.34, 24));
  const feet = new THREE.InstancedMesh(footG, ctx.mat.rubber, 4);
  const m = new THREE.Matrix4();
  [[-4, -4], [4, -4], [-4, 4.4], [4, 4.4]].forEach(([x, z], i) => feet.setMatrixAt(i, m.makeTranslation(x, 0.17, z)));
  group.add(feet);

  const [c, g] = canvas(768, 256);
  const tex = keep(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const glassM = keep(new THREE.MeshPhysicalMaterial({ color: '#0c0a09', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.15, envMapIntensity: 0.55 }));
  const face = new THREE.Mesh(keep(new RoundedBoxGeometry(5.7, 1.72, 0.1, 3, 0.05)), glassM);
  // Box UVs cover each side; only the front should carry the digits.
  const uv = face.geometry.attributes.uv as THREE.BufferAttribute;
  const nor = face.geometry.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) if (nor.getZ(i) < 0.9) uv.setXY(i, 0.01, 0.01);
  const slope = Math.atan2(0.98, 1.74);
  face.position.set(0, 1.27 + 0.05 * Math.cos(slope), 4.57 + 0.05 * Math.sin(slope));
  face.rotation.x = -Math.PI / 2 + slope;
  group.add(face);
  const anchor = new THREE.Object3D();
  anchor.position.set(1.1, 0.1, 0.05);
  face.add(anchor);

  let shown = -1;
  const show = (grams: number) => {
    const v = Math.round(grams * 10);
    if (v === shown) return;
    shown = v;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 768, 256);
    g.save();
    g.transform(1, 0, -0.07, 1, 12, 0);
    const d = [Math.floor(v / 100), Math.floor(v / 10) % 10, v % 10];
    digit(g, 178, 58, 78, 140, d[0] ? SEG[d[0]] : '');
    digit(g, 302, 58, 78, 140, SEG[d[1]]);
    digit(g, 446, 58, 78, 140, SEG[d[2]]);
    g.fillStyle = '#fff1d6';
    g.beginPath();
    g.arc(413, 198, 10, 0, 7);
    g.fill();
    g.restore();
    g.font = '600 62px ui-sans-serif, system-ui, sans-serif';
    g.fillStyle = '#fff1d6';
    g.fillText('g', 566, 199);
    g.fillStyle = 'rgba(255,241,214,0.4)';
    for (const x of [70, 698]) {
      g.beginPath();
      g.arc(x, 128, 9, 0, 7);
      g.fill();
    }
    tex.needsUpdate = true;
  };
  show(0);
  return { group, anchor, show, dispose: () => (feet.dispose(), trash.forEach((x) => x.dispose())) };
}
