import * as THREE from 'three';
import { seeded, tileNoise } from '../noise';
import { GLASS } from './beaker-shape';

/*
 * The drink seen through glass. The liquid is one fixed body, the inside of the
 * beaker, and the shader throws away everything above the surface. So it can be
 * tipped, swirled and emptied with a handful of numbers and stays exact.
 */

/** How many times the foam texture goes round the glass, and the size of one tile in cm. */
const AROUND = 5;
const TILE = (Math.PI * 2 * GLASS.inner) / AROUND;

export interface LiquidUniforms {
  /** Liquid's own up, in glass space. */
  uUp: { value: THREE.Vector3 };
  /** Heights along that up: top of the foam, and where foam meets coffee. */
  uTop: { value: number };
  uMid: { value: number };
  /** 0 two clean layers, 1 stirred together. */
  uMix: { value: number };
  uPale: { value: number };
  /** Coffee left clinging to the glass, how high it reached, and whether it was poured. */
  uFilm: { value: number };
  uWet: { value: number };
  uPoured: { value: number };
}

export const liquidUniforms = (): LiquidUniforms => ({
  uUp: { value: new THREE.Vector3(0, 1, 0) }, uTop: { value: 0 }, uMid: { value: 0 }, uMix: { value: 0 },
  uPale: { value: 0 }, uFilm: { value: 0 }, uWet: { value: 0 }, uPoured: { value: 0 },
});

/** R: fine foam cells pressed against the glass. G: slow mottling. B: streaks that hang down. A: a few larger bubbles. */
export function foamTexture(size: number): THREE.DataTexture {
  const cells = (seed: string, n: number) => {
    const r = seeded(seed);
    const at = new Float32Array(n * n * 3).map(() => r());
    return (u: number, v: number): [wall: number, id: number, middle: number] => {
      const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y);
      let a = 9, b = 9, id = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const o = (((yi + j + n) % n) * n + ((xi + i + n) % n)) * 3;
          const d = Math.hypot(xi + i + at[o] - x, yi + j + at[o + 1] - y) / (0.7 + at[o + 2] * 0.6);
          if (d < a) { b = a; a = d; id = at[o + 2]; } else if (d < b) b = d;
        }
      }
      return [b - a, id, a];
    };
  };
  const fine = cells('foam-fine', 74), big = cells('foam-big', 30);
  const n4 = tileNoise('foam4', 4), n12 = tileNoise('foam12', 12), n40 = tileNoise('foam40', 40, 6), n16 = tileNoise('foam16', 16, 4);
  const px = new Uint8Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      const u = x / size, v = y / size;
      const [wall, id] = fine(u, v);
      const [, bid, mid] = big(u, v);
      px[i] = 255 * Math.min(1, Math.min(1, wall * 2.4) * (0.62 + id * 0.38));
      px[i + 1] = 255 * (n4(u * 4, v * 4) * 0.55 + n12(u * 12, v * 12) * 0.45);
      px[i + 2] = 255 * (n16(u * 16, v * 4) * 0.6 + n40(u * 40, v * 6) * 0.4);
      px[i + 3] = bid > 0.55 ? 255 * Math.max(0, 1 - mid / (0.1 + (bid - 0.55) * 0.55)) : 0;
    }
  }
  const t = new THREE.DataTexture(px, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const HEAD = `varying vec3 vP;
uniform vec3 uUp; uniform float uTop, uMid, uMix, uPale, uFilm, uWet, uPoured; uniform sampler2D uFoam;`;

const passPosition = (vs: string) =>
  vs.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');

/** The body of the drink against the glass: dark coffee, and the foam floating on it. */
export function bodyMaterial(foam: THREE.Texture, u: LiquidUniforms) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uFoam: { value: foam } });
    sh.vertexShader = passPosition(sh.vertexShader);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}\nfloat foamy;`)
      .replace(
        '#include <map_fragment>',
        `float deep = uTop - dot(uUp, vP);
        // Surface tension pulls the edge a hair up the glass.
        if (deep < -.035) discard;
        // One seam is unavoidable where the angle wraps. It faces away from every camera.
        float turn = atan(vP.x, vP.z) / 6.2831853 * ${AROUND.toFixed(1)};
        vec2 fuv = vec2(turn + uMix * .35 * sin(deep * 2.6 + turn * 2.5), deep / ${TILE.toFixed(3)});
        vec4 fo = texture2D(uFoam, fuv);
        vec4 slow = texture2D(uFoam, vec2(turn, .37 + deep * .06));
        float thick = max(uTop - uMid, .0001);
        float hang = (slow.b - .5) * (.34 + uMix * 1.5) + (slow.g - .5) * .3;
        float edge = thick + hang * min(1., thick * 2.6);
        float soft = .035 + .09 * min(thick, .5) + uMix * .22;
        foamy = 1. - smoothstep(-soft, soft, deep - edge);
        // Stirring drags threads of foam down into the coffee.
        float thread = smoothstep(.56, .78, texture2D(uFoam, vec2(turn * .5 + deep * .32, deep * .17 + turn * .21)).g);
        foamy = max(foamy, uMix * .6 * thread * exp(-max(0., deep - edge) * .95));
        foamy *= smoothstep(.0, .05, thick);
        float into = clamp(deep / thick, 0., 1.);
        vec3 gold = mix(vec3(.80, .49, .205), vec3(.47, .22, .068), into * into);
        gold = mix(gold, vec3(.86, .60, .32), uPale * .5);
        gold *= .82 + .36 * slow.g;
        gold = mix(gold, gold * vec3(.52, .42, .34), smoothstep(.52, .75, texture2D(uFoam, vec2(turn * 1.0 + .3, deep * .5 + turn * .1)).g) * (.35 + .4 * uMix));
        gold *= .8 + .3 * fo.r;
        // Bigger bubbles: a dark window with a bright skin round it.
        gold *= 1. + smoothstep(.02, .22, fo.a) * mix(.2, -.3, smoothstep(.2, .6, fo.a));
        vec3 brew = mix(vec3(.017, .0052, .0022), vec3(.085, .026, .007), uPale * .8);
        // Just under the foam the coffee is still full of tiny bubbles.
        brew += vec3(.075, .026, .007) * exp(-max(0., deep - edge) * 3.2) * smoothstep(.0, .1, thick);
        diffuseColor.rgb = mix(brew, gold, foamy);`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.12, .5, foamy);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Coffee is only see-through where there is little of it: the sides, and the bottom corner.
        float thin = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.2);
        totalEmissiveRadiance += vec3(.34, .078, .012) * thin * (1. - foamy) * (1. + uPale);
        totalEmissiveRadiance += vec3(.10, .042, .010) * foamy;`,
      );
  };
  return m;
}

