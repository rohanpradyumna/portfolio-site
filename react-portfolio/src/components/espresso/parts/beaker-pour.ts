import * as THREE from 'three';
import type { FrameState } from '../types';
import { POUR, pourRate } from '../decant';
import { clamp01, lerp } from '../timeline';
import { tubeGrid } from './beaker-tube';
import type { Workshop } from './tools-lib';

/*
 * The thin stream from the spout to the cup. Every slice of it left the lip at
 * its own moment and has been falling freely since, so it starts, thins and
 * lets go by itself.
 */

const G = 981;
/** Speed off the lip, cm a second. */
const V0 = 20;
const DRIP = 95.78;

export function createDecantStream(w: Workshop, material: THREE.Material, high: boolean) {
  const group = new THREE.Group();
  const INNER = 7, ROWS = INNER + (high ? 34 : 22), COLS = high ? 16 : 10;
  const tube = tubeGrid(ROWS, COLS);
  const mesh = w.mesh(tube.g, material, group);
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  const drip = w.mesh(new THREE.SphereGeometry(1, 10, 8), material, group);
  const { P, UV } = tube;

  return {
    group,
    /** `lip` is the spout in world space, `surface` the height of the coffee in the cup, `slope` how steeply the spout runs down to the lip. */
    update(f: Readonly<FrameState>, lip: THREE.Vector3, surface: number, ml: number, slope: number) {
      const t = f.t;
      const fall = Math.sqrt(Math.max(0.01, 2 * (lip.y - surface)) / G);
      const from = Math.max(0, t - POUR.to), to = Math.min(fall, t - POUR.from);
      mesh.visible = to > 0.004 && from < fall && ml > 0.5;
      if (mesh.visible) {
        for (let i = 0; i <= ROWS; i++) {
          const inside = i < INNER;
          const k = inside ? i / INNER : (i - INNER) / (ROWS - INNER);
          const tau = inside ? from : lerp(from, to, k);
          // Amount that left the lip when this slice did.
          const q = Math.max(0, pourRate(t - tau) * ml);
          const vy = G * tau, v = Math.hypot(V0, vy);
          const d = V0 * tau + 0.5 * G * tau * tau;
          let r = Math.sqrt(q / (Math.PI * v));
          // A weak stream gathers into beads.
          r *= 1 + 0.45 * (1 - clamp01((r - 0.05) / 0.09)) * Math.sin(d * 5.2 - t * 60) * clamp01(d);
          r *= 1 + 0.05 * Math.sin(d * 3.1 - t * 41);
          // It leaves the spout as a sheet and pulls itself round.
          const flat = Math.exp(-d / 0.55);
          let wide = r * (1 + 0.75 * flat + 0.22 * Math.exp(-d / 2) * Math.cos(d * 3.4));
          let thick = (r * r) / Math.max(wide, 1e-4);
          let x = lip.x - V0 * tau, y = lip.y - 0.5 * G * tau * tau, z = lip.z;
          let nx = vy / v, ny = -V0 / v;
          if (inside) {
            // Back up the spout, along the surface of the coffee.
            const run = from > 0 ? 0 : (1 - k) * 1.7;
            x += run;
            y += 0.012 + run * slope;
            wide = lerp(wide, 0.4, clamp01(run * 1.6));
            thick = lerp(thick, 0.035, clamp01(run * 1.6));
            const bend = clamp01(run * 3);
            nx = lerp(nx, 0, bend);
            ny = lerp(ny, -1, bend);
          } else {
            z += 0.05 * Math.sin(t * 5 + d * 0.5) * clamp01(d / 4);
            if (i === INNER && from > 0) wide = thick = 0;
          }
          if (to < fall && i === ROWS) wide = thick = 0;
          for (let j = 0; j <= COLS; j++) {
            const a = (j / COLS) * Math.PI * 2, o = i * tube.stride + j;
            const side = Math.cos(a) * thick, across = Math.sin(a) * wide;
            P[o * 3] = x + nx * side;
            P[o * 3 + 1] = y + ny * side;
            P[o * 3 + 2] = z + across;
            UV[o * 2] = (j / COLS) * 0.4;
            UV[o * 2 + 1] = (t - tau) * 1.7;
          }
        }
        tube.flush();
      }
      const age = t - DRIP, y = lip.y - 0.12 - (age > 0 ? 0.5 * G * age * age : 0);
      const swell = 0.12 * clamp01((age + 0.09) / 0.09);
      drip.visible = swell > 0 && y > surface && ml > 0.5;
      drip.position.set(lip.x - (age > 0 ? 3 * age : 0), y, lip.z);
      drip.scale.set(swell, swell * 1.25, swell);
    },
  };
}
