import * as THREE from 'three';
import { TAU, clamp, clamp01, damp, lerp, wrapA } from '../core/math';
import { item } from '../data/items';
import { GAIT, bodyH, knee } from '../sim/machines';
import type { Raid } from '../sim/raid';
import type { Raider } from '../sim/raider';
import type { Machine } from '../sim/types';
import { Geo } from './geo';
import { entMat, type EntMat } from './mat';
import { Rig, buildWeapon, machineRig, raiderRig } from './models';

const wcache = new Map<string, THREE.BufferGeometry>();
export function weaponGeo(id: string, mods: string[] = []) { const k = id + mods.join(); let g = wcache.get(k); if (!g) { const q = new Geo(); buildWeapon(q, id, mods); g = q.build(); wcache.set(k, g); } return g; }
export const MUZZLE: Record<string, number> = { spatz: 0.25, ratsche: 0.44, besen: 0.68, kardan: 0.74, nagler: 0.5, langholz: 1.03, umspanner: 0.55, hammer: 0.84 };

export class RaiderView {
  rig: Rig; group = new THREE.Group(); gun: THREE.Mesh; back: THREE.Mesh; gm: EntMat;
  fade = 1; private ph = 0; private lean = 0; private crouchK = 0; private aimK = 0; private legYaw = 0; private deadK = 0; private roll = 0; recoil = 0; private gid = ''; private bid = ''; key: string; private hold = 0;
  constructor(public r: Raider) {
    const p = r.kit.pack ? +r.kit.pack.id.slice(-1) : 0, s = r.kit.shield ? +r.kit.shield.id.slice(-1) : 0;
    this.key = p + '/' + s; this.rig = raiderRig(r.isPlayer, r.outfit, p, s); this.gm = entMat();
    this.gun = new THREE.Mesh(new THREE.BufferGeometry(), this.gm.mat); this.back = new THREE.Mesh(new THREE.BufferGeometry(), this.gm.mat);
    for (const m of [this.gun, this.back]) { m.castShadow = true; m.frustumCulled = false; }
    this.rig.b('chest').add(this.gun, this.back); this.group.add(this.rig.mesh);
    this.rig.em.uGlow.value.setRGB(0.6, 1.4, 1.6); this.gm.uGlow.value.setRGB(0.5, 1.2, 1.5);
  }
  dispose() { this.group.removeFromParent(); this.rig.dispose(); this.gm.mat.dispose(); }
  update(dt: number, time: number, alpha: number) {
    const r = this.r, R = this.rig, w = r.weapon, o = r.kit.weapons[1 - r.cur];
    const gk = w ? w.id + (w.mods ?? []).join() : '', bk = o ? o.id + (o.mods ?? []).join() : '';
    if (gk !== this.gid) { this.gid = gk; this.gun.visible = !!w; if (w) this.gun.geometry = weaponGeo(w.id, w.mods); }
    if (bk !== this.bid) { this.bid = bk; this.back.visible = !!o; if (o) this.back.geometry = weaponGeo(o.id, o.mods); }
    this.fade = damp(this.fade, alpha, 9, dt);
    this.group.visible = this.fade > 0.03; if (!this.group.visible) return;
    this.rig.em.uFade.value = this.gm.uFade.value = this.fade > 0.97 ? 1 : this.fade;
    R.em.uFlash.value = damp(R.em.uFlash.value, 0, 10, dt);
    const sp = r.speed, run = clamp01((sp - 1) / 4.5), mv = clamp01(sp / 1.2);
    this.crouchK = damp(this.crouchK, r.crouch || r.openBox || r.act?.kind === 'revive' || r.act?.kind === 'open' ? (r.aiming ? 0.35 : 1) : 0, 11, dt);
    this.aimK = damp(this.aimK, r.aiming ? 1 : 0, 14, dt); this.deadK = damp(this.deadK, r.dead ? 1 : r.downed ? 0.8 : 0, 6, dt);
    const use = r.act && (r.act.kind === 'use' || r.act.kind === 'reload') ? 1 : 0; this.hold = damp(this.hold, use, 9, dt);
    // legs follow the walking direction, torso follows the aim
    let rel = wrapA(Math.atan2(r.vx, r.vz) - r.yaw); let dir = 1;
    if (Math.abs(rel) > 1.9) { rel = wrapA(rel + Math.PI); dir = -1; }
    this.legYaw = damp(this.legYaw, mv > 0.2 ? clamp(rel, -1.2, 1.2) : 0, 9, dt);
    this.ph += dt * dir * (sp * 2.55 / (1 + run * 0.28)) * (r.crouch ? 1.25 : 1);
    const s = Math.sin(this.ph), c = Math.cos(this.ph), amp = mv * lerp(0.5, 1.0, run), ck = this.crouchK;
    const hips = R.b('hips'), chest = R.b('chest'), head = R.b('head');
    this.roll = r.rollT > 0 ? (1 - r.rollT / 0.46) * TAU : 0;
    const bob = Math.abs(c) * 0.05 * amp, y = 0.92 - ck * 0.36 - bob;
    hips.position.set(r.x, r.y + lerp(y, 0.2, this.deadK) - (this.roll ? 0.3 : 0), r.z);
    hips.rotation.set(0, 0, 0, 'YXZ'); hips.rotation.y = this.roll ? r.moveYaw : r.yaw + this.legYaw;
    if (this.roll) hips.rotation.x = this.roll;
    if (this.deadK > 0.02) hips.rotation.x = r.downed ? 1.35 * this.deadK : -1.5 * this.deadK;
    this.lean = damp(this.lean, run * 0.2 + ck * 0.5, 8, dt);
    chest.rotation.set(this.lean * (1 - this.aimK * 0.5) + this.hold * 0.12, -this.legYaw - s * 0.09 * amp * (1 - this.aimK), Math.sin(this.ph) * 0.03 * amp, 'YXZ');
    head.rotation.set(-this.lean * 0.8 + Math.sin(time * 0.7 + r.id) * 0.03 + this.hold * 0.4, Math.sin(time * 0.43 + r.id * 2) * 0.22 * (1 - this.aimK) * (1 - mv), 0, 'YXZ');
    for (const [n, q] of [['L', 1], ['R', -1]] as const) {
      const k = q * s, t = -k * 0.75 * amp - ck * 1.15, sh = Math.max(0, q * c) * 1.25 * amp + 0.12 + ck * 1.55;
      R.b('leg' + n).rotation.set(this.roll ? -1.7 : t, 0, q * 0.03); R.b('shin' + n).rotation.x = this.roll ? 2 : sh;
    }
    if (r.dead || r.downed) { R.b('legL').rotation.x = 0.15; R.b('legR').rotation.x = -0.3 + (r.downed ? s * 0.4 * amp : 0); R.b('shinR').rotation.x = 0.7; }
    // both hands on the weapon
    this.recoil = damp(this.recoil, 0, 13, dt);
    const long = !!w && w.id !== 'spatz', A = this.aimK, sw = s * 0.45 * amp * (1 - A);
    if (w && !r.downed && !r.dead) {
      const g = this.gun, low = 1 - A; const tilt = this.hold;
      g.position.set(lerp(long ? 0.02 : -0.12, -0.12, A), lerp(0.12, 0.34, A) - tilt * 0.1, lerp(0.26, long ? 0.3 : 0.5, A) - this.recoil * 0.12);
      g.rotation.set(low * 0.45 - this.recoil * 0.25 + tilt * 0.5 - this.lean * A * 0.5, low * (long ? 0.95 : 0.2) * (1 - tilt * 0.5), 0, 'YXZ');
      R.b('armR').rotation.set(-lerp(0.55, long ? 1.0 : 1.38, A) - tilt * 0.2, lerp(0.25, 0.1, A), 0.05, 'YXZ'); R.b('foreR').rotation.set(-lerp(1.05, long ? 0.85 : 0.15, A), 0, 0);
      R.b('armL').rotation.set(-lerp(0.7, long ? 1.25 : 0.5, A) - tilt * 0.35 + sw * 0.2, -lerp(0.55, 0.5, A), 0, 'YXZ'); R.b('foreL').rotation.set(-lerp(0.95, long ? 0.4 : 0.9, A) - tilt * 0.8 + (tilt ? Math.sin(time * 13) * 0.25 * tilt : 0), 0, 0);
    } else { R.b('armL').rotation.set(sw - ck * 0.5, 0, 0.12); R.b('armR').rotation.set(-sw - ck * 0.5, 0, -0.12); R.b('foreL').rotation.x = R.b('foreR').rotation.x = -0.35 - run * 0.9; if (r.dead) { R.b('armL').rotation.z = 1.2; R.b('armR').rotation.z = -0.9; } this.gun.position.set(-0.3, -0.05, 0.3); this.gun.rotation.set(0, 0.6, 1.5); }
    if (r.latched) { chest.rotation.z += Math.sin(time * 22) * 0.12; }
    if (r.openBox) { R.b('armL').rotation.x = -1.1 + Math.sin(time * 9) * 0.2; R.b('armR').rotation.x = -1.1 + Math.cos(time * 8) * 0.2; }
    this.back.position.set(0.02, 0.32, r.kit.pack ? -0.42 : -0.2); this.back.rotation.set(1.35, 0, 0.65, 'ZYX');
    R.mesh.updateMatrixWorld(true);
  }
  /** World position of the muzzle, for flashes and tracers. */
  muzzle(out: THREE.Vector3) { return this.gun.localToWorld(out.set(0, 0.06, MUZZLE[this.r.weapon?.id ?? 'spatz'] ?? 0.4)); }
}

