/* Seeded randomness and small texture helpers shared by every part. */

export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise in 0..1. Periods are in lattice cells, so it repeats after (period, periodY). */
export function tileNoise(seed: string, period: number, periodY = period) {
  const r = seeded(seed);
  const g = new Float32Array(period * periodY);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const w = (n: number) => ((n % period) + period) % period;
  const wy = (n: number) => (((n % periodY) + periodY) % periodY) * period;
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = g[wy(yi) + w(xi)], b = g[wy(yi) + w(xi + 1)];
    const c = g[wy(yi + 1) + w(xi)], d = g[wy(yi + 1) + w(xi + 1)];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Paint every pixel from a function returning [r, g, b] in 0..255. */
export function paint(w: number, h: number, f: (u: number, v: number) => [number, number, number]) {
  const [c, g] = canvas(w, h);
  const img = g.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const p = f(x / w, y / h);
      img.data[i] = p[0];
      img.data[i + 1] = p[1];
      img.data[i + 2] = p[2];
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Tangent-space normal map from a tileable height function. */
export function normalFromHeight(size: number, strength: number, height: (u: number, v: number) => number) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  return paint(size, size, (u, v) => {
    const x = Math.round(u * size), y = Math.round(v * size);
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    return [((dx / l) * 0.5 + 0.5) * 255, ((dy / l) * 0.5 + 0.5) * 255, ((1 / l) * 0.5 + 0.5) * 255];
  });
}

/**
 * Gaussian-looking blur. Canvas has a filter for this, but Safari ignores it,
 * so: shrink, run three box passes over premultiplied pixels, and scale back up.
 */
export function soften(src: HTMLCanvasElement, radius: number): HTMLCanvasElement {
  const k = Math.max(1, Math.floor(radius / 2));
  const w = Math.ceil(src.width / k), h = Math.ceil(src.height / k);
  const [small, g] = canvas(w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  let a = new Float32Array(w * h * 4);
  let b = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 4) {
    const o = img.data[i + 3] / 255;
    for (let c = 0; c < 3; c++) a[i + c] = img.data[i + c] * o;
    a[i + 3] = img.data[i + 3];
  }
  const r = Math.max(1, Math.round(radius / k));
  const pass = (len: number, lines: number, step: number, stride: number) => {
    for (let l = 0; l < lines; l++) {
      for (let c = 0; c < 4; c++) {
        const at = (i: number) => a[(l * stride + Math.max(0, Math.min(len - 1, i)) * step) * 4 + c];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < len; i++) {
          b[(l * stride + i * step) * 4 + c] = sum / (2 * r + 1);
          sum += at(i + r + 1) - at(i - r);
        }
      }
    }
    [a, b] = [b, a];
  };
  for (let n = 0; n < 3; n++) {
    pass(w, h, 1, w);
    pass(h, w, w, 1);
  }
  for (let i = 0; i < a.length; i += 4) {
    const o = a[i + 3] / 255 || 1;
    for (let c = 0; c < 3; c++) img.data[i + c] = a[i + c] / o;
    img.data[i + 3] = a[i + 3];
  }
  g.putImageData(img, 0, 0);
  const [out, og] = canvas(src.width, src.height);
  og.imageSmoothingQuality = 'high';
  og.drawImage(small, 0, 0, src.width, src.height);
  return out;
}
