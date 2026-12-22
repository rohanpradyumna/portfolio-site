import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BURR_EXIT, BURR_TOP, coneR, wallR } from './grinder-profile';

/*
 * The burr pair. Teeth live on two scales: a few big spiral flutes that grab
 * whole beans, and many fine teeth near the exit that do the cutting. The
 * smooth radii in grinder-profile are the tooth crests; metal is only removed.
 */

const FLUTES = 7;
const FINE = 6;
const TWIST = 0.34;
const mix = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));

/** 0 at a crest, 1 in the valley: steep leading face, long trailing ramp. */
const saw = (p: number) => (p < 0.16 ? p / 0.16 : p < 0.3 ? 1 : 1 - (p - 0.3) / 0.7);

function toothed(o: { y0: number; y1: number; rows: number; from: number; span: number; per: number; flutes: number; radius: (y: number, coarse: number, fine: number) => number; tint: (y: number, depth: number) => number }) {
  const cols = Math.round(o.flutes * FINE * o.per * (o.span / (Math.PI * 2)));
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let i = 0; i <= o.rows; i++) {
    const y = mix(o.y0, o.y1, i / o.rows);
    for (let j = 0; j <= cols; j++) {
      const u = (j / cols) * o.span;
      const a = o.from + u;
      // Columns follow the helix, so tooth edges run along mesh edges and stay sharp.
      const phase = a;
      const ang = a + TWIST * (y - o.y0);
      const c = (((phase * o.flutes) / (Math.PI * 2)) % 1 + 1) % 1;
      const f = (((phase * o.flutes * FINE) / (Math.PI * 2)) % 1 + 1) % 1;
      const r = o.radius(y, saw(c), saw(f));
      pos.push(Math.cos(ang) * r, y, -Math.sin(ang) * r);
      const k = o.tint(y, saw(c));
      // Coffee oil and dust settle in the valleys.
      col.push(mix(0.24, 1, k), mix(0.12, 1, k), mix(0.06, 1, k));
      if (i < o.rows && j < cols) {
        const q = i * (cols + 1) + j;
        idx.push(q, q + 1, q + cols + 1, q + 1, q + cols + 2, q + cols + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export function coneGeometry(high: boolean) {
  const g = toothed({
    y0: BURR_EXIT, y1: 31.2, rows: high ? 30 : 16, from: 0, span: Math.PI * 2, per: high ? 5 : 3, flutes: FLUTES,
    radius: (y, c, f) => {
      const k = (y - BURR_EXIT) / 4.2;
      const coarse = mix(0.02, 0.52, (k - 0.1) * 1.7) * mix(1, 0.75, (k - 0.75) * 4);
      const fine = mix(0.13, 0, (k - 0.26) * 5);
      return coneR(y) - Math.max(c * coarse, f * fine);
    },
    tint: (y, d) => mix(1, 0.35, d * 1.1) * mix(0.55, 1, (y - BURR_EXIT) * 0.7),
  });
  const out = toCreasedNormals(g, 0.45);
  g.dispose();
  return out;
}

/** Inner radius of the outer burr at height y and angle a (measured from +x toward -z). */
function ringR(y: number, c: number, f: number) {
  const k = (y - BURR_EXIT) / (BURR_TOP - BURR_EXIT);
  return wallR(y) + Math.max(c * mix(0.02, 0.4, (k - 0.1) * 1.6), f * mix(0.13, 0, (k - 0.28) * 5));
}

/** Back half only, a little over-long: the caller clips its slanted ends flat at the section. */
export function ringGeometry(high: boolean) {
  const g = toothed({
    y0: BURR_EXIT, y1: BURR_TOP, rows: high ? 24 : 12, from: -1.6, span: Math.PI + 1.6, per: high ? 5 : 3, flutes: 8,
    radius: ringR,
    tint: (y, d) => mix(1, 0.45, d) * mix(0.6, 1, (y - BURR_EXIT) * 0.7),
  });
  // Faces look inward.
  const ix = g.index!.array as Uint16Array | Uint32Array;
  for (let i = 0; i < ix.length; i += 3) {
    const t = ix[i];
    ix[i] = ix[i + 1];
    ix[i + 1] = t;
  }
  const out = toCreasedNormals(g, 0.45);
  g.dispose();
  return out;
}

/** Cut face of the outer burr on the right (side 1) or left (side -1). */
export function ringSection(side: 1 | -1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(side * 3.68, BURR_EXIT);
  s.lineTo(side * 3.68, BURR_TOP - 0.08);
  s.lineTo(side * 3.6, BURR_TOP);
  for (let i = 24; i >= 0; i--) {
    const y = mix(BURR_EXIT, BURR_TOP, i / 24);
    const a = (side > 0 ? 0 : Math.PI) - TWIST * (y - BURR_EXIT);
    const c = (((a * 8) / (Math.PI * 2)) % 1 + 1) % 1;
    const f = (((a * 8 * FINE) / (Math.PI * 2)) % 1 + 1) % 1;
    s.lineTo(side * ringR(y, saw(c), saw(f)), y);
  }
  s.closePath();
  return s;
}
