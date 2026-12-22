import * as THREE from 'three';
import type { FrameState } from './types';
import { canvas, paint, soften, tileNoise } from './noise';
import { walnutCanvas } from './materials';

/*
 * The set: a walnut bar, a warm plaster wall with window light falling across
 * it, and the studio the metals reflect. Reflections do most of the work of
 * making steel look like steel, so the environment is built by hand: big warm
 * softboxes for the highlights and dark cards for the edges between them.
 */

export function createEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const s = new THREE.Scene();
  const trash: { dispose(): void }[] = [];
  const box = (w: number, h: number, x: number, y: number, z: number, color: string, power: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
    trash.push(g, m);
    const p = new THREE.Mesh(g, m);
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    s.add(p);
  };
  const shellG = new THREE.SphereGeometry(50, 32, 24);
  const shellM = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 p; void main(){
      vec3 floor_ = vec3(.27,.19,.135), wall = vec3(.62,.52,.41), top = vec3(.86,.79,.68);
      vec3 c = mix(floor_, wall, smoothstep(-.12,.1,p.y)); c = mix(c, top, smoothstep(.1,.9,p.y));
      gl_FragColor = vec4(c*.75,1.); }`,
  });
  trash.push(shellG, shellM);
  s.add(new THREE.Mesh(shellG, shellM));
  box(26, 14, -20, 22, 16, '#fff3df', 7);
  box(8, 30, -30, 8, -2, '#ffe9cb', 4.5);
  box(6, 26, 30, 8, 8, '#e9f1ff', 3.2);
  box(34, 5, 4, 30, -14, '#fff6ea', 5);
  box(5, 26, -12, 6, 32, '#1b1511', 1);
  box(5, 26, 17, 6, 28, '#1b1511', 1);
  box(16, 8, 4, 4, 34, '#ffe7c8', 1.5);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  trash.forEach((t) => t.dispose());
  return rt;
}

export interface RoomSet {
  group: THREE.Group;
  key: THREE.DirectionalLight;
  update(f: Readonly<FrameState>): void;
  /** Keep the shadow map tight around whatever the camera is looking at. */
  aim(target: THREE.Vector3, radius: number): void;
  dispose(): void;
}

export function createSet(shadowSize: number, maxAniso: number): RoomSet {
  const group = new THREE.Group();
  const trash: { dispose(): void }[] = [];

  // A round bar inside a round room: from any angle the horizon stays level.
  const CX = 22;
  const R = 210;
  const wood = new THREE.CanvasTexture(walnutCanvas(1024, 1024, 'bar'));
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  wood.colorSpace = THREE.SRGBColorSpace;
  wood.anisotropy = maxAniso;
  wood.repeat.set(4, 7);
  const barM = new THREE.MeshPhysicalMaterial({ map: wood, color: '#d9d4d0', roughness: 0.55, clearcoat: 0.18, clearcoatRoughness: 0.45, envMapIntensity: 0.8 });
  // The far edge melts into the wall instead of drawing a hard line behind every shot.
  barM.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBar;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBar = position.xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBar;')
      .replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.50,.36,.235), smoothstep(60., 205., length(vBar)) * .8);',
      );
  };
  const barG = new THREE.CircleGeometry(R, 96);
  const bar = new THREE.Mesh(barG, barM);
  bar.rotation.x = -Math.PI / 2;
  bar.position.set(CX, 0, 0);
  bar.receiveShadow = true;
  group.add(bar);

  // Plaster wall: painted light, nothing back here needs a real shadow.
  const n = tileNoise('plaster', 16);
  const f = tileNoise('plasterfine', 128);
  const base = paint(2048, 512, (u, v) => {
    const k = 0.93 - v * 0.13 + (n(u * 64, v * 8) - 0.5) * 0.02 + (f(u * 512, v * 128) - 0.5) * 0.012;
    return [250 * k, 233 * k * (1 - v * 0.02), 205 * k * (1 - v * 0.05)];
  });
  const [wallC, g] = canvas(2048, 512);
  g.drawImage(base, 0, 0);
  const [paneC, pg] = canvas(2048, 512);
  pg.fillStyle = 'rgba(255,248,228,0.42)';
  for (let wx = 60; wx < 2048; wx += 340) {
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 3; j++) {
        const x = wx + i * 62 - j * 34, y = 60 + j * 118;
        pg.beginPath();
        pg.moveTo(x, y);
        pg.lineTo(x + 54, y + 12);
        pg.lineTo(x + 24, y + 118);
        pg.lineTo(x - 30, y + 106);
        pg.fill();
      }
    }
  }
  g.drawImage(soften(paneC, 7), 0, 0);
  const wallT = new THREE.CanvasTexture(wallC);
  wallT.colorSpace = THREE.SRGBColorSpace;
  wallT.wrapS = THREE.RepeatWrapping;
  const wallG = new THREE.CylinderGeometry(R, R, 230, 96, 1, true);
  const wallM = new THREE.MeshBasicMaterial({ map: wallT, side: THREE.BackSide, toneMapped: false });
  const wall = new THREE.Mesh(wallG, wallM);
  wall.position.set(CX, 95, 0);
  group.add(wall);
  trash.push(wood, barM, barG, wallT, wallG, wallM);

  // Soft contact shadows: the darkening right under a prop that makes it sit on
  // the bar. Painted, because real ambient occlusion costs a full extra pass.
  const [blobC, bg] = canvas(128, 128);
  const grad = bg.createRadialGradient(64, 64, 0, 64, 64, 64);
  // An alpha map reads brightness, so the falloff is painted in greys.
  for (let i = 0; i <= 16; i++) {
    const k = i / 16;
    const g8 = Math.round(255 * (1 - k) ** 1.6 * (1 - k * k * 0.3));
    grad.addColorStop(k, `rgb(${g8},${g8},${g8})`);
  }
  bg.fillStyle = grad;
  bg.fillRect(0, 0, 128, 128);
  const blobT = new THREE.CanvasTexture(blobC);
  const blobG = new THREE.PlaneGeometry(2, 2);
  trash.push(blobT, blobG);
  const contact = (x: number, z: number, rx: number, rz: number, opacity: number, y = 0.03) => {
    const m = new THREE.MeshBasicMaterial({ color: '#1c0f08', alphaMap: blobT, transparent: true, opacity, depthWrite: false });
    const o = new THREE.Mesh(blobG, m);
    o.rotation.x = -Math.PI / 2;
    o.position.set(x, y, z);
    o.scale.set(rx, rz, 1);
    trash.push(m);
    group.add(o);
    return o;
  };
  contact(-30, -7, 15, 22, 0.9);
  contact(-14, 4, 9.5, 9.5, 0.95);
  contact(0, 0, 12, 12, 0.7);
  contact(10, -9, 6, 6, 0.8);
  contact(36, 26, 11, 11, 0.8);
  // Tools leave the bar, so their shadows thin out as they rise.
  const lifted = [
    { get: (f: Readonly<FrameState>) => f.leveller.pos, r: 6, rest: 0.6, o: contact(0, 0, 1, 1, 0) },
    { get: (f: Readonly<FrameState>) => f.tamper.pos, r: 5.2, rest: 0, o: contact(0, 0, 1, 1, 0) },
    { get: (f: Readonly<FrameState>) => f.puckScreen.pos, r: 4.6, rest: 0.3, o: contact(0, 0, 1, 1, 0) },
  ];

  const key = new THREE.DirectionalLight('#fff0d8', 3.1);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight('#ffe2bd', 0.9);
  rim.position.set(60, 50, -70);
  const fill = new THREE.HemisphereLight('#fff4e2', '#6b4a33', 0.35);
  group.add(key, key.target, rim, fill);

  const dir = new THREE.Vector3(-0.55, 0.95, 0.6).normalize();
  return {
    group,
    key,
    update(f) {
      for (const l of lifted) {
        const p = l.get(f);
        const h = Math.max(0, p.y - l.rest);
        l.o.position.set(p.x, 0.04, p.z);
        l.o.scale.setScalar(l.r + h * 0.35);
        (l.o.material as THREE.MeshBasicMaterial).opacity = 0.85 * Math.max(0, 1 - h / 5);
      }
    },
    aim(target, radius) {
      const e = Math.max(14, radius * 2.6);
      key.target.position.copy(target);
      key.position.copy(target).addScaledVector(dir, 120);
      const c = key.shadow.camera;
      c.left = c.bottom = -e;
      c.right = c.top = e;
      c.near = 20;
      c.far = 260;
      c.updateProjectionMatrix();
    },
    dispose() {
      trash.forEach((t) => t.dispose());
      key.shadow.dispose();
    },
  };
}
