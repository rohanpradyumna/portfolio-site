import type { PartFactory } from '../types';
import { beanGeometry, beanMaterial } from './beans-shape';
import { createScale } from './beans-scale';
import { COUNT, CUP_FLOOR, CUP_H, CUP_R, cupPose, getBeanSim, heroQuat } from './beans-sim';

export const createBeans: PartFactory = async (ctx) => {
  const { THREE, tier } = ctx;
  const high = tier === 'high';
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const rng = ctx.rng('beans-look');

  /* ---- Beans ---- */
  const hero = new THREE.Mesh(keep(beanGeometry(high ? 120 : 84, high ? 100 : 72, true)), keep(beanMaterial(tier, true)));
  hero.castShadow = hero.receiveShadow = true;
  const pile = new THREE.InstancedMesh(keep(beanGeometry(high ? 20 : 12, high ? 18 : 12, false)), keep(beanMaterial(tier, false)), COUNT);
  pile.castShadow = pile.receiveShadow = true;
  pile.frustumCulled = false;
  const tone = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const k = i ? 0.6 + rng() * 0.5 : 1;
    pile.setColorAt(i, tone.setRGB(k * (1.02 + rng() * 0.06), k, k * (0.94 + rng() * 0.08)));
  }
  group.add(hero, pile);
  const sim = await getBeanSim(ctx);

  /* ---- Dosing cup ---- */
  const cup = new THREE.Group();
  const R = CUP_R + 0.2;
  const prof = [
    [0, 0], [R - 0.35, 0], [R - 0.12, 0.05], [R - 0.02, 0.2], [R, 0.4], [R, CUP_H - 0.12], [R - 0.03, CUP_H - 0.03], [R - 0.1, CUP_H],
    [CUP_R + 0.03, CUP_H - 0.03], [CUP_R, CUP_H - 0.12], [CUP_R, CUP_FLOOR + 0.3], [CUP_R - 0.08, CUP_FLOOR + 0.08], [CUP_R - 0.3, CUP_FLOOR], [0, CUP_FLOOR],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const glass = new THREE.Mesh(keep(new THREE.LatheGeometry(prof, high ? 96 : 48)), ctx.mat.glass);
  glass.renderOrder = 5;
  cup.add(glass);
  group.add(cup);

  const scale = createScale(ctx);
  scale.group.position.set(-14, 0, 4);
  group.add(scale.group);

  const e = new THREE.Euler();
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  const p = new THREE.Vector3(), s = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const home = ctx.sample(0).doseCup.pos.clone();

  return {
    group,
    anchors: { scaleDisplay: scale.anchor },
    update(f) {
      cupPose(f, cup);
      const sx = cup.position.x - home.x, sy = cup.position.y - home.y, sz = cup.position.z - home.z;
      const { t } = f;
      scale.show(t < 14.25 ? f.beansG : 0);
      hero.visible = t < 14;
      if (t < 7) {
        hero.position.copy(f.heroBean.pos);
        heroQuat(f, hero.quaternion, e, q2);
      } else if (hero.visible) sim.pose(0, t, sx, sy, sz, hero.position, hero.quaternion);
      pile.visible = t > 7 && t < 23;
      if (!pile.visible) return;
      for (let i = 0; i < COUNT; i++) {
        if ((i || t >= 14) && sim.pose(i, t, sx, sy, sz, p, q)) pile.setMatrixAt(i, m.compose(p, q, s.setScalar(sim.scale[i])));
        else pile.setMatrixAt(i, zero);
      }
      pile.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      pile.dispose();
      scale.dispose();
      trash.forEach((x) => x.dispose());
    },
  };
};
