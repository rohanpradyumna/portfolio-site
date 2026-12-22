import * as THREE from 'three';
import type { FrameState, Part, PartContext, PartFactory, Tier } from './types';
import { createFrame, lerp, sample, sampleInto } from './timeline';
import { BOOK, type Run } from './run';
import { createDirector, type Rect } from './camera';
import { createMaterials } from './materials';
import { createEnvironment, createSet } from './set';
import { seeded } from './noise';
import { createBeans } from './parts/beans';
import { createGrinder } from './parts/grinder';
import { createPortafilter } from './parts/portafilter';
import { createPuck } from './parts/puck';
import { createTools } from './parts/tools';
import { createHands } from './parts/hands';
import { createMachine } from './parts/machine';
import { createGauge } from './parts/gauge';
import { createShot } from './parts/shot';
import { createRuin } from './parts/ruin';

const PARTS: Record<string, PartFactory> = {
  beans: createBeans,
  grinder: createGrinder,
  portafilter: createPortafilter,
  puck: createPuck,
  tools: createTools,
  hands: createHands,
  machine: createMachine,
  gauge: createGauge,
  shot: createShot,
  ruin: createRuin,
};

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  tier: Tier;
  reduced?: boolean;
  onProgress?: (k: number) => void;
  /** Stops the build between parts when the visitor closes the film early. */
  signal?: AbortSignal;
}

export interface Projected {
  x: number;
  y: number;
  visible: boolean;
}

export type Engine = Awaited<ReturnType<typeof createEngine>>;

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

export async function createEngine({ canvas, tier, reduced = false, onProgress, signal }: EngineOptions) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const kit = createMaterials(aniso);
  const env = createEnvironment(renderer);
  const room = createSet(tier === 'high' ? 2048 : 1024, aniso);
  const director = createDirector();

  const scene = new THREE.Scene();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.7;
  scene.add(room.group);

  const ctx: PartContext = { THREE, tier, mat: kit.mat, cutMat: kit.cutMat, planes: kit.planes, rng: seeded, sample };
  const parts: Record<string, Part> = {};
  const names = Object.keys(PARTS);
  let disposed = false;

  const disposeAll = () => {
    if (disposed) return;
    disposed = true;
    Object.values(parts).forEach((p) => p.dispose());
    room.dispose();
    kit.dispose();
    env.dispose();
    renderer.dispose();
    // Free the GPU context now rather than at garbage collection. A canvas that
    // is still on the page (Strict Mode's second mount) gets to keep it.
    setTimeout(() => {
      if (!canvas.isConnected) renderer.forceContextLoss();
    }, 0);
  };

  // Yield between parts so opening the film never freezes the page.
  try {
    for (let i = 0; i < names.length; i++) {
      signal?.throwIfAborted();
      const p = await PARTS[names[i]](ctx);
      parts[names[i]] = p;
      scene.add(p.group);
      onProgress?.((i + 1) / (names.length + 1));
      await nextFrame();
    }
    signal?.throwIfAborted();
  } catch (err) {
    disposeAll();
    throw err;
  }

  const frame: FrameState = createFrame(reduced);
  let W = 1, H = 1;
  let free: Rect = { x: 0, y: 0, w: 1, h: 1 };
  const v = new THREE.Vector3();

  const apply = (t: number, run: Run) => {
    sampleInto(frame, t, run);
    // Parked far away at 0, so nothing is clipped until a cut begins.
    kit.planes.espresso.constant = frame.cut > 0 ? -(44 + lerp(-5, 0, frame.cut)) : 1e4;
    kit.planes.grinder.constant = frame.grindCut > 0 ? lerp(5, 0, frame.grindCut) : 1e4;
    for (const n in parts) parts[n].update(frame);
    room.update(frame);
    director.update(frame, W, H, free);
    room.aim(director.focus.target, director.focus.r);
  };

  const api = {
    frame,
    renderer,
    scene,
    camera: director.camera,
    orbit: director.orbit,
    resize(w: number, h: number, dpr: number, rect: Rect) {
      W = w;
      H = h;
      free = rect;
      const ratio = Math.min(dpr, tier === 'high' ? 2 : 1.5);
      if (canvas.width === Math.floor(w * ratio) && canvas.height === Math.floor(h * ratio)) return;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
    },
    render(t: number, run: Run = BOOK) {
      if (disposed) return;
      apply(t, run);
      renderer.render(scene, director.camera);
    },
    /** Screen position of a named anchor, for HTML callouts. */
    project(name: string, out: Projected): Projected {
      out.visible = false;
      for (const n in parts) {
        const o = parts[n].anchors[name];
        if (!o) continue;
        o.getWorldPosition(v).project(director.camera);
        out.x = (v.x * 0.5 + 0.5) * W;
        out.y = (-v.y * 0.5 + 0.5) * H;
        out.visible = v.z < 1;
        break;
      }
      return out;
    },
    stats() {
      const i = renderer.info;
      return { tris: i.render.triangles, calls: i.render.calls, geometries: i.memory.geometries, textures: i.memory.textures };
    },
    dispose: disposeAll,
  };

  // Compile every shader up front: a hitch on the first cut would break the spell.
  apply(0, BOOK);
  await renderer.compileAsync(scene, director.camera).catch(() => {});
  onProgress?.(1);
  return api;
}
