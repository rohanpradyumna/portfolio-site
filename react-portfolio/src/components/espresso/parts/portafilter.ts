import type * as T from 'three';
import type { Part, PartContext } from '../types';
import { FLOOR, applyPose, keys } from '../timeline';
import { canvas, seeded } from '../noise';

/*
 * Bottomless portafilter. Local origin is the centre of the basket rim, handle
 * along +z. Everything is built from closed section profiles, so the same
 * outline that is spun into metal also draws the flat cap when the film cuts
 * the basket in half at x = 0.
 */

/** Section corner: radius from the axis, height, fillet radius. */
type P = [r: number, y: number, fillet?: number];

const HOLE_PITCH = 0.13;
const HOLE_R = 0.036;
const HOLE_FIELD = 2.6;
const SLOPE = -0.0857;
/** Centre line of neck and handle: straight, dropping gently away from the ring. */
const axisY = (z: number) => -2.2 + SLOPE * (z - 12);

export function createPortafilter(ctx: PartContext): Part {
  const { THREE, tier } = ctx;
  const hi = tier === 'high';
  const SEG = hi ? 88 : 52;
  const trash: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => (trash.push(x), x);

  const group = new THREE.Group();
  const pf = new THREE.Group();
  group.add(pf);
  const caps = new THREE.Group();
  pf.add(caps);

  /* ---- Materials ------------------------------------------------------------ */

  // The bar below reflects as near-black walnut, which turns every downward metal
  // face into brown plastic. Real steel picks up light bounced off the counter, so
  // rays heading well below the horizon get a soft glow. The dark band stays.
  const bounce: T.Material['onBeforeCompile'] = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 bRay = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float bDown = smoothstep(.06, .62, -bRay.y);
      // Two soft vertical sheens, so a turned wall still reads as round.
      float bAz = atan(bRay.x, bRay.z);
      float bSheen = .34 + 1.05 * smoothstep(.72, 1., cos(bAz + .95)) + .6 * smoothstep(.8, 1., cos(bAz - .75)) + .5 * smoothstep(.6, 1., cos(bAz - 2.9));
      bSheen = mix(bSheen, .8, smoothstep(.8, 1., -bRay.y));
      totalEmissiveRadiance += metalnessFactor * vec3(.34, .305, .27) * bDown * bSheen;`,
    );
  };
  const own = (m: T.MeshStandardMaterial) => {
    const c = keep(m.clone());
    if (m.metalness === 1) {
      c.color.set('#d6d3ce');
      c.onBeforeCompile = bounce;
    }
    c.clippingPlanes = [ctx.planes.espresso];
    c.side = THREE.DoubleSide;
    c.clipShadows = true;
    return c;
  };
  const polished = own(ctx.mat.steel);
  polished.roughness = 0.13;
  const satin = own(ctx.mat.steel);
  satin.roughness = 0.3;
  const wood = own(ctx.mat.walnut);
  wood.side = THREE.FrontSide;

  // Cut faces: machined, a touch warmer and flatter than the polished skin so
  // the section reads as a drawing of the part rather than another reflection.
  const [hatch, hg] = canvas(256, 256);
  hg.fillStyle = '#b2bbc6';
  hg.fillRect(0, 0, 256, 256);
  const hr = seeded('pf-hatch');
  for (let i = 0; i < 260; i++) {
    hg.strokeStyle = hr() > 0.5 ? 'rgba(255,253,250,.1)' : 'rgba(70,72,78,.06)';
    hg.lineWidth = 0.5 + hr() * 0.8;
    const y = hr() * 512 - 256;
    // Lines at 45 degrees, wrapped so the tile repeats cleanly.
    for (const o of [0, 256]) {
      hg.beginPath();
      hg.moveTo(0, y + o);
      hg.lineTo(256, y + o + 256);
      hg.stroke();
    }
  }
  const hatchT = keep(new THREE.CanvasTexture(hatch));
  hatchT.wrapS = hatchT.wrapT = THREE.RepeatWrapping;
  hatchT.colorSpace = THREE.SRGBColorSpace;
  hatchT.anisotropy = 8;
  hatchT.repeat.set(0.6, 0.6);
  const cutSteel = keep(new THREE.MeshStandardMaterial({ map: hatchT, metalness: 0.3, roughness: 0.45, side: THREE.DoubleSide }));
  const cutWood = keep(ctx.mat.walnut.clone());
  cutWood.side = THREE.DoubleSide;
  cutWood.roughness = 0.75;

  /* ---- Geometry helpers ----------------------------------------------------- */

  /** Round every corner of a closed profile. Arc ends sit on the flats, which keeps lathe normals crisp. */
  const round = (ps: P[], steps = hi ? 3 : 1): T.Vector2[] => {
    const out: T.Vector2[] = [];
    const n = ps.length;
    for (let i = 0; i < n; i++) {
      const b = new THREE.Vector2(ps[i][0], ps[i][1]);
      const rad = ps[i][2] ?? 0;
      if (!rad) {
        out.push(b);
        continue;
      }
      const u = new THREE.Vector2(ps[(i + n - 1) % n][0], ps[(i + n - 1) % n][1]).sub(b);
      const v = new THREE.Vector2(ps[(i + 1) % n][0], ps[(i + 1) % n][1]).sub(b);
      const cut = Math.min(rad, u.length() * 0.49, v.length() * 0.49);
      const p0 = b.clone().add(u.setLength(cut));
      const p2 = b.clone().add(v.setLength(cut));
      for (let s = 0; s <= steps; s++) {
        const k = s / steps;
        const a = (1 - k) * (1 - k), c = 2 * k * (1 - k), d = k * k;
        out.push(new THREE.Vector2(a * p0.x + c * b.x + d * p2.x, a * p0.y + c * b.y + d * p2.y));
      }
    }
    return out;
  };

  const add = (g: T.BufferGeometry, m: T.Material, parent: T.Object3D = pf) => {
    const o = new THREE.Mesh(keep(g), m);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };

  const lathe = (outline: T.Vector2[], m: T.Material) => add(new THREE.LatheGeometry([...outline, outline[0].clone()], SEG), m);

  /** Flat face on x = 0, from an outline in (z, y). */
  const cap = (outline: T.Vector2[], m: T.Material, x = -0.002) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(outline));
    g.rotateY(-Math.PI / 2);
    g.translate(x, 0, 0);
    const o = add(g, m, caps);
    // The removed half still stands in the shadow map, so cut faces opt out.
    o.castShadow = o.receiveShadow = false;
    return o;
  };
  const mirror = (o: T.Vector2[]) => o.map((p) => new THREE.Vector2(-p.x, p.y)).reverse();
  const spin = (outline: T.Vector2[], m: T.Material, face = cutSteel) => {
    lathe(outline, m);
    // A hair proud of the neck's face, which overlaps it inside the wall.
    cap(outline, face, -0.004);
    cap(mirror(outline), face, -0.004);
  };

  /* ---- Ring and basket -------------------------------------------------------- */

  spin(
    round([
      [3.12, -0.42, 0.04], [3.3, -0.42, 0.03], [3.36, -0.3, 0.03], [3.6, -0.3, 0.09],
      [3.6, -1.02, 0.02], [3.565, -1.05, 0.02], [3.565, -1.11, 0.02], [3.6, -1.14, 0.02],
      [3.6, -2.9, 0.13], [3.22, -2.9, 0.08], [3.12, -2.74, 0.06],
    ]),
    polished,
  );
  // Pressed basket: rolled lip, straight wall, tight corner, then the floor.
  const F = FLOOR;
  const T_ = 0.07;
  spin(
    round([
      [2.9, 0, 0.07], [3.42, 0, 0.09], [3.5, -0.08, 0.06], [3.5, -0.28, 0.05], [3.43, -0.28, 0.03],
      [3.4, -0.1, 0.06], [2.9 + T_, -0.1, 0.09],
      [2.9 + T_, F - T_ + 0.01, 0.16], [HOLE_FIELD + 0.1, F - T_, 0], [HOLE_FIELD + 0.1, F, 0], [2.9, F, 0.1],
    ]),
    satin,
  );

  /* ---- Perforated floor --------------------------------------------------------- */

  // Holes are painted, not cut: at 1.3 mm pitch the coffee behind them is all you
  // would see anyway, and paint does not shimmer the way an alpha test does.
  const N = hi ? 2048 : 1024;
  const FR = HOLE_FIELD + 0.12;
  const px = N / (FR * 2);
  const [colC, cg] = canvas(N, N);
  const [ormC, og] = canvas(N, N);
  cg.fillStyle = '#d3cfc8';
  cg.fillRect(0, 0, N, N);
  og.fillStyle = 'rgb(255,82,255)';
  og.fillRect(0, 0, N, N);
  const rowH = (HOLE_PITCH * Math.sqrt(3)) / 2;
  const rows = Math.ceil(HOLE_FIELD / rowH);
  const jr = seeded('pf-holes');
  for (let j = -rows; j <= rows; j++) {
    for (let i = -24; i <= 24; i++) {
      // Rows run along z so one full row lies on the section plane.
      const z = (i + (j & 1 ? 0.5 : 0)) * HOLE_PITCH;
      const x = j * rowH;
      if (Math.hypot(x, z) > HOLE_FIELD - 0.06) continue;
      const cx = (x + FR) * px, cy = (z + FR) * px;
      const r = HOLE_R * px * (0.96 + jr() * 0.08);
      // Lit far lip and shaded near lip make each hole read as drilled.
      cg.fillStyle = '#f4f1ea';
      cg.beginPath();
      cg.arc(cx + r * 0.16, cy + r * 0.16, r * 1.2, 0, 7);
      cg.fill();
      cg.fillStyle = '#8d857b';
      cg.beginPath();
      cg.arc(cx - r * 0.06, cy - r * 0.06, r * 1.14, 0, 7);
      cg.fill();
      cg.fillStyle = '#160b06';
      cg.beginPath();
      cg.arc(cx, cy, r, 0, 7);
      cg.fill();
      og.fillStyle = 'rgb(255,150,0)';
      og.beginPath();
      og.arc(cx, cy, r, 0, 7);
      og.fill();
    }
  }
  const mapOf = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = keep(new THREE.CanvasTexture(c));
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const orm = mapOf(ormC, false);
  const floorM = own(ctx.mat.steel);
  floorM.color.set('#ffffff');
  floorM.map = mapOf(colC, true);
  floorM.metalnessMap = floorM.roughnessMap = orm;
  floorM.roughness = 1;
  floorM.metalness = 1;
  for (const y of [F - T_, F]) {
    const g = new THREE.CircleGeometry(HOLE_FIELD + 0.1, SEG);
    g.rotateX(y === F ? -Math.PI / 2 : Math.PI / 2);
    // Planar uv in (x, z) so both faces agree with the section below.
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + FR) / (FR * 2), 1 - (pos.getZ(i) + FR) / (FR * 2));
    g.translate(0, y, 0);
    add(g, floorM);
  }
  // Section of the floor: the metal left standing between one row of holes.
  const bars: T.Shape[] = [];
  const span = Math.floor((HOLE_FIELD - 0.06) / HOLE_PITCH);
  for (let i = -span - 1; i <= span; i++) {
    const a = i < -span ? -HOLE_FIELD - 0.1 : i * HOLE_PITCH + HOLE_R;
    const b = i === span ? HOLE_FIELD + 0.1 : (i + 1) * HOLE_PITCH - HOLE_R;
    bars.push(new THREE.Shape([[a, F - T_], [b, F - T_], [b, F], [a, F]].map((q) => new THREE.Vector2(q[0], q[1]))));
  }
  // Coffee showing through the cut row of holes.
  const packed = keep(new THREE.MeshStandardMaterial({ color: '#1a0f09', roughness: 0.5 }));
  cap([[-HOLE_FIELD, F - T_ * 0.8], [HOLE_FIELD, F - T_ * 0.8], [HOLE_FIELD, F], [-HOLE_FIELD, F]].map((q) => new THREE.Vector2(q[0], q[1])), packed, -0.001);
  const barsG = new THREE.ShapeGeometry(bars);
  barsG.rotateY(-Math.PI / 2).translate(-0.004, 0, 0);
  add(barsG, cutSteel, caps).castShadow = false;

  /* ---- Spring wire: a sprung hoop that grips the basket ------------------------- */

  add(new THREE.TorusGeometry(3.045, 0.055, hi ? 8 : 5, SEG).rotateX(Math.PI / 2).translate(0, -1.08, 0), satin);
  for (const s of [-1, 1]) {
    const c = Array.from({ length: 16 }, (_, i) => new THREE.Vector2(s * 3.045 + Math.cos((i / 16) * 6.2832) * 0.055, -1.08 + Math.sin((i / 16) * 6.2832) * 0.055));
    cap(c, cutSteel);
  }

  /* ---- Lugs ------------------------------------------------------------------------ */

  const lugShape = new THREE.Shape();
  const half = 0.27;
  const bev = 0.07;
  lugShape.absarc(0, 0, 4.4 - bev, -half, half, false);
  lugShape.absarc(0, 0, 3.5, half * 1.12, -half * 1.12, true);
  const lugG = new THREE.ExtrudeGeometry(lugShape, {
    depth: 0.7 - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: hi ? 3 : 1, curveSegments: hi ? 14 : 8,
  });
  lugG.rotateX(-Math.PI / 2).translate(0, -0.9 + bev, 0);
  add(lugG, polished);
  add(lugG.clone().rotateY(Math.PI), polished);

  /* ---- Neck and handle --------------------------------------------------------------- */

  type Sect = [z: number, rx: number, ry: number];
  /** Loft ellipses along the handle axis. u runs with the length, so walnut grain does too. */
  const loft = (sects: Sect[], nz: number, m: T.Material, closeEnd = false) => {
    const fx = keys(sects.map((s) => [s[0], s[1]]));
    const fy = keys(sects.map((s) => [s[0], s[2]]));
    const z0 = sects[0][0], z1 = sects[sects.length - 1][0];
    const nr = hi ? 40 : 24;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nz; i++) {
      const z = z0 + ((z1 - z0) * i) / nz;
      for (let j = 0; j <= nr; j++) {
        const a = (j / nr) * Math.PI * 2 - Math.PI / 2;
        pos.push(Math.cos(a) * fx(z), axisY(z) + Math.sin(a) * fy(z), z);
        uv.push(z / 12, j / nr);
        if (i < nz && j < nr) {
          const p = i * (nr + 1) + j;
          idx.push(p, p + 1, p + nr + 1, p + 1, p + nr + 2, p + nr + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Heal the seam: first and last columns are the same edge.
    const nn = g.attributes.normal;
    for (let i = 0; i <= nz; i++) {
      const a = i * (nr + 1), b = a + nr;
      const x = nn.getX(a) + nn.getX(b), y = nn.getY(a) + nn.getY(b), z = nn.getZ(a) + nn.getZ(b);
      const l = Math.hypot(x, y, z) || 1;
      nn.setXYZ(a, x / l, y / l, z / l);
      nn.setXYZ(b, x / l, y / l, z / l);
    }
    add(g, m);
    const top: T.Vector2[] = [], bot: T.Vector2[] = [];
    const steps = closeEnd ? 40 : nz;
    for (let i = 0; i <= steps; i++) {
      const z = z0 + ((z1 - z0) * i) / steps;
      top.push(new THREE.Vector2(z, axisY(z) + fy(z)));
      bot.push(new THREE.Vector2(z, axisY(z) - fy(z)));
    }
    return [...bot, ...top.reverse()];
  };

  /** Collars and end cap: turned parts, tilted onto the handle axis. */
  const turned = (profile: P[], m: T.Material) => {
    const o = lathe(round(profile), m);
    o.position.set(0, axisY(0), 0);
    o.rotation.set(Math.PI / 2 - Math.atan(SLOPE), 0, 0);
    const c = Math.cos(Math.atan(SLOPE)), s = Math.sin(Math.atan(SLOPE));
    // Lathe y becomes distance along the axis; mirrored halves join into one face.
    const pts = round(profile);
    const line = [...pts, ...mirror(pts)].map((p) => new THREE.Vector2(p.y * c - p.x * s, axisY(0) + p.y * s + p.x * c));
    cap(line, cutSteel);
  };

  cap(
    loft([[3.24, 1.62, 1.12], [3.6, 1.36, 1.06], [4.1, 1.02, 0.92], [4.9, 0.78, 0.76], [5.7, 0.76, 0.75], [6.3, 0.9, 0.9], [6.6, 0.97, 0.97]], hi ? 30 : 14, polished),
    cutSteel,
  );
  turned([[0, 6.5], [1.06, 6.5, 0.07], [1.1, 7.02, 0.05], [1.02, 7.06, 0.02], [1.02, 7.14, 0.02], [1.12, 7.18, 0.04], [1.12, 7.5, 0.05], [0, 7.5]], polished);
  const woodOutline = loft(
    [[7.42, 1.06, 1.06], [8.2, 1.08, 1.08], [9.6, 1.2, 1.2], [11.4, 1.36, 1.36], [13.4, 1.4, 1.4], [15.6, 1.32, 1.32], [17.4, 1.18, 1.18], [18.45, 1.1, 1.1]],
    hi ? 36 : 20, wood,
  );
  cap(woodOutline, cutWood);
  turned([[0, 18.38], [1.13, 18.38, 0.05], [1.14, 18.62, 0.12], [0.86, 18.96, 0.2], [0, 19.02]], polished);
  // The threaded rod that holds it together, visible only once it is cut open.
  const rod = [[7.2, 0.3], [15.8, 0.3], [16.1, 0.2]].map(([z, r]) => [new THREE.Vector2(z, axisY(z) - r), new THREE.Vector2(z, axisY(z) + r)]);
  cap([...rod.map((p) => p[0]), ...rod.map((p) => p[1]).reverse()], cutSteel, -0.006);

  /* ---- Anchors ------------------------------------------------------------------------ */

  const anchor = (x: number, y: number, z: number) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    pf.add(o);
    return o;
  };

  return {
    group,
    anchors: { lug: anchor(-4.3, -0.5, 0), handleEnd: anchor(0, axisY(18.9), 18.9), basketUnder: anchor(0, F - T_, 0) },
    update(f) {
      applyPose(pf, f.portafilter);
      caps.visible = f.cut > 0;
    },
    dispose() {
      trash.forEach((x) => x.dispose());
    },
  };
}
