import type * as THREE from 'three';

/*
 * The contract every prop in the espresso film is built against.
 * 1 unit = 1 cm, y up, countertop at y = 0. The whole film is a pure function
 * of
 * (time, run): seek anywhere, in any order, and the frame is identical.
 */

export type Tier = 'high' | 'low';
export type HandPose = 'pinch' | 'tamp' | 'handle';

/** Radians, Euler order YXZ. */
export interface Pose {
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
}

export interface BedState {
  /** Depth of the coffee bed at the wall, in cm, measured from the basket floor. */
  height: number;
  /** How far the middle peaks above the edge, in cm. */
  mound: number;
  /** 1 lumpy, 0 stirred smooth. */
  clump: number;
  /** 1 flat. */
  level: number;
  /** 1 fully tamped. */
  compress: number;
  /** 1 after the tamper's finishing spin. */
  polish: number;
  /** 0 dry, 1 wet all the way to the floor. */
  wetFront: number;
}

export interface FrameState {
  t: number;
  chapter: string;
  reduced: boolean;

  heroBean: Pose;
  portafilter: Pose;
  doseCup: Pose;
  wdt: Pose;
  leveller: Pose;
  tamper: Pose;
  puckScreen: Pose;
  /** Measuring beaker that catches the shot. */
  beaker: Pose;
  cup: Pose;
  hand: { pose: HandPose; presence: number };

  beansG: number;
  ground: number;
  basketG: number;
  burrAngle: number;
  burrSpeed: number;
  bed: BedState;
  forceKg: number;

  paddle: number;
  bar: number;
  headspace: number;
  shotSec: number;
  flow: number;
  yieldG: number;
  blond: number;
  crema: number;
  /** Film second of the pour's own choreography: 70.8 first drops, 84 the pump stops. Draw the pour from this, never from t. */
  pourT: number;
  /** 0 the water moved evenly, 1 nearly all of it went down one hole. Known from the start of the shot. */
  channel: number;
  /** How hard that hole is spraying at this moment, 0 to 1. */
  jet: number;
  coffeeMl: number;
  cremaMl: number;
  grind: 'coarse' | 'right' | 'fine';
  stirred: boolean;
  /** Share of the drink that has left the beaker for the cup, 0 to 1. */
  decant: number;
  /** How hard the beaker is being swirled, 0 to 1. */
  swirl: number;

  /** Cutaways: 0 closed, 1 open. */
  cut: number;
  grindCut: number;
}

export type MatName =
  | 'steel'
  | 'brushed'
  | 'chrome'
  | 'red'
  | 'walnut'
  | 'rubber'
  | 'glass'
  | 'cupRed'
  | 'cupWhite'
  | 'clay'
  | 'bean'
  | 'grounds'
  | 'coffee'
  | 'crema'
  | 'water';

export interface PartContext {
  THREE: typeof THREE;
  tier: Tier;
  /** Shared materials: never mutate or dispose. Clone if you need a variant. */
  mat: Record<MatName, THREE.MeshStandardMaterial>;
  /** Cached double-sided clone clipped by a shared, animated plane. */
  cutMat(name: MatName, plane: 'espresso' | 'grinder'): THREE.MeshStandardMaterial;
  /** The animated planes themselves, for part-owned materials that need clipping. */
  planes: { espresso: THREE.Plane; grinder: THREE.Plane };
  rng(seed: string): () => number;
  /** Any t. Allocates: call at build time or sparingly. */
  sample(t: number): FrameState;
}

export interface Part {
  group: THREE.Object3D;
  /** Named points that HUD callouts attach to. */
  anchors: Record<string, THREE.Object3D>;
  update(f: Readonly<FrameState>): void;
  dispose(): void;
}

export type PartFactory = (ctx: PartContext) => Part | Promise<Part>;
