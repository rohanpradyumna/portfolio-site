import * as THREE from 'three';
import { normalFromHeight, seeded, tileNoise } from '../noise';

/** World size one tile of the crema texture covers, in cm. */
export const CREMA_TILE = 5.8;

const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
const DARK = [88, 52, 29], MID = [142, 95, 59], PALE = [178, 134, 92], FLECK = [60, 32, 18];

/**
 * Crema, painted once: warped hazelnut mottling, dark tiger flecks and a
 * scatter of pinhead bubbles. Alpha holds a coverage threshold, so the foam can
 * gather in streaks over dark coffee instead of fading in all at once.
 */
export function cremaTextures(size: number) {
  const n4 = tileNoise('crema4', 4), n8 = tileNoise('crema8', 8), n16 = tileNoise('crema16', 16);
  const n32 = tileNoise('crema32', 32), n96 = tileNoise('crema96', 96);
  const px = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const u = x / size, v = y / size;
      const wx = n4(u * 4, v * 4) - 0.5, wy = n4(u * 4 + 1.7, v * 4 + 2.3) - 0.5;
      const a = u + wx * 0.24, b = v + wy * 0.24;
      const m = n8(a * 8, b * 8) * 0.36 + n16(a * 16, b * 16) * 0.34 + n32(a * 32, b * 32) * 0.3;
      const k = Math.min(1, Math.max(0, (m - 0.28) * 2.2));
      const fine = n96(u * 96, v * 96);
      let c = k < 0.5 ? mix(DARK, MID, k * 2) : mix(MID, PALE, (k - 0.5) * 2);
      // Flecks follow the same warp as the mottling, so they read as one flow.
      const f = n32(a * 32 + 9.3, b * 32 + 4.1) * 0.65 + n96(a * 96, b * 96) * 0.35;
      c = mix(c, FLECK, Math.min(0.75, Math.max(0, (f - 0.66) * 5)) * (1 - k * 0.5));
      const g = 0.94 + fine * 0.12;
      px[i * 4] = c[0] * g;
      px[i * 4 + 1] = c[1] * g;
      px[i * 4 + 2] = c[2] * g;
      px[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (n4(a * 4 + 0.5, b * 4) * 0.55 + n16(a * 16, b * 16) * 0.3 + f * 0.15 - 0.2) * 1.7));
      height[i] = k * 0.25 + fine * 0.12;
    }
  }
  const r = seeded('crema-bubbles');
  for (let i = 0; i < 700; i++) {
    const rad = (0.5 + 1.7 * r() ** 3) * (size / 512);
    const cx = r() * size, cy = r() * size;
    for (let y = -Math.ceil(rad) - 1; y <= rad + 1; y++) {
      for (let x = -Math.ceil(rad) - 1; x <= rad + 1; x++) {
        const d = Math.hypot(x, y) / rad;
        if (d > 1.15) continue;
        const j = (((Math.floor(cy) + y + size) % size) * size + ((Math.floor(cx) + x + size) % size)) | 0;
        const edge = Math.exp(-((d - 0.9) ** 2) * 30);
        const s = 1 - edge * 0.16 + (d < 0.6 ? 0.1 : 0);
        for (let q = 0; q < 3; q++) px[j * 4 + q] = Math.min(255, px[j * 4 + q] * s);
        height[j] += Math.sqrt(Math.max(0, 1 - d * d)) * 0.5;
      }
    }
  }
  const map = new THREE.DataTexture(px, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  const normal = new THREE.CanvasTexture(
    normalFromHeight(size, 1.5, (u, v) => height[(Math.round(v * size) % size) * size + (Math.round(u * size) % size)]),
  );
  for (const t of [map, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.center.set(0.5, 0.5);
    t.needsUpdate = true;
  }
  return { map, normal };
}

export interface CremaUniforms {
  uCrema: { value: number };
  uPour: { value: number };
  /** Radius of the disc in cm, so the foam keeps its real scale while the disc widens. */
  uSize: { value: number };
  uSpin: { value: number };
  /** 0 calm, 1 stirred into spirals. */
  uSwirl: { value: number };
  uPale: { value: number };
}

export const cremaUniforms = (): CremaUniforms => ({
  uCrema: { value: 0 }, uPour: { value: 0 }, uSize: { value: 1 }, uSpin: { value: 0 }, uSwirl: { value: 0 }, uPale: { value: 0 },
});

/**
 * The top of the drink: dark coffee showing through crema that gathers and closes
 * over. With `inside`, the disc is a loose sheet cut to a glass: the matrix takes
 * it to glass space, and the snippet discards whatever `vGlass` lies outside.
 */
export function cremaMaterial(map: THREE.Texture, normal: THREE.Texture, u: CremaUniforms, inside?: { matrix: THREE.Matrix4; clip: string }) {
  const m = new THREE.MeshPhysicalMaterial({
    map, normalMap: normal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3,
    side: inside ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (inside) m.defines = { ...m.defines, INSIDE: '' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    if (inside) sh.uniforms.uToGlass = { value: inside.matrix };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec2 vDisc; uniform float uSize, uSpin;
        #ifdef INSIDE
          varying vec3 vGlass; uniform mat4 uToGlass;
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vDisc = position.xz;
        #ifdef INSIDE
          vGlass = (uToGlass * vec4(position, 1.)).xyz;
        #endif`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        {
          float cs = cos(uSpin), sn = sin(uSpin);
          vMapUv = vNormalMapUv = mat2(cs, sn, -sn, cs) * vec2(position.x, -position.z) * uSize / ${CREMA_TILE.toFixed(1)} + .5;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vDisc; uniform float uCrema, uPour, uSwirl, uPale; float cover;
        #ifdef INSIDE
          varying vec3 vGlass;
        #endif`)
      .replace(
        '#include <map_fragment>',
        `#ifdef INSIDE
          ${inside?.clip ?? ''}
          float rr = length(vGlass.xz) / 2.;
        #else
          float rr = length(vDisc);
        #endif
        float turn = uSwirl * 2.6 * (1. - rr) * (1. - rr);
        mat2 whirl = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        vec4 foam = textureGrad(map, whirl * (vMapUv - .5) + .5, dFdx(vMapUv), dFdy(vMapUv));
        // Foam is pushed to the wall while the stream lands, so it closes from the outside in.
        float th = 1.12 - uCrema * 1.35 - smoothstep(.45, 1., rr) * .22 * uCrema;
        cover = smoothstep(th - .16, th + .16, foam.a);
        vec3 col = foam.rgb;
        col = mix(col, vec3(.47, .30, .165), smoothstep(.8, .965, rr) * .42);
        col = mix(col, vec3(.45, .27, .13), exp(-rr * rr * 26.) * uPour * .7);
        col = mix(col, vec3(.60, .42, .25), uPale * .45);
        col *= 1. - smoothstep(.955, 1., rr) * .45;
        diffuseColor.rgb = mix(vec3(.022, .007, .0025), col, cover);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.07, roughnessFactor, cover);');
  };
  // The two versions share a class, so the program cache has to be told they differ.
  m.customProgramCacheKey = () => (inside ? 'crema-glass' : 'crema-cup');
  return m;
}