const COLS: [number, number, number][] = [[0.62, 0.85, 1.0], [1.5, 0.85, 0.12], [1.9, 0.16, 0.06]];
const Y = new THREE.Vector3(0, 1, 0);
export class MachineView {
  rig: Rig; fade = 0; private spin = 0; private sep = 0; private curl = 1; private col = new THREE.Color(0.6, 0.85, 1); private bank = 0; private lid = 0; private hx = 0; private hz = 0; group = new THREE.Group(); shown = 0;
  constructor(public m: Machine) { this.rig = machineRig(m.type); this.group.add(this.rig.mesh); this.curl = m.state === 'dormant' ? 1 : 0; this.hx = m.x; this.hz = m.z; if (m.type === 'ober') this.fade = 1; }
  dispose() { this.group.removeFromParent(); this.rig.dispose(); }
  private e = new THREE.Euler(); private v = new THREE.Vector3(); private v2 = new THREE.Vector3(); private q = new THREE.Quaternion();
  private set(n: string, lx: number, ly: number, lz: number, yaw: number, p = 0, r = 0, at = this.m) { const b = this.rig.b(n), c = Math.cos(yaw), s = Math.sin(yaw); b.position.set(at.x + lx * c + lz * s, ly, at.z - lx * s + lz * c); b.quaternion.setFromEuler(this.e.set(p, yaw, r, 'YXZ')); return b; }
  private seg(n: string, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, L: number, yaw: number) { const k = this.rig.b(n); this.v.set(b.x - a.x, b.y - a.y, b.z - a.z); const d = this.v.length() || 1; this.v.divideScalar(d); k.position.set(a.x, a.y, a.z); this.q.setFromAxisAngle(Y, yaw); k.quaternion.setFromUnitVectors(Y, this.v).multiply(this.q); k.scale.set(1, d / L, 1); }
  update(dt: number, time: number, alpha: number) {
    const m = this.m, R = this.rig;
    this.fade = m.type === 'ober' ? 1 : damp(this.fade, alpha, 8, dt);
    this.group.visible = this.fade > 0.03; 
    const moved = Math.hypot(m.x - this.hx, m.z - this.hz) * Math.sign((m.x - this.hx) * Math.sin(m.yaw) + (m.z - this.hz) * Math.cos(m.yaw)); this.hx = m.x; this.hz = m.z;
    if (!this.group.visible) return;
    R.em.uFade.value = this.fade > 0.97 ? 1 : this.fade; R.em.uFlash.value = damp(R.em.uFlash.value, 0, 14, dt);
    const c = COLS[m.alert], bl = m.dead || m.off ? 0 : m.stun > 0 ? (Math.random() < 0.3 ? 0.8 : 0.05) : m.state === 'dormant' && !m.mode ? 0.08 : m.mode === 'siren' ? 0.6 + 0.8 * Math.abs(Math.sin(time * 16)) : 1;
    this.col.r = damp(this.col.r, c[0], 7, dt); this.col.g = damp(this.col.g, c[1], 7, dt); this.col.b = damp(this.col.b, c[2], 7, dt);
    R.em.uGlow.value.copy(this.col).multiplyScalar(bl);
    for (const p of m.parts) if (p.broken && p.d.hp && R.idx[p.d.id] !== undefined && !p.d.id.startsWith('knee')) R.b(p.d.id).scale.setScalar(0.001);
    const vx = m.vx, vz = m.vz, sn = Math.sin(m.yaw), cs = Math.cos(m.yaw), fw = vx * sn + vz * cs, sd = vx * cs - vz * sn;
    switch (m.type) {
      case 'melder': case 'nieter': {
        this.bank = damp(this.bank, -sd * 0.07, 4, dt);
        this.set('body', 0, m.y, 0, m.yaw, m.dead ? m.pitch : fw * 0.06, this.bank + (m.thr < 1 && !m.dead ? 0.35 * Math.sign(m.parts[2]?.broken ? 1 : -1) + Math.sin(time * 9) * 0.1 : 0));
        if (m.type === 'melder' && !m.dead) { R.b('rotL').rotation.y += dt * 34; R.b('rotR').rotation.y -= dt * 34; const d = Math.hypot(m.aim.x - m.x, m.aim.z - m.z); R.b('eye').rotation.x = Math.atan2(m.y - m.aim.y, d) * 0.8; }
        break; }
      case 'assel': {
        this.curl = damp(this.curl, m.state === 'dormant' ? 1 : m.dead ? 0.7 : 0, 9, dt); const k = this.curl, fl = m.mode === 'flip' || m.dead;
        this.bank = damp(this.bank, fl ? Math.PI * 0.92 : 0, 10, dt);
        this.set('root', 0, m.y + lerp(0.28, 0.34, k) + (fl ? 0.15 : 0), 0, m.yaw, m.mode === 'leap' ? -0.5 : m.mode === 'tense' ? -0.75 + Math.sin(time * 40) * 0.06 : m.latch ? 1.4 : 0, this.bank);
        for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.62 * k; const b = R.b('seg' + i); b.position.set(0, lerp(0.02, Math.cos(a) * 0.3 - 0.24, k), lerp((i - 2) * 0.2, Math.sin(a) * 0.32, k)); b.rotation.x = a * 1.15; }
        for (let i = 0; i < 6; i++) { const b = R.b('leg' + i); const mv = Math.hypot(vx, vz); b.rotation.set(0, Math.sin(time * (fl ? 26 : 30) + i * 2.1) * (mv > 0.4 || fl ? 0.5 : 0), k * 1.2 * (i % 2 ? -1 : 1)); b.scale.setScalar(1 - k * 0.7); }
        break; }
      case 'walze': {
        const open = m.mode === 'crash' || (m.open > 0 && m.stun > 0) || m.dead; this.sep = damp(this.sep, open ? 0.42 : 0, 12, dt);
        this.spin += moved / 1.0 + (m.mode === 'rev' ? dt * 16 : 0); const wob = m.mode === 'rev' ? Math.sin(time * 60) * 0.03 : 0, by = m.y + 1 + wob, tl = m.dead ? 0.35 : 0;
        for (const [n, s, h] of [['half0', -1, 'hubL'], ['half1', 1, 'hubR']] as const) { this.set(n, s * this.sep, by, 0, m.yaw, this.spin, s * this.sep * 0.35 + tl); this.set(h, s * (0.8 + this.sep), by, 0, m.yaw, this.spin * 0.3, tl); }
        const q = this.set('core', 0, by, 0, m.yaw, -this.spin * 0.4); q.scale.setScalar(this.sep > 0.06 ? 1 : 0.001);
        break; }
      case 'posten': {
        const dn = m.dead || m.off; this.bank = damp(this.bank, dn ? 0.55 : 0, 5, dt); this.set('base', 0, m.y, 0, m.home.yaw); this.set('head', 0, m.y + 1.75, 0, m.yaw, this.bank);
        break; }
      case 'brenner': {
        this.bank = damp(this.bank, m.dead ? 1 : 0, 6, dt); this.set('body', 0, m.y + lerp(1.1, 0.62, this.bank) + Math.sin(time * 6) * 0.02, 0, m.yaw, 0, this.bank * 0.3);
        this.legs(4, 0.42, m.y + 0.95, 0.75, 0.8, 0.25, 0.25, 0.1); break; }
      case 'steiger': {
        const h = bodyH(m), tw = m.mode === 'stomp' ? Math.sin(clamp01(1 - m.mt / 0.8) * Math.PI) * 0.9 : 0;
        this.set('body', 0, m.y + h + Math.sin(time * 2.1) * 0.05 + tw * 0.5, 0, m.yaw, -tw * 0.15 + fw * 0.02, m.topple * 0.22);
        this.legs(4, 0.42, m.y + h, 2.1, 2.5, 0.75, 0.6, 0.3);
        this.lid = damp(this.lid, m.open > 0 && m.toppled <= 0 && !m.dead ? 1 : 0, 6, dt); R.b('lidL').rotation.y = this.lid * 2; R.b('lidR').rotation.y = -this.lid * 2; R.b('vent').scale.setScalar(this.lid > 0.05 ? 1 : 0.001); R.b('belly').scale.setScalar(m.toppled > 0 ? 1.15 + Math.sin(time * 9) * 0.1 : 0.4);
        for (let i = 0; i < 4; i++) { const p = m.parts[3 + i]; R.b('knee' + i).scale.setScalar(p.broken ? 0.4 : 1); }
        break; }
      case 'ober': {
        const dy = m.dead ? 0 : Math.sin(time * 0.8) * 0.25; this.set('body', 0, m.y + dy, 0, m.yaw, m.dead ? 0.25 : fw * 0.012, m.dead ? 0.3 : Math.sin(time * 0.6) * 0.03);
        const hd = R.b('head'); hd.rotation.y = wrapA(Math.atan2(m.aim.x - m.x, m.aim.z - m.z) - m.yaw) * 0.6;
        const g = GAIT.ober!; for (let i = 0; i < 3; i++) {
          const f = m.feet[i], hx = g.home[i][0] * 0.5, hz = g.home[i][1] * 0.5, H = { x: m.x + hx * cs + hz * sn, y: m.y + dy - 0.3, z: m.z - hx * sn + hz * cs }, F = { x: f.x, y: f.y + 0.6, z: f.z };
          const K = knee(H.x, H.y, H.z, F, m.x, m.z, m.dead ? 0.5 : 3.2, 3.4); this.seg('up' + i, H, K, 9, m.yaw); this.seg('lo' + i, K, F, 7.8, m.yaw);
          const b = R.b('foot' + i); b.position.set(f.x, f.y, f.z); b.quaternion.setFromAxisAngle(Y, m.yaw + i); const v = R.b('vent' + i), p = m.parts[1 + i]; v.position.set(p.x, p.y, p.z); this.v.set(K.x - F.x, K.y - F.y, K.z - F.z).normalize(); v.quaternion.setFromUnitVectors(Y, this.v); v.scale.setScalar(m.open > 0 && !m.dead ? 1 : 0.001);
        }
        break; }
    }
    void this.v2; R.mesh.updateMatrixWorld(true);
  }
  private legs(n: number, k: number, hy: number, up: number, lo: number, ku: number, ko: number, fy: number) {
    const m = this.m, g = GAIT[m.type]!, c = Math.cos(m.yaw), s = Math.sin(m.yaw);
    for (let i = 0; i < n; i++) { const f = m.feet[i], hx = g.home[i][0] * k, hz = g.home[i][1] * k, H = { x: m.x + hx * c + hz * s, y: hy, z: m.z - hx * s + hz * c }, F = { x: f.x, y: f.y + fy, z: f.z }, K = knee(H.x, H.y, H.z, f, m.x, m.z, ku, ko);
      this.seg('up' + i, H, K, up, m.yaw); this.seg('lo' + i, K, F, lo, m.yaw); const q = this.rig.b('knee' + i); q.position.set(K.x, K.y, K.z); q.quaternion.setFromAxisAngle(Y, m.yaw); const b = this.rig.b('foot' + i); b.position.set(f.x, f.y, f.z); }
  }
}
void item; void (null as unknown as Raid);
