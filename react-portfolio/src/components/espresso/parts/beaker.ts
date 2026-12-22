import * as THREE from 'three';
import type { FrameState, PartContext, Pose } from '../types';
import { landed, leftOf, liquidUp, placeBeaker, swirlAngle } from '../decant';
import { applyPose, clamp01, smooth } from '../timeline';
import { GLASS, LIP, innerR, levelOf, planeHeight } from './beaker-shape';
import { PRINT_AT, glassGeometry, glassMaterial, insideGeometry, printMesh } from './beaker-glass';
import { bodyMaterial, bodyShadow, filmMaterial, foamTexture, liquidUniforms } from './beaker-liquid';
import { cremaMaterial, cremaUniforms } from './shot-crema';
import type { Workshop } from './tools-lib';

/** Crema loses bubbles on the way over the lip. What bursts turns back into coffee, at half the volume. */
const SURVIVES = 0.62;

export async function createBeaker(ctx: PartContext, w: Workshop, crema: { map: THREE.Texture; normal: THREE.Texture }) {
  const high = ctx.tier === 'high';
  const { mesh, own, seg } = w;
  const group = new THREE.Group();
  const anchors: Record<string, THREE.Object3D> = {};
  for (const name of ['cremaLayer', 'coffeeLayer', 'surfaceMark']) group.add((anchors[name] = new THREE.Object3D()));

  /* ---- Glass ---- */
  const glass = mesh(glassGeometry(seg(120)), own(glassMaterial()), group, false);
  glass.renderOrder = 5;
  group.add(await printMesh(own, high));

  /* ---- Drink ---- */
  const u = liquidUniforms();
  const foam = own(foamTexture(high ? 512 : 256));
  const body = mesh(insideGeometry(seg(96), 0.012), own(bodyMaterial(foam, u)), group);
  body.customDepthMaterial = own(bodyShadow(u));
  const film = mesh(insideGeometry(seg(72), 0.006), own(filmMaterial(foam, u)), group, false);
  film.renderOrder = 4;

  const top = cremaUniforms();
  const sheetG = new THREE.RingGeometry(0.0001, 1, seg(56), 5);
  sheetG.rotateX(-Math.PI / 2);
  const sheet = new THREE.Mesh(own(sheetG));
  const { floor, corner, inner } = GLASS;
  sheet.material = own(cremaMaterial(crema.map, crema.normal, top, {
    matrix: sheet.matrix,
    clip: `float low = clamp((${(floor + corner).toFixed(2)} - vGlass.y) / ${corner.toFixed(2)}, 0., 1.);
      float wall = ${(inner - corner - 0.012).toFixed(3)} + ${corner.toFixed(2)} * sqrt(1. - low * low);
      if (vGlass.y < ${floor.toFixed(2)} || vGlass.y > 7.1 || length(vGlass.xz) > wall) discard;`,
  }));
  sheet.matrixAutoUpdate = false;
  sheet.receiveShadow = true;
  group.add(sheet);

  /* ---- Per frame ---- */
  const pose: Pose = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0 };
  const lip = new THREE.Vector3(), up = new THREE.Vector3(), axisPoint = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0), back = new THREE.Quaternion();
  const state = { lip, coffeeMl: 0, cremaMl: 0, cupCoffee: 0, cupCrema: 0, surface: 0, slope: 0 };

  return {
    group,
    anchors,
    /** Where things ended up, for the stream and the cup. */
    state,
    update(f: Readonly<FrameState>, pale: number) {
      const t = f.t;
      const all = f.coffeeMl + f.cremaMl;
      const total = leftOf(all, t);
      const coffee = all > 0 ? (f.coffeeMl * total) / all : 0;
      placeBeaker(t, all, pose);
      applyPose(group, pose);
      back.copy(group.quaternion).invert();
      liquidUp(t, up).applyQuaternion(back);
      const c = up.y, s = Math.hypot(up.x, up.z);
      const hTop = planeHeight(total, c, s), hMid = planeHeight(coffee, c, s);

      u.uUp.value.copy(up);
      u.uTop.value = hTop;
      u.uMid.value = hMid;
      const stirred = smooth((t - 91.4) / 1.3);
      u.uMix.value = 0.62 * stirred;
      u.uPale.value = pale;
      const poured = f.decant;
      u.uFilm.value = 0.5 * stirred + 0.25 * poured;
      u.uWet.value = levelOf(all) + 0.62 * stirred * (1 - 0.4 * smooth((t - 93) / 5));
      u.uPoured.value = poured;

      body.visible = film.visible = sheet.visible = total > 0.03;
      axisPoint.set(0, Math.min(7, Math.max(floor, hTop / Math.max(c, 0.05))), 0);
      sheet.position.copy(axisPoint).addScaledVector(up, hTop - up.dot(axisPoint));
      sheet.quaternion.setFromUnitVectors(Y, up);
      const size = Math.min(7.6, 2.2 / Math.max(c, 0.2));
      sheet.scale.set(size, 1, size);
      sheet.updateMatrix();

      top.uSize.value = size;
      top.uCrema.value = f.crema * (1 - 0.35 * poured);
      top.uPour.value = clamp01(f.flow / 1.6);
      top.uSpin.value = f.yieldG * 0.022 + 0.05 * swirlAngle(Math.min(93, Math.max(91.3, t)));
      top.uSwirl.value = 0.5 * stirred;
      top.uPale.value = pale;

      // The labels hang off the right of the glass, clear of the printed scale.
      const side = 0.5, r = innerR(3) + 0.1;
      const yTop = levelOf(all), yMid = levelOf(f.coffeeMl);
      anchors.cremaLayer.position.set(Math.sin(side) * r, (yTop + yMid) / 2, Math.cos(side) * r);
      anchors.coffeeLayer.position.set(Math.sin(side) * r, (yMid + floor) / 2, Math.cos(side) * r);
      anchors.surfaceMark.position.set(Math.sin(PRINT_AT - 0.35) * r, yTop, Math.cos(PRINT_AT - 0.35) * r);

      lip.set(LIP.x, LIP.y, 0).applyQuaternion(group.quaternion).add(group.position);
      // The groove of the spout, as the liquid meets it: once the glass is past level, it runs down it.
      const cr = Math.cos(pose.roll), sr = Math.sin(pose.roll);
      state.slope = Math.max(0, (0.6 * sr - 1.85 * cr) / (0.6 * cr + 1.85 * sr));
      const share = landed(t);
      state.coffeeMl = coffee;
      state.cremaMl = total - coffee;
      state.cupCrema = f.cremaMl * share * SURVIVES;
      state.cupCoffee = (f.coffeeMl + f.cremaMl * (1 - SURVIVES) * 0.5) * share;
      state.surface = group.position.y + yTop;
    },
  };
}
