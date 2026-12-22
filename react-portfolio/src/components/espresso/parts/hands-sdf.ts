import type * as T from 'three';

/*
 * Sculpting kit for the hands: a form is a list of tapered round cones that
 * melt into each other, minus whatever the hand is holding. It is evaluated on
 * a sparse grid and polygonised once with surface nets.
 */

export type Field = (x: number, y: number, z: number) => number;

export interface Mesh {
  pos: Float32Array;
  nor: Float32Array;
  /** 0 buried in a crease, 1 open to the sky. */
  ao: Float32Array;
  idx: Uint32Array;
}

const smin = (a: number, b: number, k: number) => {
  const h = k - Math.abs(a - b);
  return h <= 0 ? (a < b ? a : b) : (a < b ? a : b) - (h * h) / (4 * k);
};

/** ax ay az | bax bay baz | r1 r2 | l2 rr a2 il2 | k group bone */
const S = 15;

export class Form {
  private d: number[] = [];
  private n = 0;
  /** How softly each group joins the ones before it. */
  private join: number[] = [];
  carve: Field | null = null;
  /** Fine relief added on top of the smooth form. */
  relief: Field | null = null;
  private act = new Uint16Array(256);
  private na = 0;
  private near = new Float64Array(256);

  group(k: number) {
    return this.join.push(k) - 1;
  }

  /** Round cone from a to b, melted into its own group with radius k. */
  cone(group: number, bone: number, k: number, a: T.Vector3, b: T.Vector3, r1: number, r2: number) {
    const bx = b.x - a.x, by = b.y - a.y;
    let bz = b.z - a.z;
    let l2 = bx * bx + by * by + bz * bz;
    if (l2 < 1e-8) l2 = (bz = 1e-4) * bz;
    // One ball inside the other has no cone between them.
    const rr = Math.max(-0.98, Math.min(0.98, (r1 - r2) / Math.sqrt(l2))) * Math.sqrt(l2);
    this.d.push(a.x, a.y, a.z, bx, by, bz, r1, r1 - rr, l2, rr, l2 - rr * rr, 1 / l2, k, group, bone);
    this.n++;
  }

  ball(group: number, bone: number, k: number, c: T.Vector3, r: number) {
    this.cone(group, bone, k, c, c, r, r);
  }

  private prim(o: number, x: number, y: number, z: number) {
    const d = this.d;
    const px = x - d[o], py = y - d[o + 1], pz = z - d[o + 2];
    const bx = d[o + 3], by = d[o + 4], bz = d[o + 5];
    const l2 = d[o + 8], rr = d[o + 9], a2 = d[o + 10], il2 = d[o + 11];
    const t = px * bx + py * by + pz * bz;
    const s = t - l2;
    const qx = px * l2 - bx * t, qy = py * l2 - by * t, qz = pz * l2 - bz * t;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = t * t * l2, z2 = s * s * l2;
    const k = (rr < 0 ? -1 : 1) * rr * rr * x2;
    if ((s < 0 ? -1 : 1) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - d[o + 7];
    if ((t < 0 ? -1 : 1) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - d[o + 6];
    return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - d[o + 6];
  }

  /** Keep only the cones that can matter within `reach` of a point. */
  private focus(x: number, y: number, z: number, reach: number) {
    let best = 1e9;
    for (let i = 0; i < this.n; i++) {
      const v = this.prim(i * S, x, y, z);
      this.near[i] = v;
      if (v < best) best = v;
    }
    this.na = 0;
    for (let i = 0; i < this.n; i++) if (this.near[i] < best + reach * 2 + 1.1) this.act[this.na++] = i;
  }

  private at(x: number, y: number, z: number, fine: boolean) {
    const d = this.d;
    let total = 1e9, acc = 1e9, g = -1;
    for (let j = 0; j < this.na; j++) {
      const o = this.act[j] * S;
      if (d[o + 13] !== g) {
        if (g >= 0) total = smin(total, acc, this.join[g]);
        g = d[o + 13];
        acc = 1e9;
      }
      acc = smin(acc, this.prim(o, x, y, z), d[o + 12]);
    }
    if (g >= 0) total = smin(total, acc, this.join[g]);
    if (fine) {
      if (this.relief && total < 0.6) total += this.relief(x, y, z);
      if (this.carve) total = -smin(-total, this.carve(x, y, z), 0.28);
    }
    return total;
  }

  /** The bone a point belongs to, and how much it leans on that bone's neighbours. */
  bind(x: number, y: number, z: number, out: Float64Array) {
    out.fill(1e9);
    for (let i = 0; i < this.n; i++) {
      const o = i * S;
      const v = this.prim(o, x, y, z);
      if (v < out[this.d[o + 14]]) out[this.d[o + 14]] = v;
    }
  }

  build(cell: number, cut?: Field): Mesh {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < this.n; i++) {
      const o = i * S;
      const r = Math.max(this.d[o + 6], this.d[o + 7]) + 0.5;
      for (let a = 0; a < 3; a++) {
        const p = this.d[o + a], q = p + this.d[o + 3 + a];
        lo[a] = Math.min(lo[a], p - r, q - r);
        hi[a] = Math.max(hi[a], p + r, q + r);
      }
    }
    const B = 6;
    const nb = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / cell / B) + 1);
    const nx = nb[0] * B + 1, ny = nb[1] * B + 1, nz = nb[2] * B + 1;
    const field = new Float32Array(nx * ny * nz).fill(NaN);
    const vert = new Int32Array(nx * ny * nz).fill(-1);
    const half = (B * cell) / 2;
    const reach = half * 1.7321;
    const blocks: number[] = [];

