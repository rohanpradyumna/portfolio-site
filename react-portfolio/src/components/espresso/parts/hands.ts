import * as THREE from 'three';
import type { HandPose, PartFactory, Pose } from '../types';
import { applyPose, clamp01, lerp, smooth } from '../timeline';
import { BONE, FINGER_NAMES, FOREARM, PARENT, sculptHand, sculptSleeve, solve, V } from './hands-rig';
import type { Form, Mesh } from './hands-sdf';
import { POSES } from './hands-poses';

const pause = () => new Promise<void>((r) => setTimeout(r, 0));
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

interface Built {
  /** Follows the tool. */
  root: THREE.Group;
  bones: THREE.Bone[];
  rest: THREE.Quaternion[];
  /** Forearm direction in hand space at rest. */
  arm: THREE.Vector3;
  /** Forearm direction in tool space at rest. */
  aim: THREE.Vector3;
  /** Tool space to hand space. */
  into: THREE.Quaternion;
}

export const createHands: PartFactory = async (ctx) => {
  const group = new THREE.Group();
  const anchors: Record<string, THREE.Object3D> = {};
  const trash: { dispose(): void }[] = [];
  const own = <A extends { dispose(): void }>(a: A) => (trash.push(a), a);

  const skin = own(ctx.mat.clay.clone());
  const cloth = own(new THREE.MeshStandardMaterial({ color: '#5f6e7c', roughness: 0.92 }));
  const mats = [skin, cloth];
  const shell = mats.map((m) => {
    m.vertexColors = true;
    m.transparent = true;
    // Depth first, colour second: the arm can then fade as one solid thing
    // instead of showing its own far side through itself.
    const d = own(m.clone());
    d.colorWrite = false;
    return d;
  });
  const shade = own(new THREE.MeshDepthMaterial({ alphaHash: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 }));

  const geometry = (m: Mesh, crease: THREE.Color, alpha: (x: number, y: number, z: number) => number) => {
    const g = own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
    g.setIndex(new THREE.BufferAttribute(m.idx, 1));
    const c = new Float32Array((m.pos.length / 3) * 4);
    for (let i = 0; i < m.ao.length; i++) {
      const k = m.ao[i];
      c[i * 4] = lerp(crease.r, 1, k);
      c[i * 4 + 1] = lerp(crease.g, 1, k);
      c[i * 4 + 2] = lerp(crease.b, 1, k);
      c[i * 4 + 3] = alpha(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    return g;
  };

  const weights = (g: THREE.BufferGeometry, form: Form) => {
    const p = g.attributes.position;
    const si = new Uint16Array(p.count * 4);
    const sw = new Float32Array(p.count * 4);
    const d = new Float64Array(PARENT.length);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      form.bind(p.getX(i), y, p.getZ(i), d);
      let b = 0;
      for (let k = 1; k < d.length; k++) if (d[k] < d[b]) b = k;
      if (b <= 1) {
        const k = smooth((1.4 - y) / 4);
        si[i * 4 + 1] = BONE.forearm;
        sw[i * 4] = 1 - k;
        sw[i * 4 + 1] = k;
        continue;
      }
      let sum = 0;
      let n = 0;
      for (let k = 0; k < d.length && n < 4; k++) {
        if (k !== b && k !== PARENT[b] && PARENT[k] !== b) continue;
        const w = Math.exp(-(d[k] - d[b]) / 0.22);
        if (w < 0.02) continue;
        si[i * 4 + n] = k;
        sw[i * 4 + n] = w;
        sum += w;
        n++;
      }
      for (let k = 0; k < n; k++) sw[i * 4 + k] /= sum;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  };

  const hi = ctx.tier === 'high';
  const built = {} as Record<HandPose, Built>;
  const skinCrease = new THREE.Color(0.42, 0.22, 0.15);
  const clothCrease = new THREE.Color(0.25, 0.25, 0.28);

  for (const name of Object.keys(POSES) as HandPose[]) {
    await pause();
    const spec = POSES[name];
    const rig = solve(spec);
    const root = new THREE.Group();
    const hand = new THREE.Group();
    hand.applyMatrix4(rig.frame);
    root.add(hand);
    group.add(root);

    const bones = rig.bones.map(() => new THREE.Bone());
    bones.forEach((b, i) => {
      const m = i === 0 ? rig.bones[0] : rig.bones[PARENT[i]].clone().invert().multiply(rig.bones[i]);
      m.decompose(b.position, b.quaternion, b.scale);
      if (i) bones[PARENT[i]].add(b);
    });
    const skeleton = own(new THREE.Skeleton(bones, rig.bones.map((m) => m.clone().invert())));

    const form = sculptHand(spec, rig);
    const mesh = form.build(hi ? 0.27 : 0.34);
    const g = geometry(mesh, skinCrease, () => 1);
    weights(g, form);
    hand.add(bones[0]);
    [shell[0], skin].forEach((m, k) => {
      const s = new THREE.SkinnedMesh(g, m);
      s.bind(skeleton, new THREE.Matrix4());
      s.frustumCulled = false;
      s.renderOrder = 5 + k;
      if (k) {
        s.castShadow = s.receiveShadow = true;
        s.customDepthMaterial = shade;
      }
      hand.add(s);
    });
    await pause();
    const sleeve = sculptSleeve(spec, rig).build(hi ? 0.44 : 0.6);
    const sg = geometry(sleeve, clothCrease, (x, y, z) => {
      const s = -y;
      if (!spec.upperArm) return 1 - smooth((s - (FOREARM - 7)) / 7);
      return s > FOREARM - 6 ? 1 - smooth((Math.hypot(x, z) - 30) / 11) : 1;
    });
    [shell[1], cloth].forEach((m, k) => {
      const s = new THREE.Mesh(sg, m);
      s.renderOrder = 5 + k;
      if (k) {
        s.castShadow = s.receiveShadow = true;
        s.customDepthMaterial = shade;
      }
      bones[1].add(s);
    });

    const mark = (id: string, parent: THREE.Object3D, p: THREE.Vector3) => {
      const o = new THREE.Object3D();
      o.position.copy(p);
      parent.add(o);
      anchors[id] = o;
    };
    if (name === 'pinch') mark('pinchGrip', hand, rig.tips.thumb.clone().lerp(rig.tips.index, 0.5));
    if (name === 'tamp') {
      mark('elbow', bones[1], V(0, -FOREARM - 1, 0));
      mark('wrist', bones[1], V(-2.6, -0.5, 0));
      mark('fingertips', hand, rig.tips.thumb.clone());
    }

    built[name] = {
      root,
      bones,
      rest: bones.map((b) => b.quaternion.clone()),
      arm: V(0, -1, 0).applyMatrix4(rig.bones[1]),
      aim: spec.forearm.clone().normalize(),
      into: hand.quaternion.clone().invert(),
    };
  }

  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const names = Object.keys(built) as HandPose[];

  /** Bend one joint from its rest angle; positive opens it. */
  const bend = (b: Built, i: number, degrees: number) => {
    b.bones[i].quaternion.copy(b.rest[i]).multiply(q.setFromAxisAngle(X, degrees * (Math.PI / 180)));
  };

  return {
    group,
    anchors,
    update(f) {
      const { pose, presence } = f.hand;
      for (const n of names) built[n].root.visible = n === pose && presence > 0.004;
      if (presence <= 0.004) return;
      const b = built[pose];
      const tool: Pose = pose === 'pinch' ? f.wdt : pose === 'tamp' ? f.tamper : f.portafilter;
      applyPose(b.root, tool);
      // The tamper turns inside the grip: the hand only follows part of the way.
      const yaw = pose === 'tamp' ? tool.yaw * 0.35 : tool.yaw;
      b.root.rotation.y = yaw;

      // The elbow belongs to the body, not the tool, so the wrist takes up the difference.
      const follow = pose === 'handle' ? 0.35 : 0;
      aim.copy(b.aim);
      // Low over the bar the elbow lifts clear of it; up at the group it drops to the barista's side.
      if (pose === 'handle') aim.setY(lerp(0.2, -0.26, smooth((tool.pos.y - 7) / 14))).normalize();
      v.copy(aim).applyAxisAngle(Y, yaw * (follow - 1)).applyQuaternion(b.into);
      b.bones[1].quaternion.setFromUnitVectors(b.arm, v).multiply(b.rest[1]);

      // Arrive along the forearm, open, then close on the tool.
      const away = 1 - presence;
      v.copy(aim).applyAxisAngle(Y, yaw * follow);
      b.root.position.addScaledVector(v, 14 * away);
      const open = smooth(away * 1.4);
      for (let k = 0; k < FINGER_NAMES.length; k++) {
        const i = BONE[FINGER_NAMES[k]];
        bend(b, i, 16 * open);
        bend(b, i + 1, 30 * open);
        bend(b, i + 2, 14 * open);
      }
      bend(b, BONE.thumb + 1, 14 * open);
      bend(b, BONE.thumb + 2, 14 * open);

      const o = smooth(clamp01(presence * 1.5));
      for (let k = 0; k < mats.length; k++) mats[k].opacity = o;
      shade.opacity = o;
    },
    dispose() {
      trash.forEach((t) => t.dispose());
    },
  };
};
