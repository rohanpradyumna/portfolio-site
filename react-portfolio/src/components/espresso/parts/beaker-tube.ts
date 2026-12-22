import * as THREE from 'three';

/** Regular grid mesh rewritten each frame. Normals come from its own neighbours. Columns wrap round. */
export function tubeGrid(rows: number, cols: number, sheets = 1) {
  const stride = cols + 1;
  const per = (rows + 1) * stride;
  const pos = new THREE.BufferAttribute(new Float32Array(per * sheets * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const nor = new THREE.BufferAttribute(new Float32Array(per * sheets * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array(per * sheets * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const idx: number[] = [];
  for (let s = 0; s < sheets; s++) {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = s * per + i * stride + j, b = a + stride;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', pos);
  g.setAttribute('normal', nor);
  g.setAttribute('uv', uv);
  g.setIndex(idx);
  const P = pos.array as Float32Array, N = nor.array as Float32Array;
  const flush = () => {
    for (let s = 0; s < sheets; s++) {
      for (let i = 0; i <= rows; i++) {
        const up = s * per + Math.max(0, i - 1) * stride, dn = s * per + Math.min(rows, i + 1) * stride;
        for (let j = 0; j <= cols; j++) {
          const l = (j - 1 + cols) % cols, r = (j + 1) % cols;
          const row = s * per + i * stride;
          const a = (row + l) * 3, b = (row + r) * 3, c = (up + j) * 3, d = (dn + j) * 3;
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
          const vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2];
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const q = 1 / (Math.hypot(nx, ny, nz) || 1);
          nx *= q; ny *= q; nz *= q;
          const o = (row + j) * 3;
          N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
        }
      }
    }
    pos.needsUpdate = nor.needsUpdate = uv.needsUpdate = true;
  };
  return { g, P, UV: uv.array as Float32Array, stride, per, flush };
}