    for (let bz = 0; bz < nb[2]; bz++) for (let by = 0; by < nb[1]; by++) for (let bx = 0; bx < nb[0]; bx++) {
      const cx = lo[0] + bx * B * cell + half, cy = lo[1] + by * B * cell + half, cz = lo[2] + bz * B * cell + half;
      this.focus(cx, cy, cz, reach);
      if (Math.abs(this.at(cx, cy, cz, true)) > reach + 0.25) continue;
      if (cut && cut(cx, cy, cz) > reach) continue;
      blocks.push(bx, by, bz);
      for (let k = 0; k <= B; k++) for (let j = 0; j <= B; j++) {
        let p = (bz * B + k) * nx * ny + (by * B + j) * nx + bx * B;
        for (let i = 0; i <= B; i++, p++) {
          if (field[p] !== field[p]) {
            const x = cx - half + i * cell, y = cy - half + j * cell, z = cz - half + k * cell;
            const v = this.at(x, y, z, true);
            field[p] = cut ? Math.max(v, cut(x, y, z)) : v;
          }
        }
      }
    }

    const sx = 1, sy = nx, sz = nx * ny;
    const corner = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy];
    const edges = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
    const pos: number[] = [], nor: number[] = [], ao: number[] = [], idx: number[] = [];
    const e = 0.03;

    for (let b = 0; b < blocks.length; b += 3) {
      const x0 = blocks[b] * B, y0 = blocks[b + 1] * B, z0 = blocks[b + 2] * B;
      let ready = false;
      for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
        const p = (z0 + k) * sz + (y0 + j) * sy + x0 + i;
        let mask = 0;
        for (let c = 0; c < 8; c++) if (field[p + corner[c]] < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        let vx = 0, vy = 0, vz = 0, m = 0;
        for (let q = 0; q < 24; q += 2) {
          const a = edges[q], c = edges[q + 1];
          if (((mask >> a) & 1) === ((mask >> c) & 1)) continue;
          const fa = field[p + corner[a]], fc = field[p + corner[c]];
          const t = fa / (fa - fc);
          vx += (a & 1) + ((c & 1) - (a & 1)) * t;
          vy += ((a >> 1) & 1) + (((c >> 1) & 1) - ((a >> 1) & 1)) * t;
          vz += (a >> 2) + ((c >> 2) - (a >> 2)) * t;
          m++;
        }
        if (!ready) {
          this.focus(lo[0] + (x0 + B / 2) * cell, lo[1] + (y0 + B / 2) * cell, lo[2] + (z0 + B / 2) * cell, reach + 0.7);
          ready = true;
        }
        let x = lo[0] + (x0 + i + vx / m) * cell, y = lo[1] + (y0 + j + vy / m) * cell, z = lo[2] + (z0 + k + vz / m) * cell;
        let gx = 0, gy = 0, gz = 0;
        const f = (X: number, Y: number, Z: number) => {
          const v = this.at(X, Y, Z, true);
          return cut ? Math.max(v, cut(X, Y, Z)) : v;
        };
        // Pull each vertex onto the true surface, so outlines stay smooth on a coarse grid.
        const a = f(x + e, y - e, z - e), c = f(x - e, y - e, z + e), g = f(x - e, y + e, z - e), h = f(x + e, y + e, z + e);
        gx = a - c - g + h;
        gy = -a - c + g + h;
        gz = -a + c - g + h;
        const l = Math.hypot(gx, gy, gz) || 1;
        gx /= l;
        gy /= l;
        gz /= l;
        const off = Math.max(-cell * 0.5, Math.min(cell * 0.5, (a + c + g + h) / 4));
        x -= gx * off;
        y -= gy * off;
        z -= gz * off;
        let o = 0;
        for (let q = 0, s = 0.35, w = 0.5; q < 3; q++, s *= 2.1, w *= 0.62) {
          o += (w * Math.max(0, s - this.at(x + gx * s, y + gy * s, z + gz * s, false))) / s;
        }
        vert[p] = pos.length / 3;
        pos.push(x, y, z);
        nor.push(gx, gy, gz);
        ao.push(Math.max(0, 1 - o * 1.05));
      }
    }

    // One quad per grid edge that crosses the surface.
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    };
    for (let b = 0; b < blocks.length; b += 3) {
      for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
        const X = blocks[b] * B + i, Y = blocks[b + 1] * B + j, Z = blocks[b + 2] * B + k;
        const p = Z * sz + Y * sy + X;
        const v = field[p] < 0;
        if (Y && Z && v !== field[p + sx] < 0) quad(vert[p - sy - sz], vert[p - sz], vert[p], vert[p - sy], !v);
        if (X && Z && v !== field[p + sy] < 0) quad(vert[p - sx - sz], vert[p - sx], vert[p], vert[p - sz], !v);
        if (X && Y && v !== field[p + sz] < 0) quad(vert[p - sx - sy], vert[p - sy], vert[p], vert[p - sx], !v);
      }
    }
    soften(pos, nor, ao, idx);
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), ao: new Float32Array(ao), idx: new Uint32Array(idx) };
  }
}

