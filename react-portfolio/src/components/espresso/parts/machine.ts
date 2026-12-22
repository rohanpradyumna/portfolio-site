import type { PartFactory } from '../types';
import { canvas, soften } from '../noise';
import { arc, block, boxUV, createBag, crown, dropStudio, pipe, setCoarse, slab, takeStudio, turn, weighted, type P2 } from './machineKit';

/*
 * The coffee-machine sticker, built for real: flared red housing with a steel
 * fascia, dark bay, red tray base on four stub feet, two exposed groups.
 * Drawn around x = 0 and shifted to the machine's centre at the end, except the
 * groups, which are drawn around their own axis.
 */
const CX = 58;
const GROUPS = [44, 72];
const DEG = Math.PI / 180;

const mirror = (half: P2[]): P2[] => [...half, ...half.map(([x, y, r]): P2 => [-x, y, r]).reverse()];

export const createMachine: PartFactory = ({ THREE, tier, mat, cutMat, planes }) => {
  const hi = tier === 'high';
  setCoarse(!hi);
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const bag = createBag();
  trash.push(bag);

  /* ---- Materials --------------------------------------------------------- */

  const envMap = takeStudio();
  trash.push({ dispose: dropStudio });
  const grain = mat.brushed.roughnessMap;
  const red = own(
    new THREE.MeshPhysicalMaterial({ color: '#760a0c', roughness: 0.55, clearcoat: 1, clearcoatRoughness: 0.04, envMap, envMapIntensity: 1 }),
  );
  const fasciaM = own(
    new THREE.MeshPhysicalMaterial({ color: '#dedad4', metalness: 1, roughness: 0.46, roughnessMap: grain, anisotropy: 0.75, envMap, envMapIntensity: 0.95 }),
  );
  const brushed = own(new THREE.MeshStandardMaterial({ color: '#d2cec7', metalness: 1, roughness: 0.55, roughnessMap: grain, envMap, envMapIntensity: 0.8 }));
  const enamel = own(new THREE.MeshPhysicalMaterial({ color: '#4c4a47', roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.25, envMap, envMapIntensity: 0.6 }));
  const dark = own(new THREE.MeshStandardMaterial({ color: '#191613', roughness: 0.7, metalness: 0.2 }));
  const polished = own(new THREE.MeshStandardMaterial({ color: '#dfdcd6', metalness: 1, roughness: 0.12, envMap, envMapIntensity: 0.85 }));
  // Against a bright wall real glass is drawn by its dark edges.
  const tumbler = own(new THREE.MeshPhysicalMaterial({ color: '#dfe6e2', transparent: true, opacity: 0.07, roughness: 0.03, envMap, envMapIntensity: 1, depthWrite: false }));
  tumbler.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.2);
      outgoingLight = mix(outgoingLight, vec3(.16,.17,.15) + totalSpecular * .6, rim * .8);
      diffuseColor.a = clamp(opacity + rim * .55 + dot(totalSpecular, vec3(.33)) * .7, 0., .92);
      #include <opaque_fragment>`,
    );
  };

  /* ---- Upper housing ----------------------------------------------------- */

  const housing = mirror([[29.4, 34, 0.5], [31, 36.9, 0.7], [29.3, 50, 2.4]]);
  const window_ = mirror([[28.5, 36.7, 0.8], [27.7, 48.2, 1]]);
  const inset = mirror([[29, 34.4, 0.4], [30.5, 36.9, 0.6], [28.9, 49.6, 2.1]]);
  bag.add(red, crown(slab(housing, 2, -5, 0.24, [window_], hi ? 5 : 3, 8), 'z', 0.16));
  bag.add(dark, slab(inset, 39, -6.6, 0.05, [], 1));
  bag.add(red, slab(housing, 19, -7.25, 0.18, [], hi ? 4 : 2, 8));
  bag.add(red, slab(housing, 19.4, -26.5, 0.18, [], hi ? 4 : 2, 8));
  // A tighter, longer grain than the shared one: the gauge shot is a macro of this panel.
  const plate = crown(slab(mirror([[28.7, 36.5, 0.8], [27.9, 48.4, 1]]), 0.6, -5.55, 0.05, [], 1), 'z', 0.12);
  const puv = plate.attributes.uv;
  for (let i = 0; i < puv.count; i++) puv.setXY(i, puv.getX(i) * 0.8, puv.getY(i) * 2.6);
  bag.add(fasciaM, plate);

  // Four dark windows between the dials, as on the sticker.
  for (let i = 0; i < 4; i++) {
    const x = -11.7 + i * 7.8;
    const pill = (w: number, h: number): P2[] => [[x + w, 42 - h, h], [x + w, 42 + h, h], [x - w, 42 + h, h], [x - w, 42 - h, h]];
    bag.add(polished, slab(pill(1.95, 0.72), 0.3, -5.38, 0.09, [pill(1.62, 0.42)], 2, 6));
    bag.add(dark, slab(pill(1.7, 0.5), 0.1, -5.5, 0.02, [], 1, 5));
  }

  // Side panels hang on the flared flanks with a shadow gap around them.
  const screws: [number, number, number, number, number, number, number][] = [];
  const lean = Math.atan2(1.7, 13.1);
  for (const s of [-1, 1]) {
    const p = slab([[15.5, -4.6, 0.9], [15.5, 4.6, 0.9], [-15.5, 4.6, 0.9], [-15.5, -4.6, 0.9]], 0.5, 0.5, 0.16, [], 4, 7);
    crown(p, 'z', 0.14).rotateX(-lean).rotateY((s * Math.PI) / 2).translate(s * 30.12, 43.4, -26.5);
    bag.add(red, p);
    for (const u of [-14, 14]) for (const v of [-3.3, 3.3]) {
      screws.push([s * (30.12 - v * Math.sin(lean) + 0.5), 43.4 + v, -26.5 + u, s, lean, 0, 1]);
    }
  }

  // Cup tray and rail.
  bag.add(brushed, block(0, 50.12, -25.5, 54, 0.5, 37, 0.24, 0.08));
  const railY = 52.6;
  const rail: [number, number, number][] = [[-26, railY, -42.5], [-26, railY, -8.5], [26, railY, -8.5], [26, railY, -42.5]];
  bag.add(polished, pipe(rail, 1.6, 0.26, hi ? 9 : 5, hi ? 12 : 8));
  for (const x of [-24, -8, 8, 24]) bag.add(polished, turn([[0, 50.3], [0.42, 50.3, 0.08], [0.42, 50.6, 0.1], [0.2, 50.8], [0.2, railY]], 12).translate(x, 0, -8.5));
  for (const x of [-26, 26]) for (const z of [-20, -32]) bag.add(polished, turn([[0, 50.3], [0.42, 50.3, 0.08], [0.42, 50.6, 0.1], [0.2, 50.8], [0.2, railY]], 12).translate(x, 0, z));

  /* ---- Bay --------------------------------------------------------------- */

  bag.add(enamel, block(0, 22.4, -30.4, 57, 23.6, 31.2, 0.6, 0.12));
  // Light never reaches the top of the bay, and the environment does not know that.
  const [bc, bg] = canvas(1024, 512);
  bg.fillStyle = '#827f80';
  bg.fillRect(0, 0, 1024, 512);
  const shade = bg.createLinearGradient(0, 0, 0, 512);
  shade.addColorStop(0, 'rgba(14,12,10,.74)');
  shade.addColorStop(0.32, 'rgba(14,12,10,.4)');
  shade.addColorStop(0.7, 'rgba(14,12,10,.05)');
  shade.addColorStop(1, 'rgba(14,12,10,.35)');
  bg.fillStyle = shade;
  bg.fillRect(0, 0, 1024, 512);
  const bayT = own(new THREE.CanvasTexture(bc));
  bayT.colorSpace = THREE.SRGBColorSpace;
  const bayM = own(new THREE.MeshStandardMaterial({ map: bayT, roughness: 0.4, metalness: 0.4, envMap, envMapIntensity: 0.6 }));
  for (const s of [-1, 1]) {
    const p = block(s * 14, 22.4, -14.3, 27.7, 22.4, 0.6, 0.5, 0.12, 3);
    const pos = p.attributes.position, uv = p.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 56 + 0.5, (pos.getY(i) - 11) / 23);
    bag.add(bayM, crown(p, 'z', 0.1));
    for (const x of [1.2, 26.8]) for (const y of [12.4, 32.4]) screws.push([s * x, y, -14, 0, 0, 1, 0.8]);
  }

  /* ---- Base, tray and feet ------------------------------------------------ */

  const apron = mirror([[31.4, 5, 0.4], [33, 7.7, 0.6], [33, 11, 0.6]]);
  bag.add(red, crown(slab(apron, 1.8, 11, 0.26, [], hi ? 6 : 3, 8), 'z', 0.42));
  bag.add(polished, slab(mirror([[30.6, 9.05, 0.14], [30.6, 9.4, 0.14]]), 0.3, 11.1, 0.1, [], 3, 5));
  bag.add(dark, slab(mirror([[31, 5.4], [32.6, 7.8], [32.6, 9]]), 55, 9.3, 0.05, [], 1));
  for (const s of [-1, 1]) {
    const f: P2[] = [[31.4, 5, 0.4], [33, 7.7, 0.6], [33, 11, 0.45], [31.7, 11, 0.45], [31.7, 7.9, 0.2], [30, 5, 0.1]];
    const o = s > 0 ? f : f.map(([x, y, r]): P2 => [-x, y, r]).reverse();
    bag.add(red, slab(o, 23, 9, 0.18, [], 3, 6), slab(o, 31.7, -14.25, 0.18, [], 3, 6));
  }
  // Tray liner, then the grate the cups stand on.
  bag.add(brushed, block(0, 7.4, -2.4, 63.2, 0.5, 23.4, 0.1, 0.05));
  bag.add(polished, block(0, 10.2, 8.86, 63.2, 0.9, 0.5, 0.15, 0.1), block(0, 10.2, -13.4, 63.2, 0.9, 0.5, 0.15, 0.1));
  for (const s of [-1, 1]) bag.add(polished, block(s * 31.4, 10.2, -2.3, 0.5, 0.9, 22, 0.15, 0.1));
  for (const z of [-8, -2.3, 3.4]) bag.add(polished, block(0, 9.2, z, 62, 0.4, 0.5, 0.05, 0.05, 1));
  bag.add(brushed, block(0, 10.6, -30, 63.2, 0.4, 32, 0.1, 0.05));

  const barG = own(block(0, 9.7, -2.28, 0.42, 0.6, 21.8, 0.19, 0.08, 1));
  const N = 68;
  const grate = own(new THREE.InstancedMesh(barG, polished, N));
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) grate.setMatrixAt(i, m4.makeTranslation(CX - 30.8 + (i * 61.6) / (N - 1), 0, 0));
  grate.castShadow = grate.receiveShadow = true;
  group.add(grate);

  for (const x of [-26.5, 26.5]) for (const z of [6, -40]) {
    bag.add(polished, turn([[0, 1.7], [2.5, 1.7, 0.12], [2.5, 4.1, 0.2], [2.9, 4.4, 0.1], [2.9, 5.4], [0, 5.4]], hi ? 48 : 28).translate(x, 0, z));
    bag.add(mat.rubber, turn([[0, 0], [2.75, 0, 0.2], [2.6, 1.75, 0.2], [0, 1.75]], hi ? 32 : 20).translate(x, 0, z));
  }

  // Contact shade under the body: the key light alone leaves it hovering.
  const [ac, ag] = canvas(256, 256);
  ag.fillStyle = '#1a0d06';
  ag.fillRect(48, 48, 160, 160);
  const shadeT = own(new THREE.CanvasTexture(soften(ac, 16)));
  shadeT.colorSpace = THREE.SRGBColorSpace;
  const shadeM = own(new THREE.MeshBasicMaterial({ map: shadeT, transparent: true, opacity: 0.55, depthWrite: false }));
  const under = new THREE.Mesh(own(new THREE.PlaneGeometry(98, 86)), shadeM);
  under.rotation.x = -Math.PI / 2;
  under.position.set(CX, 0.03, -17);
  under.renderOrder = -1;
  group.add(under);

  /* ---- Steam wands -------------------------------------------------------- */

  for (const s of [-1, 1]) {
    bag.add(polished, new THREE.SphereGeometry(1.05, 24, 16).translate(s * 26.6, 33.3, -9));
    bag.add(polished, turn([[0, 32.6], [1.35, 33.4, 0.1], [1.35, 34.2], [0, 34.2]], 32).translate(s * 26.6, 0, -9));
    bag.add(polished, pipe([[s * 26.6, 33.3, -9], [s * 26.4, 26, -7.2], [s * 27.6, 23, -6.2], [s * 27.6, 15.2, -5.4]], 2, 0.42, hi ? 9 : 5, hi ? 16 : 8));
    bag.add(mat.rubber, pipe([[s * 27.6, 21.4, -6.02], [s * 27.6, 20, -5.89], [s * 27.6, 18, -5.69]], 0.4, 0.6, 1, 14));
    bag.add(polished, turn([[0, 14.4], [0.3, 14.4, 0.1], [0.5, 15, 0.1], [0.5, 15.9, 0.1], [0, 15.9]], 20).translate(s * 27.6, 0, -5.36));
  }

  /* ---- Mugs and glasses on top -------------------------------------------- */

  for (const [x, turnY] of [[-17.5, 0.12], [-1.5, -0.1]]) {
    const parts = [
      turn([[0, 0], [3, 0, 0.2], [4.3, 0.9, 1.6], [4.55, 8.9, 0.1]], hi ? 56 : 32, hi ? 8 : 5),
      pipe([[4, 7.4, 0], [7.3, 7.6, 0], [7.4, 2.5, 0], [4, 2.1, 0]], 2.1, 0.55, hi ? 12 : 6, hi ? 16 : 10),
    ];
    const inner = turn([[4.55, 8.86], [4.5, 9.02, 0.08], [4.3, 9.02, 0.08], [4.05, 1.4, 1.4], [0, 0.6]], hi ? 48 : 28, 3);
    for (const g of parts) bag.add(mat.cupRed, g.rotateY(turnY).translate(x, 50.36, -13.6));
    bag.add(mat.cupWhite, inner.translate(x, 50.36, -13.6));
  }
  for (const x of [13.6, 22.2]) {
    bag.add(tumbler, turn([[3.75, 0.05], [3.9, 0.05, 0.06], [3, 9.4, 0.4], [0, 9.4]], hi ? 40 : 24).translate(x, 50.36, -13.4));
    bag.add(tumbler, turn([[0, 8.2], [2.8, 8.2, 0.5], [3.7, 0.05]], hi ? 40 : 24).translate(x, 50.36, -13.4));
  }

  const body = new THREE.Group();
  body.position.x = CX;
  bag.bake(body);
  group.add(body);

  /* ---- Groups ------------------------------------------------------------- */

  const bodyP: P2[] = [
    [0, 26.1], [2.94, 26.1], [2.94, 26.75], [3.66, 26.75], [3.66, 26], [4.9, 26], [4.9, 29.75, 0.4], [4.2, 29.9], [4.2, 30.15],
    [4.4, 30.2, 0.08], [4.4, 35.05, 0.05], [4.3, 35.12], [4.3, 35.24], [4.4, 35.31, 0.05], [4.4, 36.5, 0.8], [0, 36.5],
  ];
  // The lower lip: a flange with two gaps the lugs rise through, and two ramps
  // that pull the portafilter up as it turns. Angles run from +x toward +z.
  const flange: P2[] = [[4.5, 26.06], [4.5, 25.45], [3.76, 25.45, 0.05], [3.76, 25.2, 0.05], [4.9, 25.2, 0.14], [4.9, 26.06]];
  // Where the portafilter's neck sweeps past there is wall only, cut a little higher.
  const front: P2[] = [[4.5, 26.06], [4.5, 25.36, 0.05], [4.9, 25.36, 0.14], [4.9, 26.06]];
  const ramp: P2[] = [[4.5, 26.06], [4.5, 25.05], [3.76, 25.05, 0.05], [3.76, 24.5, 0.1], [4.72, 24.5, 0.2], [4.9, 25.1, 0.2], [4.9, 26.06]];
  // They start and end on the lathe's own facets, or hairline cracks show where they meet.
  const lips = (segs: number) => {
    const [r0, r1, w0, w1] = segs === 96 ? [-33.75, 26.25, 63.75, 146.25] : [-30, 22.5, 67.5, 150];
    const facet = 360 / segs;
    const out = [];
    for (const o of [0, 180]) {
      out.push(arc(o ? flange : front, w0 + o, w1 + o, Math.round((w1 - w0) / facet)));
      out.push(arc(ramp, r0 + o, r1 + o, Math.round((r1 - r0) / facet), (i, k) => (i > 0 && i < 14 ? -0.34 * Math.max(0, k - 0.45) : 0)));
    }
    return out;
  };

  const steelCut = own(polished.clone());
  steelCut.clippingPlanes = [planes.espresso];
  steelCut.side = THREE.DoubleSide;
  const meshT = own(new THREE.CanvasTexture(screenCanvas(hi ? 512 : 256)));
  meshT.colorSpace = THREE.SRGBColorSpace;
  const screenM = own(new THREE.MeshStandardMaterial({ map: meshT, metalness: 0.9, roughness: 0.34, side: THREE.DoubleSide }));
  const screenCut = own(screenM.clone());
  screenCut.clippingPlanes = [planes.espresso];

  const paddles: InstanceType<typeof THREE.Group>[] = [];
  GROUPS.forEach((gx, gi) => {
    const metal = gi ? polished : steelCut;
    // The far group is never seen close.
    const segs = hi && !gi ? 96 : 48;
    const holder = new THREE.Group();
    holder.position.x = gx;
    const b = createBag();
    trash.push(b);
    b.add(metal, turn(bodyP, segs), ...lips(segs));
    const neck = slab([[2.8, 30.5, 0.9], [2.8, 33.88, 0.9], [-2.8, 33.88, 0.9], [-2.8, 30.5, 0.9]], 11, -3, 0.05, [], 1, 8);
    b.add(metal, neck);
    b.add(metal, block(0, 32.2, -13.6, 7.6, 4, 0.7, 0.9, 0.14, 3));
    b.add(gi ? mat.rubber : cutMat('rubber', 'espresso'), turn([[2.94, 26], [3.64, 26, 0.06], [3.64, 26.72], [2.94, 26.72]], 48));
    b.add(metal, turn([[2.86, 25.5], [2.9, 25.5], [2.9, 26.1]], segs));
    const mesh = weighted(new THREE.CircleGeometry(2.87, segs)).rotateX(Math.PI / 2).translate(0, 25.5, 0);
    b.add(gi ? screenM : screenCut, mesh);
    b.add(metal, turn([[0, 25.32], [0.2, 25.32], [0.42, 25.36, 0.05], [0.42, 25.5]], 24));
    // Cap plate, hub and bolts sit above every section shot, so they stay whole.
    b.add(polished, turn([[3.6, 36.45], [3.6, 36.95, 0.16], [0, 36.95]], segs));
    b.add(polished, turn([[1.75, 36.9], [1.75, 37.5, 0.15], [1.3, 37.6, 0.1], [1.3, 38.0, 0.05], [0, 38.0]], hi ? 48 : 28).translate(0, 0, 1));
    b.bake(holder);
    group.add(holder);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.52;
      screws.push([gx - CX + Math.cos(a) * 2.95, 36.95, Math.sin(a) * 2.95, 0, 1, 0, 1]);
    }

    const pad = new THREE.Group();
    pad.position.set(gx, 38, 1);
    const pb = createBag();
    trash.push(pb);
    pb.add(polished, turn([[0, 0.03], [1.3, 0.03, 0.08], [1.3, 0.75, 0.22], [0, 0.95]], hi ? 48 : 28));
    pb.add(polished, turn([[0, 0], [0.42, 0], [0.36, 1.6], [0.36, 2.2], [0, 2.2]], 20).rotateX(Math.PI / 2).translate(0, 0.42, 0.8));
    const grip = turn([[0, 0], [0.5, 0, 0.08], [0.62, 0.3, 0.2], [0.85, 2.4, 0.9], [0.72, 3.5, 0.5], [0, 3.7]], hi ? 32 : 20, 6);
    pb.add(mat.walnut, boxUV(grip.rotateX(Math.PI / 2).translate(0, 0.42, 2.75), 9));
    pb.add(polished, turn([[0, 0], [0.62, 0, 0.06], [0.62, 0.35, 0.06], [0, 0.35]], 24).rotateX(Math.PI / 2).translate(0, 0.42, 2.5));
    pb.bake(pad);
    group.add(pad);
    paddles.push(pad);
  });
  paddles[1].rotation.y = -50 * DEG;

  /* ---- The other group's portafilter -------------------------------------- */

  {
    const b = createBag();
    trash.push(b);
    b.add(polished, turn([[0, 22.6], [2.2, 22.6, 0.4], [3.6, 23.3, 0.3], [3.6, 25.7]], hi ? 64 : 36));
    b.add(polished, turn([[0, 20.9], [0.75, 20.9, 0.1], [0.75, 22.7]], 24));
    for (const s of [-1, 1]) b.add(polished, pipe([[0, 21.5, 0], [s * 1.7, 21.5, 0], [s * 2, 19.8, 0]], 0.7, 0.5, 6, 14));
    const lever = [
      turn([[0, 3.4], [0.95, 3.4], [0.75, 6.4], [0, 6.4]], 24),
      turn([[0, 6.3], [1.15, 6.3, 0.1], [1.15, 7, 0.1], [0, 7]], 28),
    ];
    const grip = turn([[0, 7], [1.05, 7, 0.1], [1.4, 9.5, 2], [1.2, 14, 3], [1.45, 18, 1], [0.9, 19, 0.6], [0, 19]], hi ? 36 : 22, 6);
    const place = (g: ReturnType<typeof turn>) => g.rotateX(Math.PI / 2).rotateX(0.06).translate(0, 24.3, 0);
    lever.forEach((g) => b.add(polished, place(g)));
    b.add(mat.walnut, boxUV(place(grip), 12));
    const holder = new THREE.Group();
    holder.position.x = GROUPS[1];
    b.bake(holder);
    group.add(holder);
  }

  /* ---- Section of the working group ---------------------------------------- */

  // Shapes are drawn in (z, y) and stood up in the plane x = 44, facing -x.
  const section = new THREE.Group();
  const sb = createBag();
  trash.push(sb);
  const face = own(new THREE.MeshStandardMaterial({ color: '#b9a88d', metalness: 0.55, roughness: 0.5, roughnessMap: grain }));
  const rubberFace = own(new THREE.MeshStandardMaterial({ color: '#7d2a1e', roughness: 0.7 }));
  const steelFace = own(new THREE.MeshStandardMaterial({ color: '#e4e0d8', metalness: 0.6, roughness: 0.45 }));
  const stand = (o: P2[], bevel = 0.015) => {
    // slab() faces +z; after this turn its x reads as world z and it faces -x.
    return slab(o, 0.34, 0, bevel, [], 1, 5).rotateY(-Math.PI / 2).translate(43.99, 0, 0);
  };
  // Section hatching at 45 degrees, leaning the other way from the portafilter's.
  const hatch = (g: ReturnType<typeof turn>) => {
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getZ(i) + p.getY(i)) / 14, (p.getY(i) - p.getZ(i)) / 7);
    return g;
  };
  const flip = (o: P2[]) => o.map(([z, y, r]): P2 => [-z, y, r]).reverse();
  sb.add(
    face,
    ...[stand([
      [1.75, 26.1, 0.08], [2.94, 26.1], [2.94, 26.75], [3.66, 26.75], [3.66, 26], [4.5, 26], [4.5, 25.36, 0.05],
      [4.89, 25.36, 0.14], [4.89, 29.75, 0.4], [4.19, 29.9], [4.19, 30.15], [4.39, 30.2, 0.08], [4.39, 36.49, 0.8], [-4.39, 36.49, 0.8],
      [-4.39, 33.86], [-13.9, 33.86], [-13.9, 32.7], [0.42, 32.7, 0.45], [0.42, 27.95, 0.6],
    ]),
    stand([
      [-0.42, 31.9, 0.3], [-13.9, 31.9], [-13.9, 30.52], [-4.39, 30.52], [-4.39, 30.2, 0.08], [-4.19, 30.15], [-4.19, 29.9], [-4.89, 29.75, 0.4],
      [-4.89, 25.2, 0.14], [-3.76, 25.2, 0.05], [-3.76, 25.45], [-4.5, 25.45], [-4.5, 26], [-3.66, 26], [-3.66, 26.75], [-2.94, 26.75],
      [-2.94, 26.1], [-1.75, 26.1, 0.08], [-0.42, 27.95, 0.6],
    ]),
    stand([[-0.95, 26.1, 0.06], [0.95, 26.1, 0.06], [0, 27.45, 0.25]])].map(hatch),
  );
  const gasket: P2[] = [[2.95, 26.01, 0.06], [3.63, 26.01, 0.06], [3.63, 26.72, 0.06], [2.95, 26.72, 0.06]];
  sb.add(rubberFace, stand(gasket), stand(flip(gasket)));
  // The shower screen in section is a row of short bars: metal, hole, metal.
  const bars = 19;
  for (let i = 0; i < bars; i++) {
    const z = -2.86 + (5.72 * (i + 0.5)) / bars;
    if (Math.abs(z) < 0.4) continue;
    sb.add(steelFace, stand([[z - 0.095, 25.5, 0.02], [z + 0.095, 25.5, 0.02], [z + 0.095, 25.63, 0.02], [z - 0.095, 25.63, 0.02]], 0.01));
  }
  const wall: P2[] = [[2.8, 25.5], [2.9, 25.5, 0.04], [2.9, 26.1], [2.8, 26.1]];
  sb.add(steelFace, stand(wall), stand(flip(wall)));
  sb.add(steelFace, stand([[-0.42, 25.34, 0.05], [0.42, 25.34, 0.05], [0.42, 25.52], [0.2, 25.52], [0.2, 26.9], [-0.2, 26.9], [-0.2, 25.52], [-0.42, 25.52]]).translate(-0.012, 0, 0));
  sb.add(face, stand([[-13.3, 30.25, 0.1], [-13.3, 34.15, 0.1], [-13.9, 34.15], [-13.9, 30.25]]));
  sb.bake(section, false);

  // Water stands a little behind the cut face and drifts toward the screen.
  const flowT = own(new THREE.CanvasTexture(waterCanvas()));
  flowT.wrapS = flowT.wrapT = THREE.RepeatWrapping;
  flowT.colorSpace = THREE.SRGBColorSpace;
  const waterM = own(new THREE.MeshPhysicalMaterial({ map: flowT, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true }));
  const wet = (o: P2[]) => slab(o, 0.02, 0, 0, [], 1).rotateY(-Math.PI / 2).translate(44.12, 0, 0);
  const wb = createBag();
  trash.push(wb);
  wb.add(waterM, wet([[-2.85, 25.62], [2.85, 25.62], [2.85, 26.4], [0.5, 28.1], [0.5, 32.8], [-13.9, 32.8], [-13.9, 31.8], [-0.5, 31.8], [-0.5, 28.1], [-2.85, 26.4]]));
  const [water] = wb.bake(section, false, false);
  const cavity = own(slab([[-2.85, 25.62], [2.85, 25.62], [2.85, 26.4], [0.5, 28.1], [0.5, 32.8], [-13.9, 32.8], [-13.9, 31.8], [-0.5, 31.8], [-0.5, 28.1], [-2.85, 26.4]], 0.02, 0, 0, [], 1).rotateY(-Math.PI / 2).translate(44.2, 0, 0));
  section.add(new THREE.Mesh(cavity, dark));
  group.add(section);

  /* ---- Screws -------------------------------------------------------------- */

  for (const x of [-26.6, 26.6]) for (const y of [38, 47]) screws.push([x, y, -5.55, 0, 0, 1, 0.8]);
  const headG = own(turn([[0.42, 0], [0.42, 0.14, 0.09], [0.22, 0.22, 0.03]], hi ? 16 : 10, 2));
  const heads = own(new THREE.InstancedMesh(headG, polished, screws.length));
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), at = new THREE.Vector3(), size = new THREE.Vector3();
  screws.forEach(([x, y, z, nx, ny, nz, k], i) => {
    q.setFromUnitVectors(up, dir.set(nx, ny, nz).normalize());
    heads.setMatrixAt(i, m4.compose(at.set(CX + x, y, z), q, size.setScalar(k)));
  });
  const socketG = own(turn([[0.225, 0.21], [0.2, 0.05], [0, 0.05]], 6, 1, 20));
  const sockets = own(new THREE.InstancedMesh(socketG, dark, screws.length));
  sockets.instanceMatrix = heads.instanceMatrix;
  group.add(sockets);
  heads.castShadow = heads.receiveShadow = true;
  group.add(heads);

  const paddleAnchor = new THREE.Object3D();
  paddleAnchor.position.set(0, 0.8, 5.4);
  paddles[0].add(paddleAnchor);

  return {
    group,
    anchors: { paddle: paddleAnchor },
    update(f) {
      paddles[0].rotation.y = (f.paddle - 0.5) * 100 * DEG;
      section.visible = f.cut > 0;
      water.visible = f.headspace > 0.01;
      waterM.opacity = f.headspace;
      flowT.offset.y = (f.t * (0.05 + f.flow * 0.12)) % 1;
    },
    dispose() {
      trash.forEach((x) => x.dispose());
    },
  };

  function screenCanvas(n: number) {
    const [c, g] = canvas(n, n);
    g.fillStyle = '#d9d5cd';
    g.fillRect(0, 0, n, n);
    g.fillStyle = '#17130f';
    const s = n / 30;
    for (let j = 0; j < 36; j++) for (let i = 0; i < 31; i++) {
      const x = (i + (j % 2) * 0.5) * s, y = j * s * 0.866;
      if (Math.hypot(x - n / 2, y - n / 2) > n * 0.465) continue;
      g.beginPath();
      g.arc(x, y, s * 0.24, 0, 7);
      g.fill();
    }
    return c;
  }

  function waterCanvas() {
    const [c, g] = canvas(256, 256);
    g.fillStyle = '#8fc4d6';
    g.fillRect(0, 0, 256, 256);
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      // Low-discrepancy scatter: even streaks without a random source.
      const x = (i * 0.61803 * 256) % 256, y = (i * 0.75488 * 256) % 256, l = 30 + ((i * 37) % 60);
      g.strokeStyle = i % 3 ? 'rgba(226,246,252,.45)' : 'rgba(70,132,158,.35)';
      g.lineWidth = 1.5 + (i % 4);
      for (const o of [0, -256]) {
        g.beginPath();
        g.moveTo(x, y + o);
        g.lineTo(x, y + o + l);
        g.stroke();
      }
    }
    return c;
  }
};
