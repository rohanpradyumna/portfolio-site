/*
 * The beaker as numbers: its profile, what it holds at any level, and where the
 * liquid stands when it is tipped. Pure math, shared by the glass, the drink
 * inside it and the hand that pours it. Local space: base at y 0, spout toward -x.
 */

export const GLASS = { floor: 0.28, inner: 2, outer: 2.13, corner: 0.42, straight: 6.75, rim: 7.15 };
/** The point the coffee leaves from. */
export const LIP = { x: -2.66, y: 7.08 };

/** Inner radius at height y. Opens out a touch under the rolled rim. */
export function innerR(y: number): number {
  const { floor, inner, corner, straight, rim } = GLASS;
  if (y < floor) return 0;
  if (y < floor + corner) return inner - corner + Math.sqrt(corner * corner - (floor + corner - y) ** 2);
  if (y < straight) return inner;
  return inner + 0.1 * Math.min(1, (y - straight) / (rim - straight)) ** 2;
}

const DY = 0.05;
const N = Math.round((GLASS.rim - GLASS.floor) / DY);
const RAD = Float64Array.from({ length: N }, (_, i) => innerR(GLASS.floor + (i + 0.5) * DY));
const VOL = (() => {
  const v = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) v[i + 1] = v[i] + Math.PI * RAD[i] ** 2 * DY;
  return v;
})();
export const CAPACITY = VOL[N];

/** Height of a level surface holding `ml`. 1 ml is 1 cubic cm, so the printed marks are true. */
export function levelOf(ml: number): number {
  const v = Math.max(0, Math.min(CAPACITY, ml));
  let i = 0;
  while (i < N - 1 && VOL[i + 1] < v) i++;
  return GLASS.floor + (i + (v - VOL[i]) / (VOL[i + 1] - VOL[i])) * DY;
}

/** Volume under the plane c*y + s*x = h, summed over slices of cut circles. */
function volumeUnder(c: number, s: number, h: number): number {
  let v = 0;
  for (let i = 0; i < N; i++) {
    const r = RAD[i];
    const k = (h - c * (GLASS.floor + (i + 0.5) * DY)) / s;
    if (k >= r) v += Math.PI * r * r;
    else if (k > -r) v += r * r * Math.acos(-k / r) + k * Math.sqrt(r * r - k * k);
  }
  return v * DY;
}

/**
 * Where the surface stands when the glass leans by an angle with cosine c and
 * sine s: the plane {up . p = h}, with `up` the liquid's own up in glass space.
 */
export function planeHeight(ml: number, c: number, s: number): number {
  const y = levelOf(ml);
  // While the surface clears the corner, a leaning cylinder keeps its level on the axis.
  if (s < 0.12 || (c > 0.1 && y - (s / c) * GLASS.inner > GLASS.floor + GLASS.corner)) return c * y;
  let lo = -GLASS.inner - 1, hi = GLASS.rim + GLASS.inner;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (volumeUnder(c, s, m) < ml) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** How far to tip it so that `ml` is exactly what it can still hold: the surface stands at the lip. */
export function pourTilt(ml: number): number {
  let lo = 0.1, hi = 1.75;
  for (let i = 0; i < 20; i++) {
    const a = (lo + hi) / 2, c = Math.cos(a), s = Math.sin(a);
    if (volumeUnder(c, s, c * (LIP.y + 0.05) + s * LIP.x) > ml) lo = a;
    else hi = a;
  }
  return (lo + hi) / 2;
}
