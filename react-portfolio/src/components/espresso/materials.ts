import * as THREE from 'three';
import type { MatName, PartContext } from './types';
import { normalFromHeight, paint, tileNoise } from './noise';

export interface MaterialKit {
  mat: PartContext['mat'];
  cutMat: PartContext['cutMat'];
  planes: PartContext['planes'];
  dispose(): void;
}

function tex(c: HTMLCanvasElement, srgb: boolean, rx = 1, ry = 1, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Long grain along u, with slow figure and fine pores. Tiles in both axes. */
export function walnutCanvas(w: number, h: number, seed: string) {
  const big = tileNoise(seed + 'a', 4);
  const mid = tileNoise(seed + 'b', 16);
  const streakN = tileNoise(seed + 'd', 4, 64);
  const fine = tileNoise(seed + 'c', 8, 256);
  const poreN = tileNoise(seed + 'e', 32, 256);
  return paint(w, h, (u, v) => {
    const warp = big(u * 4, v * 4) * 1.1 + mid(u * 16, v * 16) * 0.12;
    const ring = 0.5 + 0.5 * Math.sin((v * 5 + warp) * Math.PI * 2);
    const streak = streakN(u * 4, v * 64) * 0.6 + fine(u * 8, v * 256) * 0.4;
    const pore = poreN(u * 32, v * 256);
    const k = 0.18 + ring * ring * 0.26 + streak * 0.42 - (pore > 0.84 ? (pore - 0.84) * 1.6 : 0);
    return [52 + k * 92, 33 + k * 62, 23 + k * 42];
  });
}

export function createMaterials(maxAniso: number): MaterialKit {
  const textures: THREE.Texture[] = [];
  const keep = <T extends THREE.Texture>(t: T) => (textures.push(t), t);

  const n1 = tileNoise('grain', 64);
  const n2 = tileNoise('grain2', 128);
  const grain = keep(tex(normalFromHeight(256, 2.6, (u, v) => n1(u * 64, v * 64) * 0.6 + n2(u * 128, v * 128) * 0.4), false, 3, 3));
  const brushed = tileNoise('brush', 3, 256);
  const brush = keep(
    tex(
      paint(256, 256, (u, v) => {
        const k = 150 + brushed(u * 3, v * 256) * 90;
        return [k, k, k];
      }),
      false, 1, 2, maxAniso,
    ),
  );
  const walnut = keep(tex(walnutCanvas(512, 512, 'walnut'), true, 1, 1, maxAniso));
  const wrinkleN = tileNoise('bean', 8, 24);
  const wrinkle = keep(tex(normalFromHeight(256, 1.6, (u, v) => wrinkleN(u * 8, v * 24) + n1(u * 64, v * 64) * 0.18), false, 1, 1));

  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const phys = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);

  const mat: PartContext['mat'] = {
    steel: std({ color: '#cfcbc4', metalness: 1, roughness: 0.24 }),
    brushed: std({ color: '#c9c5be', metalness: 1, roughness: 0.55, roughnessMap: brush }),
    chrome: std({ color: '#eceae6', metalness: 1, roughness: 0.07 }),
    red: phys({ color: '#961414', metalness: 0.1, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.08 }),
    walnut: phys({ map: walnut, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    rubber: std({ color: '#2c2825', roughness: 0.82 }),
    glass: phys({ color: '#ffffff', transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0, envMapIntensity: 1.6, depthWrite: false }),
    cupRed: phys({ color: '#b51f22', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }),
    cupWhite: phys({ color: '#f6f1e7', roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
    clay: std({ color: '#cfae97', roughness: 0.78 }),
    bean: phys({ color: '#51301f', roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.4, normalMap: wrinkle, normalScale: new THREE.Vector2(0.5, 0.5) }),
    grounds: std({ color: '#4a2d1d', roughness: 0.96, normalMap: grain, normalScale: new THREE.Vector2(1.3, 1.3) }),
    coffee: phys({ color: '#2a1108', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    crema: std({ color: '#b87434', roughness: 0.5 }),
    water: phys({ color: '#cfe6ee', transparent: true, opacity: 0.42, roughness: 0.05, depthWrite: false }),
  };

  // Clear glass shows its reflections, not its fill: let highlights and grazing
  // edges raise the alpha that the base opacity would otherwise hide.
  mat.glass.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float edge = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.);
      diffuseColor.a = clamp(diffuseColor.a * .5 + edge * .45 + dot(totalSpecular, vec3(.33)) * .9, 0., .95);
      #include <opaque_fragment>`,
    );
  };

  const planes = {
    espresso: new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e4),
    grinder: new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4),
  };
  const cuts = new Map<string, THREE.MeshStandardMaterial>();
  const cutMat = (name: MatName, plane: 'espresso' | 'grinder') => {
    const id = `${name}:${plane}`;
    let m = cuts.get(id);
    if (!m) {
      m = mat[name].clone();
      m.clippingPlanes = [planes[plane]];
      m.clipShadows = false;
      m.side = THREE.DoubleSide;
      cuts.set(id, m);
    }
    return m;
  };

  return {
    mat,
    cutMat,
    planes,
    dispose() {
      Object.values(mat).forEach((m) => m.dispose());
      cuts.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
