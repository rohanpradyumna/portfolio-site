import * as THREE from 'three';
import type { Tier } from '../types';

/*
 * One bean, as a function. The hero mesh and the 135 instances are the same
 * surface sampled at different densities, so a close-up bean can join the pile.
 * Bean space: x along the length, +y the dome, -y the flat side with the
 * crease, z across. Size 1.1 x 0.55 x 0.8 cm.
 */

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483629);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Value noise in -1..1. */
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const m = (a: number, b: number, k: number) => a + (b - a) * k;
  const row = (j: number, k: number) => m(hash(xi, yi + j, zi + k), hash(xi + 1, yi + j, zi + k), u);
  return m(m(row(0, 0), row(1, 0), v), m(row(0, 1), row(1, 1), v), w) * 2 - 1;
}

const L = 0.55;
const step = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Sideways wander of the crease: the S every arabica bean has. */
const creaseZ = (x: number) => 0.05 * Math.sin((x / L) * 2.7 + 0.25) + 0.012 * noise3(x * 7, 3, 1);

/** Surface point for s in -1..1 (tip to tip) and angle a from the flat side. Returns groove depth 0..1. */
function surface(s: number, a: number, detail: boolean, out: THREE.Vector3): number {
  const e = (s * Math.PI) / 2;
  const cs = Math.max(1e-4, Math.cos(e));
  const x = L * Math.sin(e);
  const egg = 1 + 0.07 * Math.sin(e);
  const W = 0.4 * Math.pow(cs, 0.9) * egg;
  const down = step(-0.35, 0.35, Math.cos(a));
  const H = (0.335 + (0.225 - 0.335) * down) * Math.pow(cs, 0.86) * egg;
  const n = 2 + 0.75 * down;
  const sa = Math.abs(Math.sin(a)), ca = Math.abs(Math.cos(a));
  let r = Math.pow(Math.pow(sa / W, n) + Math.pow(ca / H, n), -1 / n);
  let y = -Math.cos(a) * r;
  let z = Math.sin(a) * r;

  // Roasting swells the bean unevenly.
  const lump = 0.016 * noise3(x * 3.4 + 9, y * 4, z * 4) + 0.008 * noise3(x * 8, y * 9 + 5, z * 9);
  const pleat = detail ? 0.0035 * noise3(x * 5, y * 26, z * 26) : 0;
  const k = 1 + ((lump + pleat) / Math.max(r, 0.12)) * Math.min(1, cs * 2.5);
  r *= k;
  y *= k;
  z *= k;

  let groove = 0;
  if (Math.cos(a) > 0) {
    const zc = creaseZ(x) * Math.min(1, cs * 1.6);
    const d = Math.abs(z - zc);
    const w = (0.052 + 0.014 * noise3(x * 9, 7, 2)) * (0.55 + 0.45 * Math.min(1, cs * 1.5));
    const deep = Math.min(0.15, 0.62 * H) * (1 - 0.12 * noise3(x * 11, 1, 8));
    groove = 1 - step(w * 0.22, w * 1.15, d);
    // Lips roll in over a wider shoulder, then drop away.
    const roll = Math.exp(-(d * d) / (0.012 * Math.min(1, cs * 1.6) + 1e-4));
    y += groove * deep + roll * 0.022 * cs;
    z += groove * 0.02;
  }
  out.set(x, y, z);
  return groove;
}

