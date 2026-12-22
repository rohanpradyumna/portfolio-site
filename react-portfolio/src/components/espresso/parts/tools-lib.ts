import * as THREE from 'three';
import type { Tier } from '../types';

/* Geometry helpers shared by the tools and the shot. */

export type ProfilePoint = [r: number, y: number, fillet?: number];

/** Outline with rounded corners, so every turned edge has a bevel that catches light. */
export function roundedProfile(points: ProfilePoint[], arc = 3): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  points.forEach(([x, y, f = 0], i) => {
    const p = new THREE.Vector2(x, y);
    const a = points[i - 1];
    const b = points[i + 1];
    if (!f || !a || !b) {
      out.push(p);
      return;
    }
    const u = new THREE.Vector2(a[0] - x, a[1] - y);
    const v = new THREE.Vector2(b[0] - x, b[1] - y);
    const cut = Math.min(f, u.length() * 0.48, v.length() * 0.48);
    u.setLength(cut).add(p);
    v.setLength(cut).add(p);
    for (let k = 0; k <= arc; k++) {
      const s = k / arc;
      const q = 1 - s;
      out.push(new THREE.Vector2(q * q * u.x + 2 * q * s * x + s * s * v.x, q * q * u.y + 2 * q * s * y + s * s * v.y));
    }
  });
  return out;
}

export const lathe = (points: ProfilePoint[], segments: number, arc = 3) =>
  new THREE.LatheGeometry(roundedProfile(points, arc), segments);

/** Exact tangents around the axis. Without them brushed highlights break into facets. */
export function withTangents<T extends THREE.BufferGeometry>(g: T): T {
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const t = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const a = uv.getX(i) * Math.PI * 2;
    t[i * 4] = Math.cos(a);
    t[i * 4 + 2] = -Math.sin(a);
    t[i * 4 + 3] = 1;
  }
  g.setAttribute('tangent', new THREE.BufferAttribute(t, 4));
  return g;
}

/** Smooth turned form through a few control radii, for grips and knobs. */
export function turned(points: [number, number][], samples: number, segments: number) {
  const c = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  const p = c.getSpacedPoints(samples);
  p.forEach((v) => (v.x = Math.max(0, v.x)));
  return new THREE.LatheGeometry(p, segments);
}

/**
 * Map wood as if it were cut from one solid block, grain along `axis`. The
 * default lathe UVs would wrap the grain around the part like a paper label.
 */
export function solidWood<T extends THREE.BufferGeometry>(g: T, axis: 'x' | 'y', scale = 0.09, shift = 0): T {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const along = axis === 'x' ? x : y;
    const across = axis === 'x' ? y * 0.8 + z * 0.6 : x * 0.8 + z * 0.6;
    uv[i * 2] = along * scale + shift;
    uv[i * 2 + 1] = across * scale + shift * 1.7;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export interface Workshop {
  geo<T extends THREE.BufferGeometry>(g: T): T;
  own<T extends { dispose(): void }>(x: T): T;
  mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, shadow?: boolean): THREE.Mesh;
  seg(high: number): number;
  dispose(): void;
}

/** Tracks everything a part owns so dispose() cannot miss anything. */
export function workshop(tier: Tier): Workshop {
  const trash = new Set<{ dispose(): void }>();
  const own = <T extends { dispose(): void }>(x: T) => (trash.add(x), x);
  return {
    geo: own,
    own,
    mesh(g, m, parent, shadow = true) {
      const o = new THREE.Mesh(own(g), m);
      o.castShadow = o.receiveShadow = shadow;
      parent.add(o);
      return o;
    },
    seg: (n) => (tier === 'high' ? n : Math.max(8, Math.round(n * 0.55))),
    dispose() {
      trash.forEach((x) => x.dispose());
      trash.clear();
    },
  };
}