/** A fold tighter than the grid comes out ragged: relax the mesh, but only down in the creases. */
function soften(pos: number[], nor: number[], ao: number[], idx: number[]) {
  const n = ao.length;
  const sum = new Float32Array(n * 7);
  const cnt = new Float32Array(n);
  for (let pass = 0; pass < 3; pass++) {
    sum.fill(0);
    cnt.fill(0);
    for (let i = 0; i < idx.length; i++) {
      const a = idx[i], b = idx[i % 3 === 2 ? i - 2 : i + 1];
      for (let k = 0; k < 3; k++) {
        sum[a * 7 + k] += pos[b * 3 + k];
        sum[a * 7 + 3 + k] += nor[b * 3 + k];
      }
      sum[a * 7 + 6] += ao[b];
      cnt[a]++;
    }
    for (let i = 0; i < n; i++) {
      if (!cnt[i]) continue;
      const w = Math.max(0, Math.min(0.7, (0.72 - ao[i]) * 2.5));
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] += (sum[i * 7 + k] / cnt[i] - pos[i * 3 + k]) * w * 0.6;
        nor[i * 3 + k] += (sum[i * 7 + 3 + k] / cnt[i] - nor[i * 3 + k]) * w;
      }
      const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) nor[i * 3 + k] /= l;
      ao[i] += (sum[i * 7 + 6] / cnt[i] - ao[i]) * 0.5;
    }
  }
}

/** Distance to a turned shape, from its [radius, height] outline, bottom to top. */
export function turnedField(profile: [number, number][]) {
  const n = profile.length;
  return (r: number, y: number) => {
    let d = 1e9;
    let inside = false;
    let pr = 0, py = profile[0][1];
    for (let i = 0; i <= n; i++) {
      const qr = i < n ? profile[i][0] : 0, qy = i < n ? profile[i][1] : profile[n - 1][1];
      const er = qr - pr, ey = qy - py;
      const wr = r - pr, wy = y - py;
      const t = Math.max(0, Math.min(1, (wr * er + wy * ey) / (er * er + ey * ey || 1)));
      const dr = wr - er * t, dy = wy - ey * t;
      d = Math.min(d, dr * dr + dy * dy);
      if (py > y !== qy > y && r < ((qr - pr) * (y - py)) / (qy - py) + pr) inside = !inside;
      pr = qr;
      py = qy;
    }
    return inside ? -Math.sqrt(d) : Math.sqrt(d);
  };
}