export function beanGeometry(long: number, around: number, detail: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], kind: number[] = [], idx: number[] = [];
  const p = new THREE.Vector3(), a1 = new THREE.Vector3(), a2 = new THREE.Vector3(), b1 = new THREE.Vector3(), b2 = new THREE.Vector3();
  const tight = detail ? 0.16 : 0.2;
  for (let i = 0; i <= long; i++) {
    const s = Math.sin(((i / long) * 2 - 1) * Math.PI * 0.5 * 0.6) / Math.sin(Math.PI * 0.3) * 0.9985;
    const cs = Math.cos((s * Math.PI) / 2);
    const x = L * Math.sin((s * Math.PI) / 2);
    const H = 0.225 * Math.pow(Math.max(1e-4, cs), 0.86);
    const ac = Math.atan2(creaseZ(x) * Math.min(1, cs * 1.6), H);
    for (let j = 0; j <= around; j++) {
      // Rows bunch up at the crease so its walls stay crisp.
      const v = (j / around) * 2 - 1;
      const m = Math.abs(v);
      const a = ac + Math.sign(v) * Math.PI * (tight * m + (1 - tight) * m * m * (1.6 - 0.6 * m));
      const g = surface(s, a, detail, p);
      const h = 0.003;
      surface(Math.min(0.9995, s + h), a, detail, a1);
      surface(Math.max(-0.9995, s - h), a, detail, a2);
      surface(s, a + h, detail, b1);
      surface(s, a - h, detail, b2);
      a1.sub(a2);
      b1.sub(b2);
      a2.crossVectors(b1, a1);
      if (i === 0 || i === long) a2.set(i ? 1 : -1, 0, 0);
      a2.normalize();
      pos.push(p.x, p.y, p.z);
      nor.push(a2.x, a2.y, a2.z);
      kind.push(g, 0);
      if (i < long && j < around) {
        const q = i * (around + 1) + j;
        idx.push(q, q + 1, q + around + 1, q + 1, q + around + 2, q + around + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2));
  geo.setIndex(idx);
  // Trust the numbers, not the winding I had in my head.
  const t = new THREE.Vector3(...pos.slice(idx[600] * 3, idx[600] * 3 + 3));
  const u = new THREE.Vector3(...pos.slice(idx[601] * 3, idx[601] * 3 + 3)).sub(t);
  const w = new THREE.Vector3(...pos.slice(idx[602] * 3, idx[602] * 3 + 3)).sub(t);
  if (u.cross(w).dot(t) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  geo.setIndex(idx);
  const mid = (Math.floor(long / 2) * (around + 1) + Math.floor(around * 0.02)) * 3;
  if (nor[mid] * pos[mid] + nor[mid + 1] * pos[mid + 1] + nor[mid + 2] * pos[mid + 2] < 0) {
    const n = geo.attributes.normal as THREE.BufferAttribute;
    const last = long * (around + 1);
    for (let i = around + 1; i < last; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  return geo;
}

/* ---- Fracture ----------------------------------------------------------------- */

type Face = { v: THREE.Vector3[]; inner: boolean };

function clip(faces: Face[], n: THREE.Vector3, d: number): Face[] {
  const out: Face[] = [];
  const rim: THREE.Vector3[] = [];
  for (const f of faces) {
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < f.v.length; i++) {
      const a = f.v[i], b = f.v[(i + 1) % f.v.length];
      const da = a.dot(n) - d, db = b.dot(n) - d;
      if (da <= 0) v.push(a);
      if (da < 0 !== db < 0) {
        const c = a.clone().lerp(b, da / (da - db));
        v.push(c);
        rim.push(c);
      }
    }
    if (v.length > 2) out.push({ v, inner: f.inner });
  }
  if (rim.length > 2) {
    const c = rim.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(rim.length);
    const u = rim[0].clone().sub(c).normalize();
    const w = new THREE.Vector3().crossVectors(n, u);
    const ang = (p: THREE.Vector3) => Math.atan2(p.clone().sub(c).dot(w), p.clone().sub(c).dot(u));
    rim.sort((a, b) => ang(a) - ang(b));
    out.push({ v: rim, inner: true });
  }
  return out;
}

function toGeometry(faces: Face[], centre: THREE.Vector3, skin?: (p: THREE.Vector3) => THREE.Vector3) {
  const pos: number[] = [], nor: number[] = [], kind: number[] = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const f of faces) {
    for (let i = 1; i < f.v.length - 1; i++) {
      const tri = [f.v[0], f.v[i], f.v[i + 1]];
      const n = e1.subVectors(tri[1], tri[0]).clone().cross(e2.subVectors(tri[2], tri[0]));
      if (n.lengthSq() < 1e-14) continue;
      n.normalize();
      for (const p of tri) {
        const m = f.inner || !skin ? n : skin(p);
        pos.push(p.x - centre.x, p.y - centre.y, p.z - centre.z);
        nor.push(m.x, m.y, m.z);
        kind.push(0, f.inner ? 1 : 0);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2));
  return g;
}

function ball(detail: number, map: (p: THREE.Vector3) => void): Face[] {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const p = ico.attributes.position;
  const faces: Face[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
    v.forEach(map);
    faces.push({ v, inner: false });
  }
  ico.dispose();
  return faces;
}

export interface Shard {
  geo: THREE.BufferGeometry;
  /** Where this piece sat inside the whole bean. */
  at: THREE.Vector3;
}

/** Break a bean into pieces that fit back together, pale inside and dark outside. */
export function shatter(n: number, rng: () => number, detail: number): Shard[] {
  const shape = (p: THREE.Vector3) => void p.set(p.x * 0.54, p.y * (p.y > 0 ? 0.33 : 0.21), p.z * 0.39);
  const normal = (p: THREE.Vector3) =>
    new THREE.Vector3(p.x / 0.2916, p.y / (p.y > 0 ? 0.109 : 0.044), p.z / 0.152).normalize();
  const seeds = Array.from({ length: n }, (_, i) => {
    const k = (i + 0.5) / n;
    return new THREE.Vector3((k * 2 - 1) * 0.4, (rng() - 0.5) * 0.3, (i % 2 ? 1 : -1) * (0.08 + rng() * 0.14));
  });
  return seeds.map((s, i) => {
    let faces = ball(detail, shape);
    seeds.forEach((o, j) => {
      if (i === j) return;
      const nrm = o.clone().sub(s).normalize();
      // A slight tilt keeps breaks from looking sawn.
      nrm.add(new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(0.12)).normalize();
      faces = clip(faces, nrm, nrm.dot(o.clone().add(s).multiplyScalar(0.5)));
    });
    const at = new THREE.Vector3();
    let c = 0;
    faces.forEach((f) => f.v.forEach((v) => (at.add(v), c++)));
    at.divideScalar(Math.max(1, c));
    return { geo: toGeometry(faces, at, normal), at };
  });
}

/** A crumb of roughly unit radius with one leftover patch of skin. */
export function crumb(rng: () => number, cuts: number): THREE.BufferGeometry {
  let faces = ball(0, () => {});
  for (let i = 0; i < cuts; i++) {
    const n = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
    faces = clip(faces, n, 0.3 + rng() * 0.4);
  }
  return toGeometry(faces, new THREE.Vector3());
}

/* ---- Material ------------------------------------------------------------------- */

/**
 * Roast colour and surface are computed in bean space, not painted: the hero is
 * seen from a centimetre away, where any texture worth downloading would blur.
 */
export function beanMaterial(tier: Tier, hero: boolean): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.34, specularIntensity: 0.7 });
  const fine = hero || tier === 'high';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aKind; varying vec2 vKind; varying vec3 vBean; varying mat3 vToView; varying float vSeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vKind = aKind; vBean = position; vSeed = 0.;
        #ifdef USE_INSTANCING
          vToView = normalMatrix * mat3(normalize(instanceMatrix[0].xyz), normalize(instanceMatrix[1].xyz), normalize(instanceMatrix[2].xyz));
          vBean *= length(instanceMatrix[0].xyz);
          vSeed = float(gl_InstanceID);
        #else
          vToView = normalMatrix;
        #endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vKind; varying vec3 vBean; varying mat3 vToView; varying float vSeed;
        float bh(vec3 p){ p = fract(p*vec3(.1031,.11369,.13787)); p += dot(p, p.yzx+19.19); return fract((p.x+p.y)*p.z); }
        // Value noise with its gradient: xyz slope, w height in -1..1.
        vec4 bn(vec3 x){
          vec3 i = floor(x), f = fract(x);
          vec3 u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.);
          float a=bh(i), b=bh(i+vec3(1,0,0)), c=bh(i+vec3(0,1,0)), d=bh(i+vec3(1,1,0));
          float e=bh(i+vec3(0,0,1)), g=bh(i+vec3(1,0,1)), h=bh(i+vec3(0,1,1)), k=bh(i+vec3(1,1,1));
          float k1=b-a, k2=c-a, k3=e-a, k4=a-b-c+d, k5=a-c-e+h, k6=a-b-e+g, k7=-a+b+c-d+e-g-h+k;
          return vec4(2.*du*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z, k2+k5*u.z+k4*u.x+k7*u.z*u.x, k3+k6*u.x+k5*u.y+k7*u.x*u.y),
            2.*(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z)-1.);
        }
        vec3 gSlope; float gInner, gAo;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 q = vBean + vSeed*vec3(1.7,2.3,.9);
          gInner = vKind.y;
          float gr = vKind.x;
          // Pleats run tip to tip and wander a little.
          vec4 big = bn(q*vec3(4.,6.,6.));
          vec3 qs = q + .035*big.xyz*vec3(0.,.12,.12);
          vec4 pl = bn(qs*vec3(6.,34.,34.));
          vec4 pl2 = bn(qs*vec3(14.,75.,75.)+7.);
          float ridge = 1.-abs(pl.w);
          vec3 slope = -sign(pl.w)*pl.xyz*vec3(6.,34.,34.)*.0021 + pl2.xyz*vec3(14.,75.,75.)*.0008;
          vec4 grain = ${fine ? 'bn(q*vec3(120.,150.,150.)+3.)' : 'vec4(0.)'};
          slope += grain.xyz*vec3(120.,150.,150.)*.00032;
          vec4 pore = bn(q*46.+11.);
          float pit = smoothstep(.45,.8,pore.w);
          slope -= pore.xyz*46.*.0011*step(.45,pore.w)*(1.-pit);
          float k = big.w*.5+.5;
          vec3 dark = vec3(.036,.0150,.0085), mid = vec3(.078,.0325,.0165), pale = vec3(.135,.062,.031);
          vec3 c = mix(dark, mid, smoothstep(.05,.65,k));
          c = mix(c, pale, smoothstep(.55,1.,k)*.55);
          c *= .86 + .20*ridge*ridge + .10*pl2.w + .12*grain.w;
          c *= 1.-.16*pit;
          // Edges and tips catch more heat in the drum.
          c *= mix(1., .66, smoothstep(.40,.54,abs(vBean.x)));
          // Silverskin: papery, pale, caught at the bottom of the fold.
          float fibre = bn(q*vec3(9.,120.,120.)).w;
          float paper = smoothstep(.66,.96,gr + pl2.w*.12 + pl.w*.08 + fibre*.04);
          float lip = smoothstep(.03,.3,gr)*(1.-paper);
          c = mix(c, c*.42, lip*.8);
          c = mix(c, mix(vec3(.30,.175,.085), vec3(.56,.40,.245), smoothstep(-.5,.6,fibre+pl2.w*.5))*(.86+.12*grain.w), paper*.92);
          // Fresh breaks are lighter, drier and porous.
          vec4 cell = bn(q*38.);
          c = mix(c, vec3(.165,.083,.043)*(.78+.30*cell.w+.16*pore.w), gInner);
          slope = mix(slope, cell.xyz*38.*.006, gInner);
          gSlope = slope * (1.-.5*paper);
          gAo = 1.-.55*smoothstep(.1,.85,gr);
          diffuseColor.rgb *= c;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor + .10*bn(vBean*9.+vSeed).w, .92, max(gInner, smoothstep(.3,.8,vKind.x)));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 g = vToView * gSlope;
          g -= dot(g, normal)*normal;
          normal = normalize(normal - g);
        }`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>
        // Oil fills the finest wrinkles, so its shine is smoother than the skin.
        clearcoatNormal = normalize(mix(clearcoatNormal, normal, .55));`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        material.clearcoat *= (1.-gInner)*(1.-smoothstep(.1,.5,vKind.x))*(.55+.45*smoothstep(-.5,.5,bn(vBean*5.+4.+vSeed).w));`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= gAo;
        reflectedLight.indirectSpecular *= gAo*gAo;`,
      );
  };
  m.customProgramCacheKey = () => `espresso-bean-${fine}`;
  return m;
}
