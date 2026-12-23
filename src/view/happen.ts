import * as THREE from 'three';
import { audio } from '../audio/engine';
import { Rng, TAU, clamp01, lerp } from '../core/math';
import { SPEAKER } from '../sim/happenings';
import type { Raid } from '../sim/raid';
import type { Fx } from './fx';
import { CLOTH, GLOW, Geo, METAL, WOOD } from './geo';
import { U, patch } from './mat';
import { buildWheel } from './props';
import type { Stage } from './stage';
import type { World3D } from './world3d';

const BIRDS = 12;
interface Bird { ox: number; oz: number; vx: number; vz: number; vy: number; ph: number; hop: number }

/** Shows crows, letters and the big event of each map. */
export class HappenView {
  group = new THREE.Group();
  private wheel: THREE.Mesh | null = null; private wheelAt = new THREE.Vector3(); private spin = 0; private sea: THREE.Mesh | null = null; private glow: THREE.MeshLambertMaterial | null = null; private mast: THREE.Mesh | null = null; private warm = new THREE.Color(0xa9805a); private haze = new THREE.Color(0x4a3524);
  private body: THREE.InstancedMesh; private wingL: THREE.InstancedMesh; private wingR: THREE.InstancedMesh; private birds: Bird[][] = []; private paper = new Map<string, THREE.Mesh>(); private paperGeo: THREE.BufferGeometry; private post: THREE.Material;
  private M = new THREE.Matrix4(); private W = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private P = new THREE.Vector3(); private S = new THREE.Vector3(); private lampT = 0; private ringT = 0; private mastY = 0;

