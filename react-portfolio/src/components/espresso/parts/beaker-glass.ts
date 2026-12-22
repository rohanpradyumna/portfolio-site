import * as THREE from 'three';
import { canvas } from '../noise';
import { GLASS, LIP, innerR, levelOf } from './beaker-shape';
import { roundedProfile } from './tools-lib';

/* The empty beaker: blown wall, rolled rim, pulled spout, and the printed scale. */

const ss = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** One closed wall, base to rim and back down the inside, with the spout pulled out of it. */
export function glassGeometry(segments: number): THREE.BufferGeometry {
  const { floor, inner, outer, corner } = GLASS;
  const p = roundedProfile(
    [[0, 0.07], [1.5, 0.07, 0.1], [1.66, 0, 0.1], [outer, 0, 0.42], [outer, 6.62, 0.3], [2.3, 6.93, 0.12], [2.34, 7.17, 0.16], [2.17, 7.23, 0.12], [2.05, 6.98, 0.2],
      [inner, 6.7, 0.2], [inner, floor, corner], [0, floor]], 6);
  // Rings up the straight wall, so the spout can flow out of it.
  const pts: THREE.Vector2[] = [];
  p.forEach((v, i) => {
    const a = p[i - 1];
    if (a && Math.abs(a.y - v.y) > 3) for (let k = 1; k < 14; k++) pts.push(new THREE.Vector2(THREE.MathUtils.lerp(a.x, v.x, k / 14), THREE.MathUtils.lerp(a.y, v.y, k / 14)));
    pts.push(v);
  });
  // The lathe's own seam goes to the back, away from every camera.
  const g = new THREE.LatheGeometry(pts, segments, Math.PI);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, z);
    if (r < 1.9) continue;
    const a = Math.atan2(z, -x);
    const k = Math.exp(-((a / 0.27) ** 2)) * ss(5.3, 7.1, y) ** 1.5;
    const pinch = Math.exp(-(((Math.abs(a) - 0.6) / 0.24) ** 2)) * ss(5.6, 7.1, y);
    const q = (r + (-LIP.x - 2.1) * k - 0.07 * pinch) / r;
    pos.setXYZ(i, x * q, y - 0.13 * k, z * q);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, last = segments * pts.length;
  for (let i = 0; i < pts.length; i++) {
    const v = new THREE.Vector3(n.getX(i) + n.getX(last + i), n.getY(i) + n.getY(last + i), n.getZ(i) + n.getZ(last + i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    n.setXYZ(last + i, v.x, v.y, v.z);
  }
  return g;
}

/** The space inside, a hair smaller, for the drink and what it leaves behind. */
export function insideGeometry(segments: number, inset: number): THREE.BufferGeometry {
  const { floor, corner, rim } = GLASS;
  const p = [new THREE.Vector2(0, floor + inset), new THREE.Vector2(0.9, floor + inset)];
  for (let i = 0; i <= 8; i++) {
    const y = floor + corner * (1 - Math.cos((i / 8) * Math.PI * 0.5));
    p.push(new THREE.Vector2(innerR(Math.max(y, floor + 1e-4)) - inset, Math.max(y, floor + inset)));
  }
  for (let i = 1; i <= 10; i++) {
    const y = floor + corner + ((rim - 0.08 - floor - corner) * i) / 10;
    p.push(new THREE.Vector2(innerR(y) - inset, y));
  }
  return new THREE.LatheGeometry(p, segments, Math.PI);
}

export function glassMaterial(): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: '#e9f1ee', roughness: 0.03, transparent: true, depthWrite: false, envMapIntensity: 2 });
  // Against a dark machine glass is drawn by its bright edges and reflections.
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float graze = 1. - abs(dot(normalize(vViewPosition), normal));
      float rimLight = pow(graze, 3.2);
      outgoingLight += vec3(.50, .47, .42) * rimLight;
      diffuseColor.a = clamp(.022 + rimLight * .62 + dot(totalSpecular, vec3(.33)) * .95, 0., .94);
      #include <opaque_fragment>`,
    );
  };
  return m;
}

/** Where the printed scale faces, in radians from +z toward +x. */
export const PRINT_AT = -0.3;

/** White enamel marks every 10 ml, at the height that much liquid really reaches. */
export async function printMesh(own: <T extends { dispose(): void }>(x: T) => T, high: boolean): Promise<THREE.Mesh> {
  const name = getComputedStyle(document.body).getPropertyValue('--font-geist').trim();
  const family = name ? `${name}, "Helvetica Neue", Arial, sans-serif` : '"Helvetica Neue", Arial, sans-serif';
  if (name) await Promise.race([document.fonts.load(`600 74px ${name}`, '0123456789 ml').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);

  const span = 1.5, low = 0.5, high_ = 7, r = GLASS.outer + 0.006;
  const wide = span * r, tall = high_ - low;
  const S = high ? 236 : 150;
  const [c, g] = canvas(Math.round(wide * S), Math.round(tall * S));
  g.scale(S, S);
  g.fillStyle = '#fff';
  const left = 0.55;
  for (let ml = 5; ml <= 80; ml += 5) {
    const y = high_ - levelOf(ml), ten = ml % 10 === 0;
    g.fillRect(left, y - (ten ? 0.026 : 0.018), ten ? 1.05 : 0.58, ten ? 0.052 : 0.036);
    if (!ten) continue;
    g.save();
    g.translate(left + 1.2, y);
    g.scale(0.01, 0.01);
    g.font = `600 50px ${family}`;
    g.textBaseline = 'alphabetic';
    g.fillText(String(ml), 0, 18);
    if (ml === 80) {
      g.font = `600 36px ${family}`;
      g.fillText('ml', 68, 18);
    }
    g.restore();
  }
  const map = own(new THREE.CanvasTexture(c));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const geo = own(new THREE.CylinderGeometry(r, r, tall, 24, 1, true, PRINT_AT - span / 2, span));
  geo.translate(0, (high_ + low) / 2, 0);
  const mat = own(new THREE.MeshStandardMaterial({ alphaMap: null, map, roughness: 0.6, transparent: true, depthWrite: false, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.28 }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 6;
  return mesh;
}
