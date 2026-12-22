import type { PartFactory } from '../types';
import { canvas, soften, tileNoise } from '../noise';
import { createBag, dropStudio, setCoarse, slab, takeStudio, turn } from './machineKit';

/*
 * The pump gauge and its quieter twin for steam. The dial sweeps 270 degrees
 * with 6 bar straight up, so 3 and 9 (the two pressures this shot is about) sit
 * level with each other on either side.
 */
const R = 3;
/** Numerals sit outside this circle, so the needle never covers the one it points at. */
const RING = 2.14;
const FACE_Z = -4.4;
const PLATE_Z = -5.55;
const Y = 42;
const SWEEP = (270 * Math.PI) / 180;
const SOAK = '#b0720f';
const PULL = '#b8321a';

interface Scale {
  max: number;
  /** Values that get a heavy tick and a numeral. */
  big: number[];
  step: number;
  fine: number;
  tint: Record<number, string>;
}

const PUMP: Scale = { max: 12, big: [0, 3, 6, 9, 12], step: 1, fine: 0.5, tint: { 3: SOAK, 9: PULL } };
const STEAM: Scale = { max: 2, big: [0, 1, 2], step: 0.5, fine: 0.1, tint: {} };

/** Clockwise from straight up. */
const angle = (v: number, s: Scale) => (v / s.max - 0.5) * SWEEP;

