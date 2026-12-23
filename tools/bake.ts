/** Renders the pictures the menus use from the same geometry as the game. Run with tools/bake.cjs. */
import * as THREE from 'three';
import { MTYPES, type MType } from '../src/data/machines';
import { Rng, TAU } from '../src/core/math';
import { makeMachine, partsUpdate } from '../src/sim/machines';
import { World } from '../src/sim/world';
import { COLS, ICONS, ROWS } from '../src/ui/icon';
import { MachineView } from '../src/view/actors';
import { CLOTH, GLOW, Geo, METAL, WOOD } from '../src/view/geo';
import { buildItem } from '../src/view/itemgeo';
import { U, entMat, initShared, staticMat } from '../src/view/mat';
import { raiderRig } from '../src/view/models';

const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setClearColor(0, 0); r.shadowMap.enabled = true;
initShared(); U.uVisOn.value = 0; U.uCine.value = 1; U.uFog.value.set(900, 999, -99, 0.1); U.uDustA.value = 0.25;
const lights = (s: THREE.Scene, k = 1) => { const a = new THREE.DirectionalLight(0xffd9b0, 3.4 * k); a.position.set(-3, 6, 4); const b = new THREE.DirectionalLight(0x9fc0e0, 1.7 * k); b.position.set(5, 3, -4); s.add(a, b, new THREE.HemisphereLight(0xb8c0c8, 0x4a4038, 1.5 * k)); return a; };
const tone = (c: HTMLCanvasElement, g: number) => { const x = c.getContext('2d')!, d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) for (let j = 0; j < 3; j++) d.data[i + j] = 255 * Math.pow(d.data[i + j] / 255, g); x.putImageData(d, 0, 0); };
const api = {
  items() {
    const T = 128, out = document.createElement('canvas'); out.width = COLS * T; out.height = ROWS * T; const c = out.getContext('2d')!; r.setSize(T * 2, T * 2);
    const { mat } = entMat(); mat.dispose(); const m = staticMat();
    ICONS.forEach((id, i) => { const s = new THREE.Scene(); lights(s, i < 8 ? 1.9 : 1); const g = new Geo(new Rng(i + 1)); buildItem(g, id); const b = g.build(); b.computeBoundingBox(); const me = new THREE.Mesh(b, m); const wpn = i < 8; const bb = b.boundingBox!, ce = bb.getCenter(new THREE.Vector3()); me.position.copy(ce).negate(); const p = new THREE.Group(); p.add(me); s.add(p); const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60); if (wpn) { cam.position.set(-6, 2.2, 1.6); cam.up.set(0, 1, 0.55).normalize(); } else cam.position.set(2.6, 3.2, 6); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
      // frame to the projected outline
      const v = new THREE.Vector3(), P = b.attributes.position; let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let k = 0; k < P.count; k++) { v.fromBufferAttribute(P, k).sub(ce).applyMatrix4(cam.matrixWorldInverse); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const h = Math.max(x1 - x0, y1 - y0) * 0.56, mx = (x0 + x1) / 2, my = (y0 + y1) / 2; cam.left = mx - h; cam.right = mx + h; cam.top = my + h; cam.bottom = my - h; cam.updateProjectionMatrix(); r.clear(); r.render(s, cam); c.drawImage(r.domElement, (i % COLS) * T, Math.floor(i / COLS) * T, T, T); });
    tone(out, 0.9); return out.toDataURL('image/png');
  },
  machine(t: MType, w: number, h: number) {
    r.setSize(w, h); const s = new THREE.Scene(), sun = lights(s, 1); sun.castShadow = true; const W = new World(), m = makeMachine(t, 0, 0, 0, W, new Rng(3)); m.yaw = 0.55; m.state = 'patrol'; if (t === 'assel') m.stun = 0; m.alert = 1; m.aim = { x: 2, y: 0, z: 8 };
    // feet follow the new heading
    const c = Math.cos(m.yaw), q = Math.sin(m.yaw); for (const f of m.feet) { const x = f.x, z = f.z; f.x = x * c + z * q; f.z = -x * q + z * c; f.tx = f.x; f.tz = f.z; } partsUpdate({ w: W, time: 0 } as any, m, 0);
    const v = new MachineView(m); v.fade = 1; for (let i = 0; i < 60; i++) v.update(1 / 30, i / 30, 1); s.add(v.group);
    const box: Record<string, [number, number]> = { melder: [m.y, 0.95], nieter: [m.y, 1.4], assel: [0.35, 0.72], walze: [1, 1.35], posten: [1.4, 1.6], brenner: [1.3, 1.6], steiger: [2.6, 3.1], ober: [8, 9] }; const [cy, R] = box[t];
    const cam = new THREE.PerspectiveCamera(26, w / h, 0.1, 300), D = (R / Math.tan((13 * Math.PI) / 180)) * 1.02; cam.position.set(0, cy + D * (t === 'ober' ? -0.04 : 0.2), D); cam.lookAt(0, cy, 0); r.render(s, cam); const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d')!.drawImage(r.domElement, 0, 0); tone(o, 0.85); return o.toDataURL('image/png');
  },
  /** Level 4: where everybody lives. */
  home(w: number, h: number) {
    r.setSize(w, h); r.setClearColor(0x0a0908, 1); const s = new THREE.Scene(), g = new Geo(new Rng(4)), k = new Rng(9); s.fog = null;
    const M = { m: METAL }, W = { m: WOOD }, C = { m: CLOTH };
    for (let i = 0; i < 16; i++) { const z = -i * 2.6; // timbered gallery
      for (const q of [-1, 1]) { g.bar([q * 4.2, 0, z], [q * 3.7, 4.1, z], 0.34, 0x5a4430, W); g.bar([q * 3.7, 3.2, z], [q * 2.4, 4.2, z], 0.2, 0x4a3828, W); } g.box(0, 4.3, z, 8.2, 0.34, 0.36, 0x5a4430, W);
      for (let j = 0; j < 6; j++) { g.box(-4.5 - k.range(0, 0.3), 0.4 + j * 0.75, z - 1.3, 0.6, 0.8, 2.7, [0x4a453e, 0x554c42, 0x3e3a36][j % 3], { jit: 0.2 }); g.box(4.5 + k.range(0, 0.3), 0.4 + j * 0.75, z - 1.3, 0.6, 0.8, 2.7, [0x4a453e, 0x554c42, 0x3e3a36][(j + i) % 3], { jit: 0.2 }); } g.box(0, 4.75, z - 1.3, 9.6, 0.5, 2.7, 0x38332e); g.box(0, -0.05, z - 1.3, 9, 0.1, 2.7, 0x4a4136); for (const q of [-0.6, 0.6]) g.box(q, 0.1, z - 1.3, 0.08, 0.12, 2.6, 0x7a5a42, M); g.box(0, 0.03, z - 0.8, 1.7, 0.08, 0.24, 0x3a2c20, W); g.box(0, 0.03, z - 2.1, 1.7, 0.08, 0.24, 0x3a2c20, W); }
    // tag board: everyone who is up there has left a gap
    g.push(-3.55, 0, -2.2, Math.PI / 2 - 0.12); g.box(0, 1.9, 0, 3.6, 1.9, 0.08, 0x2e3a36, W); for (let y = 0; y < 5; y++) for (let x = 0; x < 11; x++) { g.box(-1.55 + x * 0.31, 2.62 - y * 0.35, 0.05, 0.02, 0.05, 0.05, 0x9a9a8e, M); if (!k.chance(0.27)) { g.push(-1.55 + x * 0.31, 2.5 - y * 0.35, 0.07, 0, 1, Math.PI / 2, k.range(-0.1, 0.1)); g.cyl(0, 0, 0, 0.09, 0.09, 0.015, 10, k.chance(0.12) ? 0xb0432a : 0xc09a4a, M); g.pop(); } } g.box(0, 2.95, 0.02, 3.8, 0.16, 0.14, 0x6a4a2e, W); g.pop();
    // lift cage at the far left, lockers and bench on the right
    g.push(3.1, 0, -3.6, -0.2); for (let i = 0; i < 4; i++) { g.box(i * 0.62 - 1, 1, 0, 0.58, 2, 0.5, [0x5a6a5c, 0x6a5a48, 0x4f6068, 0x6a3f34][i], M); g.box(i * 0.62 - 1, 1.6, 0.26, 0.3, 0.03, 0.02, 0x1a1c1c, M); g.box(i * 0.62 - 1, 1.5, 0.26, 0.3, 0.03, 0.02, 0x1a1c1c, M); g.box(i * 0.62 - 0.82, 1.05, 0.27, 0.04, 0.14, 0.04, 0xb08d3e, M); } g.pop();
    g.push(2.9, 0, -0.6, -0.5); g.box(0, 0.9, 0, 2.2, 0.1, 0.9, 0x6a4e34, W); for (const x of [-1, 1]) for (const z of [-0.36, 0.36]) g.box(x, 0.42, z, 0.1, 0.86, 0.1, 0x4a3626, W); g.box(-0.6, 1.02, 0.1, 0.3, 0.14, 0.2, 0x4c5b5f, M); g.cyl(0.1, 0.95, -0.2, 0.09, 0.09, 0.2, 9, 0x4f7a58, M); g.box(0.6, 1.0, 0, 0.5, 0.1, 0.36, 0x7a4632, C); g.pop();
    // canary by the lamp
    g.push(1.1, 2.9, -1.4, 0.3); g.bar([0, 0.5, 0], [0, 1.4, 0], 0.02, 0x9a8a5a, M); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; g.bar([Math.sin(a) * 0.24, 0, Math.cos(a) * 0.24], [Math.sin(a) * 0.22, 0.38, Math.cos(a) * 0.22], 0.014, 0xc0a050, M); g.bar([Math.sin(a) * 0.22, 0.38, Math.cos(a) * 0.22], [0, 0.54, 0], 0.014, 0xc0a050, M); } g.cyl(0, -0.03, 0, 0.26, 0.26, 0.05, 12, 0x6a4a2e, W); g.ball(0.02, 0.17, 0, 0.07, 0.08, 0.1, 0xf0c23c, { ...C, seg: 8 }); g.ball(0.02, 0.26, 0.05, 0.045, 0.045, 0.045, 0xf0c23c, { ...C, seg: 7 }); g.pop();
    // lift at the end of the gallery
    g.push(0, 0, -30); for (const x of [-1.6, 1.6]) g.box(x, 2, 0, 0.24, 4, 0.24, 0x9c7428, M); g.box(0, 3.7, 0, 3.4, 0.24, 0.24, 0x9c7428, M); g.box(0, 1.8, -0.4, 3, 3.4, 0.05, 0xffb46a, { m: GLOW, k: 1.3 }); for (let i = 0; i < 9; i++) g.bar([-1.4 + i * 0.35, 0.1, 0], [-1.4 + i * 0.35, 3.5, 0], 0.05, 0x1c1c1c, M); g.pop();
    for (const [x, z] of [[0, -1.6], [0.4, -9], [-0.3, -17], [0.2, -25]] as const) { g.bar([x, 4.1, z], [x, 3.55, z], 0.03, 0x1c1c1c, M); g.cyl(x, 3.35, z, 0.26, 0.05, 0.2, 10, 0x3a4a42, { ...M, open: true }); g.ball(x, 3.34, z, 0.08, 0.1, 0.08, 0xffd9a0, { m: GLOW, k: 2.4, seg: 8 }); }
    for (let i = 0; i < 14; i++) g.box(k.range(-3.6, 3.6), 0.12, -k.range(3, 26), k.range(0.2, 0.7), k.range(0.15, 0.5), k.range(0.2, 0.6), k.pick([0x6a4e34, 0x4c5b5f, 0x5a3a2c]), { m: k.pick([WOOD, METAL]), ry: k.range(0, 3) });
    const me = new THREE.Mesh(g.build(), staticMat()); me.castShadow = me.receiveShadow = true; s.add(me, new THREE.HemisphereLight(0x5a6470, 0x2a2018, 0.7));
    for (const [z, i, c] of [[-1.6, 26, 0xffb870], [-9, 20, 0xffb060], [-17, 16, 0xffa850], [-25, 26, 0xff9a40]] as const) { const p = new THREE.PointLight(c, i, 17, 1.7); p.position.set(0, 3.1, z); p.castShadow = z > -10; p.shadow.mapSize.set(1024, 1024); p.shadow.bias = -0.003; p.shadow.radius = 4; s.add(p); }
    for (const [x, z, ya, o] of [[1.5, -5.4, 2.6, 1], [0.6, -6, -2.2, 2], [-1.9, -11, 1.2, 5]] as const) { const q = raiderRig(false, o, 1, 0); q.b('hips').position.set(x, 0.92, z); q.b('hips').rotation.y = ya; q.b('armL').rotation.x = -0.6; q.b('foreL').rotation.x = -0.9; q.mesh.updateMatrixWorld(true); s.add(q.mesh); }
    U.uFogCol.value.set(0x1c1510); U.uFog.value.set(7, 40, -99, 0.1); const cam = new THREE.PerspectiveCamera(46, w / h, 0.1, 90); cam.position.set(-0.5, 1.75, 4.6); cam.lookAt(0.25, 1.85, -8); r.render(s, cam); U.uFog.value.set(900, 999, -99, 0.1); r.setClearColor(0, 0);
    const o = document.createElement('canvas'); o.width = w; o.height = h; const x = o.getContext('2d')!; x.drawImage(r.domElement, 0, 0); tone(o, 0.9); x.globalCompositeOperation = 'lighter'; x.filter = 'blur(26px) brightness(0.55)'; x.drawImage(r.domElement, 0, 0); return o.toDataURL('image/png');
  },
  types: MTYPES,
};
(window as any).B = api;