/** Shadows must follow the liquid, not the empty glass above it. */
export function bodyShadow(u: LiquidUniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uUp: u.uUp, uTop: u.uTop });
    sh.vertexShader = passPosition(sh.vertexShader);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform vec3 uUp; uniform float uTop;')
      .replace('#include <map_fragment>', 'if (dot(uUp, vP) > uTop) discard;');
  };
  return m;
}

/** What the coffee leaves on the glass once it has been there: a brown tint that drains into legs. */
export function filmMaterial(foam: THREE.Texture, u: LiquidUniforms) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#6b3312', roughness: 0.2, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uFoam: { value: foam } });
    sh.vertexShader = passPosition(sh.vertexShader);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace(
        '#include <map_fragment>',
        `if (uFilm < .004 || dot(uUp, vP) < uTop - .02) discard;
        float turn = atan(vP.x, vP.z) / 6.2831853 * ${AROUND.toFixed(1)};
        vec4 st = texture2D(uFoam, vec2(turn, vP.y * .05));
        // The side it was poured over is wet all the way to the lip.
        float side = smoothstep(.1, .95, -vP.x / ${GLASS.inner.toFixed(1)});
        float reach = uWet + (st.b - .5) * .9 + uPoured * side * 7.;
        float wet = smoothstep(reach + .12, reach - .25, vP.y);
        wet *= smoothstep(.45, .8, vP.y);
        float legs = .35 + .9 * smoothstep(.35, .7, st.b);
        float lace = smoothstep(.62, .85, texture2D(uFoam, vec2(turn * 1.3, vP.y * .3)).g);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.50, .27, .105), lace * .7);
        diffuseColor.a = uFilm * wet * (legs * .5 + lace * .22);`,
      );
  };
  return m;
}