function dialCanvas(size: number, s: Scale, family: string) {
  const [c, g] = canvas(size, size);
  const cm = size / 2 / (R + 0.06);
  const speck = tileNoise('dial', 128);
  const img = g.createImageData(size, size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const r = Math.hypot(x / size - 0.5, y / size - 0.5) * 2;
    const k = 1 - 0.07 * r * r + (speck((x / size) * 512, (y / size) * 512) - 0.5) * 0.014;
    img.data[i] = 250 * k;
    img.data[i + 1] = 245 * k;
    img.data[i + 2] = 231 * k;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.translate(size / 2, size / 2);
  g.scale(cm, cm);

  const ink = '#1f1a15';
  // A short tinted band behind each marked pressure.
  for (const v in s.tint) {
    const a = angle(+v, s) - Math.PI / 2;
    const w = (0.36 / s.max) * SWEEP;
    g.strokeStyle = s.tint[v];
    g.lineWidth = 0.34;
    g.beginPath();
    g.arc(0, 0, RING - 0.17, a - w, a + w);
    g.stroke();
  }
  g.strokeStyle = ink;
  g.lineWidth = 0.028;
  g.beginPath();
  g.arc(0, 0, RING - 0.014, angle(0, s) - Math.PI / 2, angle(s.max, s) - Math.PI / 2);
  g.stroke();
  const n = Math.round(s.max / s.fine);
  for (let i = 0; i <= n; i++) {
    const v = i * s.fine;
    const bigOne = s.big.some((b) => Math.abs(b - v) < 1e-6);
    const main = Math.abs(v / s.step - Math.round(v / s.step)) < 1e-6;
    const a = angle(v, s);
    g.save();
    g.rotate(a);
    const tinted = bigOne && s.tint[Math.round(v)];
    g.fillStyle = tinted ? '#fff8ea' : ink;
    const w = bigOne ? 0.085 : main ? 0.045 : 0.026;
    const len = bigOne ? 0.42 : main ? 0.32 : 0.19;
    g.fillRect(-w / 2, -RING, w, len);
    g.restore();
  }
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // Text is laid out at 100x: canvas font sizes below a pixel get rounded away.
  g.scale(0.01, 0.01);
  for (const v of s.big) {
    const a = angle(v, s);
    const px = v === s.max && v > 9 ? 253 : 250;
    g.font = `600 57px ${family}`;
    g.fillStyle = s.tint[v] ?? ink;
    const m = g.measureText(String(v));
    const h = m.actualBoundingBoxAscent;
    g.fillText(String(v), Math.sin(a) * px, -Math.cos(a) * px + h / 2);
  }
  g.font = `500 36px ${family}`;
  g.fillStyle = '#5d5145';
  g.fillText('bar', 0, 102);
  g.font = `500 15px ${family}`;
  g.fillText('cl. 1.6', 0, 252);
  return c;
}

/** next/font hashes family names, so the canvas has to ask the page for them. */
async function pageFont() {
  const name = getComputedStyle(document.body).getPropertyValue('--font-geist').trim();
  const family = name ? `${name}, "Helvetica Neue", Arial, sans-serif` : '"Helvetica Neue", Arial, sans-serif';
  if (name) await Promise.race([document.fonts.load(`600 74px ${name}`, '0369').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  return family;
}

export const createGauge: PartFactory = async ({ THREE, tier, mat }) => {
  const hi = tier === 'high';
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const family = await pageFont();
  setCoarse(!hi);

  const envMap = takeStudio();
  trash.push({ dispose: dropStudio });
  const needleM = own(new THREE.MeshPhysicalMaterial({ color: '#a3140f', roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 }));
  const black = own(new THREE.MeshStandardMaterial({ color: '#15120f', roughness: 0.6 }));
  const bezelM = own(new THREE.MeshStandardMaterial({ color: '#e4e1db', metalness: 1, roughness: 0.07, envMap, envMapIntensity: 0.9 }));
  const glassM = own(mat.glass.clone());
  glassM.envMap = envMap;
  glassM.envMapIntensity = 0.55;
  glassM.onBeforeCompile = mat.glass.onBeforeCompile;

  // The window, caught in the upper left of the glass.
  const [sc, sg] = canvas(512, 512);
  sg.fillStyle = '#fff';
  for (const [a0, a1] of [[-62, -41], [-38, -17]]) {
    const q = (d: number) => ((d - 90) * Math.PI) / 180;
    sg.beginPath();
    sg.arc(256, 256, 232, q(a0), q(a1));
    sg.arc(256, 256, 150, q(a1 - 3), q(a0 + 3), true);
    sg.fill();
  }
  const sheenT = own(new THREE.CanvasTexture(soften(sc, 5)));
  const sheenM = own(new THREE.MeshBasicMaterial({ map: sheenT, color: '#fff6e6', transparent: true, opacity: 0.19, depthWrite: false }));
  const sheenG = own(new THREE.CircleGeometry(R - 0.05, 48));

  const build = (x: number, s: Scale, px: number) => {
    const segs = hi && px > 512 ? 112 : 56;
    const root = new THREE.Group();
    root.position.set(x, Y, 0);
    const bag = createBag();
    trash.push(bag);
    const facing = (g: ReturnType<typeof turn>, z: number) => g.rotateX(Math.PI / 2).translate(0, 0, z);
    bag.add(
      bezelM,
      facing(
        turn([[3.56, 0], [3.56, 0.16, 0.07], [3.42, 0.24, 0.05], [3.42, 1.42, 0.34], [3.13, 1.56, 0.1], [3.05, 1.42, 0.05], [3.05, 1.3]], segs, 4),
        PLATE_Z,
      ),
    );
    bag.add(black, facing(turn([[3.06, 1.32], [2.97, 1.3], [2.95, 1.1]], segs), PLATE_Z));
    bag.bake(root);

    const tex = own(new THREE.CanvasTexture(dialCanvas(px, s, family)));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const faceM = own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, envMapIntensity: 0.9 }));
    const face = new THREE.Mesh(own(new THREE.CircleGeometry(R + 0.06, segs)), faceM);
    face.position.z = FACE_Z;
    face.receiveShadow = true;
    root.add(face);

    const needle = new THREE.Group();
    needle.position.z = FACE_Z + 0.13;
    const nb = createBag();
    trash.push(nb);
    nb.add(needleM, slab([[0.075, 0], [0.014, 2.02], [-0.014, 2.02], [-0.075, 0], [-0.13, -0.86, 0.05], [0.13, -0.86, 0.05]], 0.05, 0.03, 0.014, [], 2, 4));
    nb.add(black, facing(turn([[0, 0], [0.29, 0, 0.02], [0.29, 0.09, 0.04], [0, 0.09]], 48), -0.02));
    nb.add(bezelM, facing(turn([[0.15, 0.05], [0.15, 0.12, 0.04], [0, 0.14]], 32), 0));
    nb.bake(needle);
    root.add(needle);

    // Domed glass: only its reflections and its edge are visible.
    const dome: [number, number][] = [];
    for (let i = 0; i <= 7; i++) dome.push([3.07 * Math.cos((i / 7) * Math.PI * 0.5), 0.34 * Math.sin((i / 7) * Math.PI * 0.5)]);
    const glass = new THREE.Mesh(own(facing(turn(dome, segs, 1, 60), PLATE_Z + 1.31)), glassM);
    glass.renderOrder = 5;
    root.add(glass);
    const sheen = new THREE.Mesh(sheenG, sheenM);
    sheen.position.z = PLATE_Z + 1.5;
    sheen.renderOrder = 6;
    root.add(sheen);
    group.add(root);
    return { root, needle };
  };

  const pump = build(34, PUMP, hi ? 2048 : 1024);
  const steam = build(82, STEAM, 512);
  steam.needle.rotation.z = -angle(1.15, STEAM);

  const anchor = (v: number) => {
    const o = new THREE.Object3D();
    const a = angle(v, PUMP);
    // At the rim, so the leader line stops short of the numeral.
    o.position.set(Math.sin(a) * R, Math.cos(a) * R, FACE_Z + 0.05);
    pump.root.add(o);
    return o;
  };

  return {
    group,
    anchors: { gauge3: anchor(3), gauge9: anchor(9) },
    update(f) {
      // The pump makes the needle tremble; two unrelated rates keep it from looping.
      const live = f.reduced ? 0 : Math.min(1, f.bar / 2) * Math.min(1, f.paddle * 4);
      const v = f.bar + live * (0.028 * Math.sin(f.t * 41) + 0.022 * Math.sin(f.t * 26.3 + 1));
      pump.needle.rotation.z = -angle(Math.max(0, v), PUMP);
    },
    dispose() {
      trash.forEach((x) => x.dispose());
    },
  };
};