  constructor(private R: Raid, private world: World3D) {
    const black = new THREE.MeshLambertMaterial({ color: 0x24262d, side: THREE.DoubleSide }), n = Math.max(1, R.flocks.length * BIRDS);
    const b = new Geo(new Rng(2)); b.box(0, 0.1, 0, 0.12, 0.12, 0.3, 0xffffff, { taperZ: 0.8 }); b.box(0, 0.19, 0.17, 0.09, 0.09, 0.1, 0xffffff); b.box(0, 0.18, 0.26, 0.03, 0.03, 0.1, 0x887755); b.box(0, 0.1, -0.22, 0.09, 0.02, 0.18, 0xffffff);
    const wing = (s: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.1, 0, 0, -0.12, s * 0.26, 0, -0.08, 0, 0, 0.1, s * 0.26, 0, -0.08, s * 0.26, 0, 0.09, s * 0.26, 0, 0.09, s * 0.26, 0, -0.08, s * 0.5, 0, -0.1], 3)); g.computeVertexNormals(); return g; };
    const make = (g: THREE.BufferGeometry) => { const m = new THREE.InstancedMesh(g, black, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; };
    this.body = make(b.build()); this.wingL = make(wing(-1)); this.wingR = make(wing(1)); this.body.castShadow = true;
    for (const f of R.flocks) { const r = new Rng(f.seed); this.birds.push(Array.from({ length: BIRDS }, () => { const a = r.range(0, TAU), d = Math.sqrt(r.next()) * 3.2; return { ox: Math.sin(a) * d, oz: Math.cos(a) * d, vx: r.range(-3, 3), vz: r.range(-3, 3), vy: r.range(2.6, 4.6), ph: r.range(0, TAU), hop: r.range(0.6, 2.4) }; })); }
    // a letter: a sheet on a leaning post, readable from above as a pale rectangle
    const g = new Geo(new Rng(5)); g.box(0, 0.45, 0, 0.09, 0.95, 0.09, 0x57442f, { m: WOOD, rx: -0.12 }); g.box(0, 0.93, 0.03, 0.5, 0.05, 0.4, 0x6a5236, { m: WOOD, rx: 0.65 }); g.box(0, 0.965, 0.05, 0.36, 0.012, 0.3, 0xd9cfae, { m: CLOTH, rx: 0.65, jit: 0 }); g.box(0, 0.99, -0.04, 0.05, 0.03, 0.05, 0x8c3a26, { m: METAL, rx: 0.65 });
    this.paperGeo = g.build(); this.post = world.mat;
    const k = R.scene.kind;
    if (k === 'digger') { const p = R.map.props.find((q) => q.t === 'bagger'); if (p) { const w = new Geo(new Rng(8)); buildWheel(w); const root = new THREE.Group(), arm = new THREE.Group(); root.position.set(p.x, p.y, p.z); root.rotation.y = p.rot; root.scale.setScalar(p.s); arm.position.set(0, 6.6, 34.5); arm.rotation.z = Math.PI / 2; this.wheel = new THREE.Mesh(w.build(), world.mat); this.wheel.castShadow = this.wheel.receiveShadow = true; arm.add(this.wheel); root.add(arm); this.group.add(root); root.updateMatrixWorld(true); this.wheel.getWorldPosition(this.wheelAt); } }
    if (k === 'tide') { const g2 = new THREE.PlaneGeometry(212, 212, 100, 100); g2.rotateX(-Math.PI / 2); const q = g2.attributes.position, am = new Float32Array(q.count * 2);
      for (let i = 0; i < q.count; i++) { am[i * 2] = 9; am[i * 2 + 1] = R.w.h(q.getX(i), q.getZ(i)); } g2.setAttribute('aM', new THREE.Float32BufferAttribute(am, 2)); this.sea = new THREE.Mesh(g2, world.waterMat()); this.sea.visible = false; this.group.add(this.sea); }
    if (k === 'power') { // light behind the panes that are still there
      const w = new Geo(new Rng(6)), r = new Rng(31); for (const q of world.panes) { if (!r.chance(0.42)) continue; w.push(q.x, q.y, q.z, q.rot); w.box(0, 0, 0, q.w, 1.22, 0.36, r.pick([0xffa850, 0xff9a38, 0xffbf70, 0x9cc8e8]), { m: GLOW, k: r.range(0.45, 1.15), jit: 0 }); w.pop(); }
      const y = R.w.h(SPEAKER.x, SPEAKER.z), sp = new Geo(new Rng(7)); this.mastY = y; sp.push(SPEAKER.x, y, SPEAKER.z); sp.cyl(0, 0, 0, 0.14, 0.1, 6.4, 8, 0x4a4c48, { m: METAL }); sp.box(0, 1.2, 0.2, 0.45, 0.7, 0.25, 0x59604f, { m: METAL });
      for (let i = 0; i < 4; i++) { sp.push(0, 5.5 + (i % 2) * 0.55, 0, i * 1.57 + 0.6, 1, 0, Math.PI / 2 - 0.15); sp.cyl(0, 0.1, 0, 0.1, 0.52, 0.95, 12, 0x8d8a7c, { m: METAL }); sp.cyl(0, 1.04, 0, 0.4, 0.4, 0.02, 12, 0x15161a); sp.pop(); } sp.pop(); this.mast = new THREE.Mesh(sp.build(), world.mat); this.mast.castShadow = true; this.group.add(this.mast);
      w.push(SPEAKER.x, y, SPEAKER.z); w.ball(0, 6.6, 0, 0.16, 0.16, 0.16, 0xff5030, { m: GLOW, k: 3 }); w.pop();
      this.glow = patch(new THREE.MeshLambertMaterial({ vertexColors: true })); const m = new THREE.Mesh(w.build(), this.glow); m.visible = false; this.group.add(m); m.name = 'panes'; }
  }

  update(dt: number, time: number, stage: Stage, fx: Fx) {
    const R = this.R, p = R.player, s = R.scene;
    this.crows(dt, time);
    for (const l of R.letters) { let m = this.paper.get(l.id); if (!m) { m = new THREE.Mesh(this.paperGeo, this.post); m.position.set(l.x, l.y, l.z); m.rotation.y = l.yaw; m.castShadow = m.receiveShadow = true; this.group.add(m); this.paper.set(l.id, m); } }
    for (const [id, m] of this.paper) m.visible = R.letters.some((l) => l.id === id);
    if (this.wheel) {
      const k = s.k * s.k; this.spin += dt * k * 0.75; this.wheel.rotation.y = this.spin;
      if (k > 0.01) {
        const w = this.wheelAt, d = Math.hypot(w.x - p.x, w.z - p.z); audio.loop('digger', 'l_digger', w.x, w.z, 1.05 * k, 190, 0.7 + 0.3 * k); stage.shake = Math.max(stage.shake, 0.16 * k * clamp01(1.25 - d / 90));
        if (d < 60 && Math.random() < dt * 14 * k) fx.dust(w.x + (Math.random() - 0.5) * 6, w.y - 5 + Math.random() * 4, w.z + (Math.random() - 0.5) * 6, 2, [0.1, 0.085, 0.07], 1.1, 1.6, 0.55, 2.4);
        if (Math.random() < dt * 9 * k) { const a = Math.random() * TAU, q = 4 + Math.random() * 14; fx.dust(p.x + Math.sin(a) * q, p.y + 6 + Math.random() * 3, p.z + Math.cos(a) * q, 1, [0.2, 0.16, 0.12], 0.5, 0.5, 0.25, 2.2); }
      }
    }
    if (this.sea) { this.sea.visible = R.w.tide > -7; this.sea.position.y = R.w.tide + Math.sin(time * 0.5) * 0.04; if (s.state === 'on') audio.bed('sea', 'l_sea', (s.k < 1 ? 0.5 : 0.24) * Math.min(1, s.t / 6) * (p.indoors >= 0 ? 0.5 : 1)); }
    if (this.glow) {
      const m = this.group.getObjectByName('panes')!; let k = s.k; if (s.state === 'soon') { this.lampT -= dt; if (this.lampT < 0) this.lampT = Math.random() * 0.5; k = this.lampT < 0.07 ? 0.5 : 0; } else if (s.state === 'on') k *= Math.sin(time * 31) * Math.sin(time * 2.3) > 0.93 ? 0.4 : 1;
      m.visible = k > 0.01; this.power = k; this.glow.color.setScalar(k); const at = this.world.at, dk = at.dark; stage.hemi.color.set(at.sky).lerp(this.warm, k * 0.6); stage.hemi.intensity = lerp(at.hemiI * 1.5, at.hemiI * 1.5 + 0.6 + dk * 1.4, k); U.uFogCol.value.set(at.fog).lerp(this.haze, k * 0.55);
      if (k > 0.01) {
        audio.loop('speaker', 'waltz', SPEAKER.x, SPEAKER.z, 1.25 * s.k, 125, 1 - 0.12 * Math.max(0, 1 - s.t / 3));
        const L = R.map.props.filter((q) => q.t === 'laterne' && Math.hypot(q.x - p.x, q.z - p.z) < 34 && !R.map.lamps.some((l) => Math.hypot(l.x - q.x, l.z - q.z) < 1.5)); for (const q of L.slice(0, 3)) stage.light({ x: q.x, y: q.y + 5.4, z: q.z, r: 17, c: [5 * k, 3.5 * k, 1.7 * k], pr: 0.4 });
        const sd = Math.hypot(SPEAKER.x - p.x, SPEAKER.z - p.z); if (sd < 40) stage.light({ x: SPEAKER.x, y: this.mastY + 6.2, z: SPEAKER.z + 0.4, r: 20, c: [5.5 * k, 3.6 * k, 1.9 * k], pr: 1.5 });
        if (sd < 60) { this.ringT -= dt; if (this.ringT < 0) { this.ringT = 0.84; fx.ring(SPEAKER.x, SPEAKER.z, 0.6, 9, [0.5, 0.38, 0.22], 1.5, 0.22); } }
      }
    }
  }
  /** 0 to 1 while the lamps of the estate are burning. */
  power = 0;
  private crows(dt: number, time: number) {
    const R = this.R, p = R.player; let n = 0; void dt;
    R.flocks.forEach((f, i) => {
      if (Math.hypot(f.x - p.x, f.z - p.z) > 48 || (f.up && f.t > 6)) return;
      for (let j = 0; j < f.n; j++) {
        const b = this.birds[i][j]; let x = f.x + b.ox, z = f.z + b.oz, y: number, yaw = b.ph + Math.floor(time / b.hop + b.ph) * 1.7, flap = 0.1, sc = 1, tilt = 0;
        if (f.up) {
          const t = Math.max(0, f.t - (b.ph / TAU) * 0.35), vx = f.fx * 5.5 + b.vx, vz = f.fz * 5.5 + b.vz; x += vx * t; z += vz * t; y = R.w.h(f.x + b.ox, f.z + b.oz) + b.vy * t * (0.7 + 0.18 * t); yaw = Math.atan2(vx, vz); flap = t > 0 ? Math.sin(time * 26 + b.ph) * 0.95 + 0.2 : 0.1; sc = clamp01((6 - f.t) * 1.2); tilt = -0.35;
        } else { const q = (time / b.hop + b.ph) % 1; y = R.w.h(x, z) + (q < 0.14 ? Math.sin((q / 0.14) * Math.PI) * 0.1 : 0); tilt = Math.sin(time * 5 + b.ph) > 0.55 ? 0.5 : 0; }
        this.M.compose(this.P.set(x, y, z), this.Q.setFromEuler(this.E.set(tilt, yaw, 0, 'YXZ')), this.S.setScalar(sc * 1.25)); this.body.setMatrixAt(n, this.M);
        const fold = f.up ? 1 : 0.35; for (const [w, sgn] of [[this.wingL, -1], [this.wingR, 1]] as const) { this.W.compose(this.P.set(sgn * 0.05, 0.15, 0), this.Q.setFromEuler(this.E.set(0, f.up ? 0 : sgn * 1.2, sgn * flap)), this.S.set(fold, 1, 1)); this.W.premultiply(this.M); w.setMatrixAt(n, this.W); }
        n++;
      }
    });
    for (const m of [this.body, this.wingL, this.wingR]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
  }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m as unknown as THREE.InstancedMesh).isInstancedMesh && (m as unknown as THREE.InstancedMesh).dispose(); }); (this.body.material as THREE.Material).dispose(); this.paperGeo.dispose(); this.glow?.dispose(); this.group.removeFromParent(); }
}
