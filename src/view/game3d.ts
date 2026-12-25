import * as THREE from 'three';
import { audio } from '../audio/engine';
import type { SoundName } from '../audio/synth';
import { TAU, clamp, clamp01, damp, lerp, smooth, wrapA } from '../core/math';
import { item } from '../data/items';
import { toWorld } from '../sim/mapgen';
import type { Raid } from '../sim/raid';
import type { Raider } from '../sim/raider';
import type { Ev, Machine } from '../sim/types';
import { SHOT } from '../sim/world';
import { MachineView, RaiderView } from './actors';
import { atmos, type Atmos } from './atmos';
import { Fx } from './fx';
import { HappenView } from './happen';
import { CLOTH, GLOW, Geo, METAL } from './geo';
import { U, VIS_N, paintSight } from './mat';
import type { Stage } from './stage';
import { World3D } from './world3d';

type C3 = [number, number, number];
const WARM: C3 = [3.2, 1.9, 0.8], RED: C3 = [2.4, 0.18, 0.06], AMB: C3 = [2.2, 1.1, 0.2];
const rnd = (a: number, b: number) => a + (b - a) * Math.random();
const hex = (n: number): C3 => { const c = new THREE.Color(n); return [c.r, c.g, c.b]; };
const VIEW_R = 36;

/** What is worth looking up at: x, z, height. */
const LANDMARKS: Record<string, [number, number, number][]> = {
  restloch: [[-30, -8, 24], [66, -82, 40], [-78, -90, 14], [-52, 70, 16]],
  ebbe: [[-58, -11, 30], [2, -11, 30], [60, -11, 30], [4, 33, 16], [88, 90, 24]],
  siedlung: [[8, -78, 26], [14, 48, 16], [-72, -42, 22], [-20, 14, 22], [70, 18, 22]],
};
export interface Heard { x: number; z: number; kind: 'step' | 'shot' | 'machine' | 'boom' | 'voice' | 'bell'; k: number; t: number }

/** Shows a running raid: reads the simulation, never writes to it. */
export class GameView {
  world!: World3D; hap!: HappenView; fx: Fx; at!: Atmos; R!: Raid;
  raiders = new Map<number, RaiderView>(); machines = new Map<number, MachineView>();
  private seen = new Map<number, { on: boolean; t: number }>(); private nades = new Map<object, THREE.Mesh>(); private nadeGeo = new Map<string, THREE.BufferGeometry>();
  private flashes: { x: number; y: number; z: number; r: number; c: C3; t: number; life: number }[] = [];
  heard: Heard[] = []; time = 0; private lx = 0; private lz = 0; private ly = 0; private inK = 0; private inB = -1; private visSm = new Float32Array(VIS_N).fill(20); private visNew = new Float32Array(VIS_N);
  private glintT = 0; private fireT = 0; private crowT = 6; private chirpT = 2; private heartT = 0; private creakT = 12; private boltT = 20; private combat = 0; canarySilent = false; canaryNear = 1; intro = 3.4; flashOn = 0; zoom = 17;
  hits: { weak: boolean; ping: boolean; kill: boolean; t: number }[] = []; hurtFrom: { yaw: number | null; t: number; dmg: number }[] = []; onEvent: (e: Ev) => void = () => {}; private lampPh: number[] = [];
  private v = new THREE.Vector3(); private roof = 0; private outro = 0; private exitAt: { x: number; y: number; z: number } | null = null; debugFree = false;

  constructor(public stage: Stage) { this.fx = new Fx(stage.quality); }

  *load(R: Raid): Generator<number> {
    this.R = R; this.at = atmos(R.o.map, R.o.cond); this.stage.setAtmos(this.at); this.fx.setAtmos(this.at); this.fx.hFn = (x, z) => R.w.h(x, z);
    this.world = new World3D(R.map, this.at);
    for (const k of this.world.build(R)) yield k * 0.92;
    this.hap = new HappenView(R, this.world); this.stage.scene.add(this.world.group, this.hap.group, this.fx.group);
    this.lampPh = R.map.lamps.map(() => Math.random() * 90);
    const p = R.player; this.lx = p.x; this.lz = p.z; this.ly = p.y; R.w.visibility(p.x, p.eye, p.z, VIEW_R, this.visSm); paintSight(this.visSm);
    this.syncActors(); yield 0.96;
  }
  dispose() {
    for (const v of this.raiders.values()) v.dispose(); for (const v of this.machines.values()) v.dispose();
    for (const m of this.nades.values()) m.removeFromParent(); for (const g of this.nadeGeo.values()) g.dispose();
    this.fx.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.fx.group.removeFromParent(); this.hap.dispose(); this.world.dispose();
  }
  private syncActors() {
    const R = this.R, S = this.stage.scene;
    for (const r of R.raiders) { let v = this.raiders.get(r.id); if (r.gone) { if (v) { v.dispose(); this.raiders.delete(r.id); } continue; } const p = r.kit.pack ? r.kit.pack.id.slice(-1) : '0', s = r.kit.shield ? r.kit.shield.id.slice(-1) : '0'; if (v && v.key !== p + '/' + s) { const f = v.fade; v.dispose(); v = undefined; this.raiders.delete(r.id); const n = new RaiderView(r); n.fade = f; this.raiders.set(r.id, n); S.add(n.group); continue; } if (!v) { const n = new RaiderView(r); n.fade = r.isPlayer ? 1 : 0; this.raiders.set(r.id, n); S.add(n.group); } }
    for (const [id, v] of this.raiders) if (!R.raiders.some((r) => r.id === id)) { v.dispose(); this.raiders.delete(id); }
    for (const m of R.machines) if (!this.machines.has(m.id)) { const v = new MachineView(m); this.machines.set(m.id, v); S.add(v.group); }
    for (const [id, v] of this.machines) if (!R.machines.some((m) => m.id === id)) { v.dispose(); this.machines.delete(id); }
  }
  /** Whether the player can currently see this one. */
  visible(id: number) { return this.seen.get(id)?.on ?? false; }
  private checkSeen(e: Raider | Machine, dt: number) {
    let s = this.seen.get(e.id); if (!s) this.seen.set(e.id, (s = { on: false, t: Math.random() * 0.12 }));
    s.t -= dt; if (s.t > 0) return s.on; s.t = 0.11;
    const p = this.R.player, d = Math.hypot(e.x - p.x, e.z - p.z), R = this.R;
    if (e === p) return (s.on = true);
    if (p.dead) return (s.on = d < 26);
    if (d > VIEW_R) return (s.on = false);
    if (e.kind === 'raider') {
      const hid = e.inBush && e.crouch && d > 3.5 && R.time - e.lastShot > 0.8;
      s.on = !hid && (d < 1.5 || R.seesRaider(p.x, p.eye, p.z, e));
    } else { const top = e.type === 'steiger' ? 3.6 : e.type === 'melder' || e.type === 'nieter' ? 0 : 1.3; s.on = d < 2 || R.sees(p.x, p.eye, p.z, e.x, e.y + top, e.z) || (e.type === 'steiger' && R.sees(p.x, p.eye, p.z, e.x, e.y + 1.2, e.z)); }
    return s.on;
  }
  private flash(x: number, y: number, z: number, r: number, c: C3, life = 0.07) { if (this.flashes.length < 10) this.flashes.push({ x, y, z, r, c, t: 0, life }); }
  private occ(x: number, y: number, z: number) { const p = this.R.player; return !this.R.w.los(p.x, p.eye, p.z, x, y, z); }
  private snd(n: SoundName, e: { x: number; y: number; z: number }, vol: number, range: number, rate = 1, wet = 0) { const d = Math.hypot(e.x - this.R.player.x, e.z - this.R.player.z); if (d > range * 1.15) return; audio.play(n, { x: e.x, z: e.z, vol, range, rate, wet, occ: d > 2.5 && this.occ(e.x, e.y + 0.9, e.z) }); }
  private hear(e: { x: number; z: number }, kind: Heard['kind'], range: number) {
    const p = this.R.player, d = Math.hypot(e.x - p.x, e.z - p.z), k = 1 - d / range; if (k <= 0 || d < 3) return;
    const o = this.heard.find((h) => h.kind === kind && Math.hypot(h.x - e.x, h.z - e.z) < 6); if (o) { o.x = e.x; o.z = e.z; o.t = 0; o.k = Math.max(o.k * 0.7, k); return; }
    this.heard.push({ x: e.x, z: e.z, kind, k, t: 0 }); if (this.heard.length > 14) this.heard.shift();
  }

  // ---- Simulation events turn into light, dust and noise ---------------------
  private event(e: Ev) {
    const R = this.R, F = this.fx, p = R.player, me = e.id === p.id, d = Math.hypot(e.x - p.x, e.z - p.z), near = d < 40, S = this.stage;
    const dirt = hex(this.at.dirt), rv = e.id !== undefined ? this.raiders.get(e.id) : undefined, mv = e.id !== undefined ? this.machines.get(e.id) : undefined;
    switch (e.t) {
      case 'step': {
        const sf: SoundName = e.wet || (this.at.wet > 0.8 && !e.in && Math.random() < 0.5) ? 's_wet' : e.in ? (Math.random() < 0.5 ? 's_hard' : 's_hard2') : Math.random() < 0.5 ? 's_dirt' : 's_dirt2';
        this.snd(sf, e, me ? (e.c ? 0.1 : e.s ? 0.42 : 0.26) : e.c ? 0.35 : e.s ? 1 : 0.8, me ? 30 : e.c ? 6 : e.s ? 31 : 20); if (!me) this.hear(e, 'step', e.c ? 5 : e.s ? 28 : 17);
        if (near && !e.wet && !e.in && this.at.wet < 0.5) F.dust(e.x, e.y + 0.05, e.z, e.s ? 2 : 1, dirt, 0.18, 0.3, 0.22, 0.7); if (near && (e.wet || (this.at.wet > 0.8 && !e.in))) F.ring(e.x, e.z, 0.08, 0.9, [0.1, 0.12, 0.14], 0.5, 0.45);
        break; }
      case 'roll': this.snd('roll', e, 0.7, 22); if (near) F.dust(e.x, e.y + 0.1, e.z, 6, dirt, 0.35, 1.4, 0.35); if (!me) this.hear(e, 'step', 18); break;
      case 'reload': this.snd('reload', e, me ? 0.7 : 0.8, 16); break;
      case 'loaded': this.snd('loaded', e, me ? 0.75 : 0.7, 14); break;
      case 'use': this.snd('cloth', e, 0.7, 12); break; case 'healed': if (me) audio.play('healed', { vol: 0.8 }); break;
      case 'swap': this.snd('swap', e, 0.7, 12); break; case 'throw': this.snd('throw', e, 0.8, 18); break; case 'clink': this.snd('clink', e, 0.7, 18); break; case 'empty': if (me) audio.play('empty', { vol: 0.8 }); break;
      case 'act': if (e.kind === 'loot') this.snd('search', e, me ? 0.6 : 0.7, 14); else if (e.kind === 'call' || e.kind === 'hack') this.snd('swap', e, 0.8, 14); break;
      case 'open': this.snd('open', e, 0.75, 16); if (near && this.at.wet < 0.5) F.dust(e.x, e.y + 0.5, e.z, 3, dirt, 0.25, 0.4, 0.2); break;
      case 'reveal': if (me) { audio.play('reveal', { vol: 0.7, rate: e.item ? 1 + item(e.item).rar * 0.12 : 0.8 }); if (e.item && item(e.item).rar >= 3) audio.play('healed', { vol: 0.6, delay: 0.05 }); } break;
      case 'drop': this.snd('pick', e, 0.6, 14, 0.85); break;
      case 'ring': this.snd('ring', e, 1, 40); F.ring(e.x, e.z, 0.2, 5, [0.7, 0.55, 0.25], 0.25, 0.5); break;
      case 'smoke': this.snd('smoke', e, 1, 26); break;
      case 'shot': {
        const w = e.w as string, n: SoundName = e.sil && w !== 'nagler' ? 'g_leise' : (('g_' + w) as SoundName); const rg = e.sil ? 16 : 75;
        this.snd(n, e, me ? 0.62 : 0.95, rg, 1, 0.35); if (!me) this.hear(e, 'shot', rg);
        if (rv) { rv.recoil = 1; if (near && w !== 'umspanner') { rv.muzzle(this.v); const s = w === 'nagler' ? 0 : e.sil ? 0.16 : w === 'besen' || w === 'langholz' ? 0.75 : 0.5; if (s) { F.flash(this.v.x, this.v.y, this.v.z, s, [4.5, 2.7, 1.1], 0.05); if (!e.sil) this.flash(this.v.x, this.v.y + 0.3, this.v.z, 9, [3.4, 2.0, 0.9]); F.add({ x: this.v.x, y: this.v.y, z: this.v.z, vx: Math.sin(e.yaw) * 1.4, vz: Math.cos(e.yaw) * 1.4, vy: 0.4, s: 0.12, ds: 0.55, r: 0.3, g: 0.28, b: 0.26, a: 0.28, life: 0.6, k: 0, drag: 3 }); if (w !== 'besen') F.add({ x: rv.r.x, y: rv.r.y + 1.3, z: rv.r.z, vx: Math.cos(e.yaw) * rnd(1, 2), vy: rnd(1.5, 2.6), vz: -Math.sin(e.yaw) * rnd(1, 2), s: 0.035, r: 0.75, g: 0.5, b: 0.18, life: 1.4, k: 2, vr: 20, grav: 12, floor: 0.03 }); } } }
        if (me) { S.shake = Math.min(0.6, S.shake + (w === 'besen' || w === 'langholz' ? 0.34 : w === 'umspanner' ? 0.02 : 0.1)); audio.buzz(w === 'besen' || w === 'langholz' ? 28 : 9); }
        break; }
      case 'arc': { const P = e.pts as number[]; for (let i = 0; i + 5 < P.length; i += 3) this.zap(P[i], P[i + 1], P[i + 2], P[i + 3], P[i + 4], P[i + 5]); this.flash(e.x, e.y, e.z, 8, [0.9, 1.7, 2.6], 0.06); const q = P.length - 3; F.sparks(P[q], P[q + 1], P[q + 2], 2, [1.2, 2.2, 3.4], 3); break; }
      case 'mshot': this.snd('m_shot', e, 0.9, 65, e.type === 'steiger' ? 0.75 : e.type === 'posten' ? 1.12 : 1, 0.3); this.hear(e, 'machine', 60); if (near) { F.flash(e.x, e.y, e.z, 0.6, [4.5, 1.6, 0.6], 0.05); this.flash(e.x, e.y, e.z, 9, [3, 1.1, 0.4]); } break;
      case 'mortar': this.snd('m_mortar', e, 1, 75, 1, 0.3); this.hear(e, 'machine', 70); F.flash(e.x, e.y, e.z, 1.3, [5, 2.6, 1], 0.09); this.flash(e.x, e.y, e.z, 14, [4, 2, 0.8], 0.1); F.dust(e.x, e.y, e.z, 5, [0.2, 0.19, 0.18], 0.5, 1.5, 0.5); this.snd('whistle', { x: p.x, y: p.y, z: p.z }, 0.35, 40); break;
      case 'hit': {
        const s = e.surf as string; this.snd(s === 'metall' ? 'h_metall' : s === 'holz' ? 'h_holz' : s === 'erde' ? 'h_erde' : 'h_stein', e, 0.55, 28); if (!near) break;
        if (s === 'metall') F.sparks(e.x, e.y, e.z, 5, [2.6, 1.6, 0.7], 3.6, e.nx ?? 0, e.nz ?? 0); else { const c: C3 = s === 'holz' ? [0.24, 0.17, 0.1] : s === 'erde' ? dirt : [0.34, 0.32, 0.29]; F.chips(e.x, e.y, e.z, 3, c, 2.4, 0.045); F.dust(e.x + (e.nx ?? 0) * 0.1, e.y, e.z + (e.nz ?? 0) * 0.1, 2, c, 0.18, 0.7, 0.35, 0.7); }
        break; }
      case 'flesh': this.snd(e.shield ? 'h_shield' : 'h_flesh', e, me ? 0.8 : 0.7, 26); if (rv) rv.rig.em.uFlash.value = 0.8; if (near) { if (e.shield) F.sparks(e.x, e.y, e.z, 6, [0.9, 1.8, 2.4], 3.2); else F.dust(e.x, e.y, e.z, 3, [0.13, 0.02, 0.015], 0.13, 0.9, 0.55, 0.45); } break;
      case 'mhit': {
        this.snd(e.weak ? 'h_weak' : e.ping ? 'h_ping' : 'h_metall', e, e.weak ? 0.95 : 0.65, 45); if (mv) mv.rig.em.uFlash.value = e.weak ? 0.85 : e.ping ? 0 : 0.22;
        if (near) { if (e.weak) { F.sparks(e.x, e.y, e.z, 11, [3.4, 1.9, 0.5], 5.5); F.flash(e.x, e.y, e.z, 0.55, [3.2, 1.8, 0.6], 0.07); } else F.sparks(e.x, e.y, e.z, e.ping ? 3 : 5, e.ping ? [1.2, 1.2, 1.3] : [2.4, 1.5, 0.7], 4); }
        if (e.by === p.id) { this.hits.push({ weak: e.weak, ping: e.ping, kill: false, t: 0 }); audio.play(e.weak ? 'hitweak' : 'hitmark', { vol: e.ping ? 0.35 : 0.8, ui: true }); }
        break; }
      case 'break': this.snd('breakp', e, 1, 55); F.sparks(e.x, e.y, e.z, 26, [3.2, 1.8, 0.6], 8); F.chips(e.x, e.y, e.z, 9, [0.2, 0.2, 0.2], 6, 0.1); F.dust(e.x, e.y, e.z, 5, [0.08, 0.075, 0.07], 0.5, 1.2, 0.6, 1.8); this.flash(e.x, e.y, e.z, 10, [3, 1.7, 0.7], 0.12); if (e.by === p.id) audio.buzz([20, 30, 40]); break;
      case 'boom': { this.snd('boom', e, 1, 95, clamp(1.25 - e.r * 0.06, 0.8, 1.2), 0.5); this.hear(e, 'boom', 90); F.boom(e.x, e.y, e.z, e.r * 0.75); this.flash(e.x, e.y + 1.4, e.z, 20, [5.5, 3.2, 1.4], 0.22); const k = clamp01(1 - d / 24); S.shake = Math.min(1, S.shake + k * 0.9); if (k > 0.3) audio.buzz(Math.round(k * 120)); break; }
      case 'emp': this.snd('emp', e, 1, 60, 1, 0.4); F.ring(e.x, e.z, 0.4, 26, [0.7, 1.6, 2.4], 0.9, 0.3); F.sparks(e.x, e.y + 0.4, e.z, 26, [1, 2.2, 3.4], 8); this.flash(e.x, e.y + 1, e.z, 16, [1.4, 3, 4.4], 0.2); break;
      case 'stun': F.sparks(e.x, e.y, e.z, 14, [1, 2.2, 3.4], 4); break;
      case 'hurt': if (rv) rv.rig.em.uFlash.value = Math.max(rv.rig.em.uFlash.value, 0.5); if (me) { this.hurtFrom.push({ yaw: e.from, t: 0, dmg: e.dmg }); S.post.uHurt.value = Math.min(0.72, S.post.uHurt.value + 0.25 + e.dmg / 55); S.shake = Math.min(1, S.shake + e.dmg / 90); audio.play('hurt', { vol: clamp(0.3 + e.dmg / 50, 0.3, 1) }); audio.buzz(clamp(e.dmg * 2, 18, 90)); } break;
      case 'shieldbreak': this.snd('shieldbreak', e, me ? 1 : 0.8, 34); if (rv) F.sparks(e.x, e.y + 0.3, e.z, 18, [0.8, 1.9, 2.7], 5); if (me) audio.buzz([30, 40, 60]); break;
      case 'down': this.snd('h_flesh', e, 1, 26, 0.7); if (near) F.dust(e.x, e.y + 0.1, e.z, 6, dirt, 0.4, 1, 0.4); if (me) audio.buzz([80, 60, 160]); if (e.by === p.id) this.hits.push({ weak: false, ping: false, kill: true, t: 0 }); break;
      case 'death': this.snd('h_flesh', e, 1, 26, 0.6); if (near) { F.dust(e.x, e.y + 0.1, e.z, 5, dirt, 0.4, 0.8, 0.35); F.add({ x: e.x, y: e.y + 0.05, z: e.z, s: 0.7, ds: 0.03, r: 0.05, g: 0.008, b: 0.006, a: 0.7, life: 60, k: 5 }); } if (e.by === p.id) this.hits.push({ weak: false, ping: false, kill: true, t: 0 }); break;
      case 'revived': if (me) audio.play('healed', { vol: 1 }); break;
      case 'say': { const angry = ['feind', 'warnung', 'abstand', 'getoetet', 'verloren'].includes(e.key), sc = ['getroffen', 'flucht', 'boden', 'maschine', 'gross'].includes(e.key); this.snd(angry ? (Math.random() < 0.5 ? 'v_angry' : 'v_angry2') : sc ? 'v_scared' : Math.random() < 0.5 ? 'v_calm' : 'v_calm2', e, 0.75, 21, 0.82 + (e.voice ?? 0.5) * 0.45); if (!me) this.hear(e, 'voice', 18); break; }
      case 'spotted': this.snd('spotted', e, 0.95, 60, e.type === 'assel' ? 1.5 : e.type === 'steiger' ? 0.65 : e.type === 'melder' ? 1.3 : 1, 0.2); this.hear(e, 'machine', 50); break;
      case 'suspect': this.snd('suspect', e, 0.7, 36, e.type === 'steiger' ? 0.6 : 1); this.hear(e, 'machine', 28); break;
      case 'lost': case 'calm': this.snd('calm', e, 0.6, 32, e.type === 'steiger' ? 0.6 : 1); break;
      case 'windup': this.snd('windup', e, e.type === 'walze' ? 1 : 0.75, 50, e.type === 'nieter' ? 1.7 : e.type === 'melder' ? 0.9 : e.type === 'assel' ? 2.4 : 1); this.hear(e, 'machine', 45); break;
      case 'alarm': this.snd('alarm', e, 1, 90, 1, 0.4); this.hear(e, 'machine', 90); F.ring(e.x, e.z, 1, 34, [2, 0.3, 0.1], 0.7, 0.7); break;
      case 'charge': this.snd('leap', e, 1, 55, 0.5); if (near) F.dust(e.x, e.y + 0.3, e.z, 12, dirt, 0.7, 2.5, 0.5, 1.4); break;
      case 'slam': this.snd('slam', e, 1, 70); this.hear(e, 'machine', 55); F.dust(e.x, e.y, e.z, 12, [0.3, 0.28, 0.25], 0.8, 2.6, 0.6, 1.8); F.sparks(e.x, e.y, e.z, 18, [3, 1.7, 0.6], 7); S.shake = Math.min(1, S.shake + clamp01(1 - d / 22) * 0.8); break;
      case 'latch': this.snd('latch', e, 1, 26); if (me) { S.shake = 0.7; audio.buzz([50, 30, 50]); } break;
      case 'shake': this.snd('h_metall', e, 0.8, 24, 0.7); break;
      case 'leap': this.snd('leap', e, 0.9, 26); break;
      case 'flame': this.snd('smoke', e, 1, 40, 0.6); this.hear(e, 'machine', 35); break;
      case 'stomp': this.snd('slam', e, 1, 60, 0.7); F.ring(e.x, e.z, 0.6, e.r * 3.6, [0.9, 0.7, 0.5], 0.5, 0.3); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; F.dust(e.x + Math.sin(a) * 2, e.y + 0.2, e.z + Math.cos(a) * 2, 1, dirt, 0.8, 3, 0.6, 1.5); } S.shake = Math.min(1, S.shake + clamp01(1 - d / 20)); break;
      case 'vent': this.snd('vent', e, 1, 45, e.big ? 0.7 : 1); F.dust(e.x, e.y, e.z, 8, [0.5, 0.5, 0.5], 0.5, 1.6, 0.4, 1.6); break;
      case 'topple': this.snd('creak', e, 1, 55, 1.3); this.snd('slam', e, 1, 60, 0.6); S.shake = Math.min(1, S.shake + clamp01(1 - d / 30) * 0.8); F.dust(e.x, e.y + 0.3, e.z, 18, dirt, 1.1, 3.4, 0.6, 2.4); break;
      case 'mdeath': this.snd('mdeath', e, 1, 70, e.type === 'assel' || e.type === 'melder' ? 1.5 : e.big ? 0.6 : 1, 0.3); F.sparks(e.x, e.y, e.z, e.big ? 60 : 28, [3.2, 1.8, 0.6], 8); F.chips(e.x, e.y, e.z, e.big ? 26 : 10, [0.17, 0.17, 0.17], 6, 0.12); F.dust(e.x, e.y, e.z, e.big ? 16 : 7, [0.07, 0.065, 0.06], e.big ? 1.2 : 0.6, 1.5, 0.7, 2.6); this.flash(e.x, e.y + 0.5, e.z, 12, [3, 1.8, 0.8], 0.18); if (e.by === p.id) { this.hits.push({ weak: true, ping: false, kill: true, t: 0 }); audio.buzz([40, 40, 90]); } break;
      case 'crash': this.snd('slam', e, 1, 50, 1.2); F.dust(e.x, e.y + 0.2, e.z, 9, dirt, 0.6, 2, 0.5, 1.6); F.sparks(e.x, e.y + 0.3, e.z, 16, [3, 1.7, 0.6], 6); break;
      case 'bigfall': this.snd('boom', e, 1, 120, 0.55); this.snd('bigstep', e, 1, 120, 0.8); S.shake = 1; F.dust(e.x, e.y + 0.5, e.z, 40, dirt, 2.4, 6, 0.7, 4); break;
      case 'mstep': this.snd('mstep', e, e.type === 'steiger' ? 0.95 : 0.6, e.type === 'steiger' ? 48 : 30, e.type === 'steiger' ? 0.8 : 1.25); this.hear(e, 'machine', e.type === 'steiger' ? 40 : 24); if (near) F.dust(e.x, e.y + 0.1, e.z, 3, dirt, 0.4, 0.9, 0.35); if (e.type === 'steiger') S.shake = Math.min(1, S.shake + clamp01(1 - d / 14) * 0.16); break;
      case 'bigstep': { this.snd('bigstep', e, 1.1, 150, 1, 0.5); this.hear(e, 'machine', 110); const k = clamp01(1 - d / 70); S.shake = Math.min(1, S.shake + k * k * 0.8); if (k > 0.4) audio.buzz(Math.round(k * 70)); F.dust(e.x, e.y + 0.3, e.z, 14, dirt, 1.3, 3, 0.55, 2.6); F.ring(e.x, e.z, 1, 14, [0.3, 0.27, 0.22], 0.4, 0.5); break; }
      case 'horn': case 'giant': audio.play('horn', { vol: e.t === 'horn' ? 1 : 0.65, rate: e.t === 'horn' ? 1.08 : 0.9, wet: 1 }); this.hear(e, 'machine', 400); audio.buzz([120, 60, 220]); break;
      case 'beam': this.snd('windup', e, 1, 90, 0.6, 0.4); break;
      case 'hacked': this.snd('calm', e, 1, 24, 0.7); F.sparks(e.x, e.y, e.z, 10, [0.9, 2, 2.8], 3); break;
      case 'called': this.snd('winch', e, 1, 60); break;
      case 'bell': this.snd('bell', e, 0.95, 75, 1, 0.4); this.hear(e, 'bell', 90); break;
      case 'doors': this.snd('door', e, 1, 45, e.open ? 1 : 0.85); break;
      case 'left': this.snd('winch', e, 1, 50, 0.9); break;
      case 'crows': this.snd('crow', e, 1, 60, 1, 0.4); this.snd('flutter', e, 1, 44, 0.7); this.snd('crow', e, 0.8, 60, 1.15, 0.4); if (e.by !== p.id) this.hear(e, 'step', 46); break;
      case 'letter': if (me) audio.play('page', { vol: 0.8 }); break;
      case 'scene': if (e.phase === 'soon') { if (e.kind === 'digger') audio.play('horn', { vol: 0.7, rate: 1.6, wet: 1 }); if (e.kind === 'tide') audio.play('horn', { vol: 0.55, rate: 0.62, wet: 1 }); if (e.kind === 'power') audio.play('emp', { vol: 0.35, rate: 0.5, wet: 0.6 }); } else if (e.kind === 'power') audio.play(e.phase === 'on' ? 'stamp' : 'shieldbreak', { vol: 0.9, rate: 0.6, wet: 0.8 }); break;
      case 'released': { const m = R.machines.find((q) => q.id === e.id); if (m && e.by === p.id) this.vista = { m, t: 8 }; } audio.play('horn', { vol: 0.5, rate: 0.8, wet: 1 }); audio.play('healed', { vol: 0.7, rate: 0.5, delay: 1.6, wet: 1 }); break;
      case 'siren': audio.play('shift', { vol: 0.5, wet: 1 }); break;
      case 'ignite': this.world.burnBush(e.bush); this.snd('smoke', e, 0.8, 30, 0.7); break;
      case 'cancel': if (me) audio.play('no', { vol: 0.4 }); break;
    }
    this.onEvent(e);
  }
  private zap(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    for (let k = 0; k < 2; k++) { let x = ax, y = ay, z = az; const n = 6; for (let i = 1; i <= n; i++) { const t = i / n, j = i === n ? 0 : 0.4, X = lerp(ax, bx, t) + rnd(-j, j), Y = lerp(ay, by, t) + rnd(-j, j), Z = lerp(az, bz, t) + rnd(-j, j); this.fx.line(x, y, z, X, Y, Z, k ? 0.02 : 0.045, k ? [2.4, 3.4, 4.4] : [0.7, 1.6, 3], 0.9); x = X; y = Y; z = Z; } }
  }

  // ---- Every frame -----------------------------------------------------------
  frame(dt: number) {
    const R = this.R, p = R.player, S = this.stage, F = this.fx, w = R.w; this.time += dt;
    U.uTime.value = this.time % 900; audio.lx = p.x; audio.lz = p.z;
    this.syncActors(); this.world.syncBoxes(R);
    for (const e of R.events) this.event(e); R.events.length = 0;
    // what the player can see, smoothed so that corners do not flicker
    w.visibility(p.x, Math.max(p.eye, p.y + 1.1), p.z, VIEW_R, this.visNew); const k = 1 - Math.exp(-16 * dt);
    for (let i = 0; i < this.visNew.length; i++) { const a = this.visSm[i], b = this.visNew[i]; this.visSm[i] = b < a ? b + (a - b) * (1 - k) * 0.75 : a + (b - a) * k; } paintSight(this.visSm);
    U.uPlayer.value.set(p.x, p.y, p.z); U.uVisOn.value = p.dead ? Math.max(0, U.uVisOn.value - dt * 0.4) : 1;
    // buildings open up while the player is inside
    if (p.indoors >= 0) { this.inB = p.indoors; this.inK = Math.min(1, this.inK + dt * 5); } else this.inK = Math.max(0, this.inK - dt * 5);
    if (this.inB >= 0) { const b = R.map.blds[this.inB]; U.uIn.value.set(b.x, b.z, b.w / 2 + 0.9, b.d / 2 + 0.9); U.uInCS.value.set(Math.cos(b.rot), Math.sin(b.rot), b.y + 1.7, this.inK); }
    // machines and people
    for (const v of this.raiders.values()) { const on = this.checkSeen(v.r, dt); v.update(dt, this.time, v.r.isPlayer ? 1 : on ? 1 : 0); }
    for (const v of this.machines.values()) { const on = this.checkSeen(v.m, dt); v.update(dt, this.time, on || v.m.type === 'ober' ? 1 : 0); }
    this.world.update(R, dt, this.time); this.hap.update(dt, this.time, S, F);
    let i = 0; for (const r of R.raiders) if (!r.dead && !r.gone && i < 4 && Math.hypot(r.x - p.x, r.z - p.z) < 25 && (r.isPlayer || this.visible(r.id))) U.uPush.value[i++].set(r.x, r.y, r.z, r.crouch ? 0.6 : 1); for (; i < 6; i++) U.uPush.value[i].w = 0;
    this.machineFx(dt); this.shotsFx(dt); this.fieldsFx(dt); this.lights(dt); this.hints(dt); this.ambient(dt);
    this.camera(dt);
    for (const h of this.heard) h.t += dt; this.heard = this.heard.filter((h) => h.t < 1.5); for (const h of this.hits) h.t += dt; this.hits = this.hits.filter((h) => h.t < 0.35); for (const h of this.hurtFrom) h.t += dt; this.hurtFrom = this.hurtFrom.filter((h) => h.t < 1.6);
    const P = S.post; P.uHurt.value = damp(P.uHurt.value, 0, 3.4, dt); const low = p.dead ? 1 : p.downed ? 0.9 : smooth(38, 12, p.hp) * 0.75; P.uLow.value = damp(P.uLow.value, low, 3, dt); P.uFlash.value = damp(P.uFlash.value, 0, 6, dt);
    audio.muffle(p.downed || p.dead ? 0.75 : P.uHurt.value * 0.35);
    if ((p.downed || p.hp < 34) && !p.dead) { this.heartT -= dt; if (this.heartT < 0) { this.heartT = p.downed ? 0.75 : 1.05; audio.play('heart', { vol: 0.9 }); } }
    F.update(dt); F.flushLines(dt); audio.endFrame();
    S.render(dt, p.y);
  }
  private camera(dt: number) {
    const p = this.R.player, S = this.stage; if (this.debugFree) { S.placeCamera(dt); return; }
    const ws = p.stats, ahead = p.aiming ? (ws?.scoped ? 8 : 4.8) * (ws ? clamp(ws.range / 28, 0.7, 1.25) : 1) : 0, sp = Math.hypot(p.vx, p.vz);
    const tx = p.x + Math.sin(p.yaw) * ahead + (p.aiming ? 0 : clamp(p.vx, -6, 6) * 0.33), tz = p.z + Math.cos(p.yaw) * ahead * (Math.cos(p.yaw) < 0 ? 0.74 : 1.1) + (p.aiming ? 0 : clamp(p.vz, -6, 6) * 0.36);
    // lean towards the attacker, so that nobody shoots from beyond the edge of the screen
    const lean = p.aiming ? 0 : 1; this.fx1 = damp(this.fx1, this.fightT > 0 ? this.fdx * lean : 0, 2.2, dt); this.fz1 = damp(this.fz1, this.fightT > 0 ? this.fdz * lean : 0, 2.2, dt);
    this.lx = damp(this.lx, tx + this.fx1, 4.2, dt); this.lz = damp(this.lz, tz + this.fz1, 4.2, dt); this.ly = damp(this.ly, p.y, 6, dt);
    const giant = this.R.machines.find((m) => m.type === 'ober' && !m.dead), gd = giant ? Math.hypot(giant.x - p.x, giant.z - p.z) : 99;
    // wide while walking outside, close in rooms, and in a fight as close as whoever is attacking allows
    const f = this.foes(p), near = f.d < 99; this.fightT = near ? 2.5 : Math.max(0, this.fightT - dt); if (near) this.foeD = damp(this.foeD, f.d, 3, dt);
    const inside = p.indoors >= 0, fight = this.fightT > 0;
    const want = (inside ? (fight ? 12.2 : 11.6) : fight ? clamp(10.6 + this.foeD * 0.46, 13, 17) + (p.aiming ? 0.6 : 0) : 17.6 + (sp > 5 ? 0.8 : 0) - (p.crouch ? 2 : 0) - (p.openBox || p.act ? 2 : 0) - (p.aiming ? 0.8 : 0)) + smooth(38, 14, gd) * (fight ? 4 : 2); this.zoom = damp(this.zoom, want, want < this.zoom ? 2.6 : 1, dt); if (this.zoom < 5) this.zoom = want;
    S.dist = this.zoom; S.look.set(this.lx, this.ly + 1, this.lz - 0.6); S.focus.set(p.x, p.y, p.z);
    // arrival: low behind the shoulder, then up into the air
    if (this.intro > 0) { this.intro -= dt; const k = smooth(0, 2.4, this.intro), a = p.yaw + 0.35 + (3.4 - this.intro) * 0.05, D = 4.2; const x = p.x - Math.sin(a) * D, z = p.z - Math.cos(a) * D, h = this.R.w.ray(p.x, p.y + 1.6, p.z, x, p.y + 1.7, z, SHOT); S.cine = { pos: (S.cine?.pos ?? new THREE.Vector3()).set(lerp(p.x, h.x, 0.92), Math.max(this.R.w.h(h.x, h.z) + 0.6, p.y + 1.5), lerp(p.z, h.z, 0.92)), at: (S.cine?.at ?? new THREE.Vector3()).set(p.x + Math.sin(p.yaw) * 9, p.y + 3.6, p.z + Math.cos(p.yaw) * 9), k, fov: 58 }; if (this.intro <= 0) S.cine = null; }
    else this.look(dt, p, sp);
    if (this.outro > 0 && this.exitAt) { /* the winner rides down with the cage */ S.dist = this.zoom - this.outro * 2; }
    U.uCine.value = S.cine ? S.cine.k : 0;
    S.placeCamera(dt);
    const q = S.project(p.x, p.y + 1, p.z, this.sp), rx = U.uRes.value.x / S.w; U.uCut.value.set(q.x * rx, U.uRes.value.y - q.y * rx, S.cam.position.distanceTo(this.v.set(p.x, p.y + 1, p.z)), S.cine && S.cine.k > 0.05 ? 0 : 1);
  }
  private fightT = 0; private foeD = 10; private fdx = 0; private fdz = 0; private fx1 = 0; private fz1 = 0;
  /** The closest one that is after the player, and how far the picture should lean its way. */
  private foes(p: Raider) {
    const R = this.R; let d = 99, x = 0, z = 0; const see = (ex: number, ez: number, max: number) => { const q = Math.hypot(ex - p.x, ez - p.z); if (q < max && q < d) { d = q; x = ex - p.x; z = ez - p.z; } };
    for (const m of R.machines) if (!m.dead && !m.off && m.type !== 'ober' && ((m.alert === 2 && m.target === p.id && this.visible(m.id)) || m.latch === p.id)) see(m.x, m.z, 24);
    for (const r of R.raiders) if (r !== p && !r.dead && !r.gone && !r.downed && this.visible(r.id) && R.brains.get(r.id)?.wasHostileTo(p.id)) see(r.x, r.z, 24);
    if (d < 99) { const k = Math.min(d * 0.35, 4.4) / Math.max(d, 0.01); this.fdx = x * k; this.fdz = z * k * (z > 0 ? 1.25 : 0.9); }
    return { d };
  }
  /** A fight, or something about to become one: no time to read. */
  get busy() { return this.combat > 0.1 || this.hurtFrom.length > 0; }
  /** the last look at a machine that has been sent home */ private vista: { m: Machine; t: number } | null = null;
  gaze = 0; private idleT = 0; private gazeYaw = 0; private moved = false; /** set when a new place was reached: the first look comes sooner */ fresh = false;
  /** Whoever stands still in a quiet moment looks up: the camera sinks behind the shoulder and shows how large everything is. */
  private look(dt: number, p: Raider, sp: number) {
    const S = this.stage, R = this.R, hot = this.busy || R.machines.some((m) => !m.dead && m.alert > 0 && Math.hypot(m.x - p.x, m.z - p.z) < 26);
    const calm = sp < 0.25 && !p.aiming && !p.act && !p.openBox && !p.downed && !p.dead && !R.end && p.indoors < 0 && !p.crouch && !S.shift && !hot;
    if (sp > 1) this.moved = true; const wait = this.fresh ? 1.4 : 3.4; this.idleT = calm && this.moved ? this.idleT + dt : 0; if (this.gaze >= 1) this.fresh = false; S.pitch = damp(S.pitch, p.aiming || hot || p.indoors >= 0 ? 0.82 : sp > 1 ? 0.68 : 0.75, p.aiming || hot ? 3.5 : 0.8, dt);
    if (this.idleT > wait && this.gaze === 0) { // turn towards the closest landmark that is neither on top of us nor lost in the haze
      let best = 1e9; this.gazeYaw = p.yaw; for (const [x, z, h] of LANDMARKS[R.o.map]) { const d = Math.hypot(x - p.x, z - p.z); if (d < h * 0.55 || d > 75) continue; const c = Math.abs(d - h * 1.3); if (c < best) { best = c; this.gazeYaw = Math.atan2(x - p.x, z - p.z); } }
    }
    const was = this.gaze; this.gaze = this.idleT > wait || (this.gaze > 0 && this.idleT > 0) ? Math.min(1, this.gaze + dt / 3.2) : Math.max(0, this.gaze - dt / 0.45);
    const v = this.vista; if (v) { v.t -= dt; if (v.t <= 0 || p.dead || p.downed || R.end || (v.t < 6 && sp > 1)) this.vista = null; else { this.gazeYaw = Math.atan2(v.m.x - p.x, v.m.z - p.z); this.gaze = Math.min(1, was + dt / 2.4); this.idleT = 9; } }
    if (this.gaze <= 0) { if (S.cine) S.cine = null; return; }
    const a = this.gazeYaw - 0.22 + Math.sin(this.time * 0.13) * 0.1, D = 5.4, x = p.x - Math.sin(a) * D, z = p.z - Math.cos(a) * D, h = R.w.ray(p.x, p.y + 1.6, p.z, x, p.y + 1.8, z, SHOT);
    S.cine = { pos: (S.cine?.pos ?? new THREE.Vector3()).set(lerp(p.x, h.x, 0.9), Math.max(R.w.h(h.x, h.z) + 0.7, p.y + 1.7), lerp(p.z, h.z, 0.9)), at: (S.cine?.at ?? new THREE.Vector3()).set(p.x + Math.sin(this.gazeYaw) * 14, p.y + (v ? 7.5 : 5.6), p.z + Math.cos(this.gazeYaw) * 14), k: smooth(0, 1, this.gaze), fov: 60 };
  }
  private sp = { x: 0, y: 0, z: 0 };

  private machineFx(dt: number) {
    const R = this.R, F = this.fx, p = R.player, t = this.time;
    for (const m of R.machines) {
      const d = Math.hypot(m.x - p.x, m.z - p.z), on = this.visible(m.id); if (d > 60 && m.type !== 'ober') continue; const occ = !on && d > 3;
      if (m.dead) { if (m.deadT > 0 && m.deadT < 14 && d < 34 && Math.random() < dt * 5) F.dust(m.x + rnd(-0.4, 0.4), m.y + 0.7, m.z + rnd(-0.4, 0.4), 1, [0.06, 0.055, 0.05], m.type === 'ober' ? 2.4 : 0.5, 0.5, 0.45, 2.6); if (m.type === 'posten' && m.deadT < 0) continue; if (m.deadT > 0 && m.deadT < 5 && Math.random() < dt * 4) F.sparks(m.x, m.y + 0.6, m.z, 3, [3, 1.7, 0.6], 3); continue; }
      if (m.stun > 0 && Math.random() < dt * 16) F.sparks(m.x + rnd(-0.5, 0.5), m.y + rnd(0.3, 1.6), m.z + rnd(-0.5, 0.5), 2, [1, 2.2, 3.4], 2.4);
      const id = 'm' + m.id, mvv = Math.hypot(m.vx, m.vz), col: C3 = m.alert === 2 ? RED : m.alert === 1 ? AMB : [0.5, 0.75, 0.9];
      switch (m.type) {
        case 'melder': audio.loop(id, m.mode === 'siren' ? 'siren' : 'l_melder', m.x, m.z, m.mode === 'siren' ? 0.8 : 0.42, m.mode === 'siren' ? 60 : 26, 1 + mvv * 0.03, occ); if (d < 34) { const ey = m.y - 0.1; F.line(m.x, ey, m.z, m.aim.x, R.w.h(m.aim.x, m.aim.z), m.aim.z, 0.55, col, 0.05); F.line(m.x, ey, m.z, m.aim.x, R.w.h(m.aim.x, m.aim.z), m.aim.z, 0.18, col, 0.07); } break;
        case 'nieter': {
          audio.loop(id, 'l_nieter', m.x, m.z, 0.75, 42, 0.9 + mvv * 0.04 + (m.thr < 1 ? 0.2 : 0), occ); if (d < 34 && Math.random() < dt * 26) { const s = Math.random() < 0.5 ? 1 : -1, q = m.parts[s < 0 ? 2 : 3]; if (!q.broken) F.add({ x: q.x, y: q.y - 0.3, z: q.z, vy: -3, vx: rnd(-0.4, 0.4), vz: rnd(-0.4, 0.4), s: 0.16, ds: 0.5, r: 0.5, g: 0.9, b: 1.2, a: 0.35, life: 0.22, k: 1, add: 1 }); }
          if (m.thr < 1 && Math.random() < dt * 20) F.dust(m.x, m.y, m.z, 1, [0.05, 0.045, 0.04], 0.35, 0.4, 0.6, 1.6);
          if (m.mode === 'aim' || m.mode === 'burst') { const q = m.parts[0], h = R.w.ray(q.x, q.y - 0.25, q.z, m.aim.x + (m.aim.x - q.x) * 0.6, m.aim.y + (m.aim.y - q.y) * 0.6, m.aim.z + (m.aim.z - q.z) * 0.6, SHOT); const b = m.mode === 'burst' ? 1 : 0.35 + 0.65 * (1 - clamp01(m.mt / 0.75)); F.line(q.x, q.y - 0.25, q.z, h.x, h.y, h.z, 0.018 + b * 0.012, RED, b); F.flash(h.x, h.y, h.z, 0.16, RED, 0.03); }
          break; }
        case 'assel': audio.loop(id, m.state === 'dormant' ? 'l_tick' : 'l_assel', m.x, m.z, m.state === 'dormant' ? 0.5 : 0.85, m.state === 'dormant' ? 9 : 24, m.latch ? 1.5 : 1, occ && m.state !== 'dormant'); if (m.latch && Math.random() < dt * 30) F.sparks(m.x, m.y + 0.2, m.z, 2, [3, 1.7, 0.6], 3); break;
        case 'walze': audio.loop(id, 'l_walze', m.x, m.z, m.mode === 'rev' ? 1 : mvv > 0.4 || m.mode === 'charge' ? 0.9 : 0.25, 48, m.mode === 'rev' ? 1.2 + (1 - m.mt) * 0.9 : 0.65 + mvv * 0.06, occ);
          if (m.mode === 'rev') { if (Math.random() < dt * 40) F.dust(m.x - Math.sin(m.yaw) * 0.8, m.y + 0.2, m.z - Math.cos(m.yaw) * 0.8, 1, hex(this.at.dirt), 0.5, 1.6, 0.5, 1); const h = R.w.ray(m.x, m.y + 0.5, m.z, m.x + Math.sin(m.yaw) * 17, m.y + 0.5, m.z + Math.cos(m.yaw) * 17, SHOT); for (const s of [-0.95, 0.95]) F.line(m.x + Math.cos(m.yaw) * s, m.y + 0.12, m.z - Math.sin(m.yaw) * s, h.x + Math.cos(m.yaw) * s, h.y - 0.3, h.z - Math.sin(m.yaw) * s, 0.03, RED, 0.5 + 0.4 * Math.sin(t * 30), 0); }
          if (m.mode === 'charge' && d < 40) { F.dust(m.x, m.y + 0.2, m.z, 1, hex(this.at.dirt), 0.6, 1.5, 0.5, 1.3); if (Math.random() < 0.3) F.sparks(m.x, m.y + 0.1, m.z, 2, WARM, 4); } if (m.mode === 'crash' && Math.random() < dt * 14) F.sparks(m.x, m.y + 1.6, m.z, 3, [1.2, 2, 3], 3); break;
        case 'posten': if (d < 40) { const q = m.parts[0], L = 20; const beam = (a: number, k: number) => { const h = R.w.ray(q.x, q.y, q.z, m.x + Math.sin(a) * L, R.w.h(m.x + Math.sin(a) * L, m.z + Math.cos(a) * L) + 0.7, m.z + Math.cos(a) * L, SHOT); F.line(q.x, q.y, q.z, h.x, h.y, h.z, 0.016, m.alert === 2 ? RED : [1.6, 0.3, 0.1], k); }; if (m.stun <= 0) { beam(m.yaw, m.alert === 2 ? 0.9 : 0.55); if (m.alert < 2) { beam(m.yaw - m.def.fov, 0.16); beam(m.yaw + m.def.fov, 0.16); } } audio.loop(id, 'l_tick', m.x, m.z, 0.3, 14, 0.7, occ); } break;
        case 'brenner': audio.loop(id, 'l_brenner', m.x, m.z, 0.85, 36, 1 + mvv * 0.08, occ); if (Math.random() < dt * 6) F.dust(m.x - Math.sin(m.yaw) * 0.6, m.y + 2, m.z - Math.cos(m.yaw) * 0.6, 1, [0.05, 0.045, 0.04], 0.25, 0.3, 0.5, 1.6);
          if (m.mode === 'flame') { audio.loop(id + 'f', 'l_flame', m.x, m.z, 1, 34, 1, occ); const n = Math.min(3, Math.ceil(dt * 90)); for (let i = 0; i < n; i++) { const a = m.yaw + rnd(-0.3, 0.3), v = rnd(9, 13); F.add({ x: m.x + Math.sin(m.yaw) * 1.4, y: m.y + 1.15, z: m.z + Math.cos(m.yaw) * 1.4, vx: Math.sin(a) * v, vy: rnd(-0.8, 1.2), vz: Math.cos(a) * v, s: 0.2, ds: 1.9, r: 2.4, g: 1.35, b: 0.6, a: 0.8, life: rnd(0.4, 0.62), k: 4, add: 1, drag: 1.4 }); } }
          break;
        case 'steiger': audio.loop(id, 'l_steiger', m.x, m.z, 0.95, 55, 1, occ);
          if (m.mode === 'stomp') { const q = 1 - clamp01(m.mt / 0.8); F.add({ x: m.x, y: R.w.h(m.x, m.z) + 0.15, z: m.z, s: 4.6, r: 2.2, g: 0.3, b: 0.1, a: 0.25 + q * 0.6, life: 0.02, k: 3, add: 1, rot: 0 }); }
          if (m.mode === 'guns' && !m.parts[1].broken) { const q = m.parts[1]; F.line(q.x, q.y, q.z, m.aim.x, m.aim.y, m.aim.z, 0.02, RED, 0.5); }
          if (m.open > 0 && m.toppled <= 0 && Math.random() < dt * 14) F.dust(m.parts[2].x, m.parts[2].y + 0.4, m.parts[2].z, 1, [0.5, 0.5, 0.5], 0.4, 0.8, 0.35, 1.4); break;
        case 'ober': {
          audio.loop(id, 'l_ober', m.x, m.z, 1, 130, 1, false); const hx = m.x, hy = m.y - 1.2, hz = m.z, gy = m.aim.y, c: C3 = m.alert === 2 ? [1.6, 0.35, 0.15] : m.alert === 1 ? [1.6, 1.1, 0.4] : [0.95, 1.05, 1.1];
          if (d < 70) { if (m.mode !== 'beam') { F.line(hx, hy, hz, m.aim.x, gy, m.aim.z, 3.4, c, 0.05); F.line(hx, hy, hz, m.aim.x, gy, m.aim.z, 1.6, c, 0.05); }
            else { const g = m.pitch, j = rnd(0.8, 1.2); audio.loop(id + 'b', 'l_beam', m.dir.x, m.dir.z, 1, 70, 1, false); F.line(hx, hy, hz, m.dir.x, g, m.dir.z, 0.75 * j, [2.6, 0.9, 0.3], 0.5); F.line(hx, hy, hz, m.dir.x, g, m.dir.z, 0.22 * j, [6, 4.6, 3], 1); F.sparks(m.dir.x, g + 0.1, m.dir.z, 3, [3.6, 2, 0.7], 8); F.flash(m.dir.x, g + 0.3, m.dir.z, rnd(1.6, 2.4), [4, 2, 0.8], 0.04); this.stage.shake = Math.max(this.stage.shake, clamp01(1 - Math.hypot(m.dir.x - p.x, m.dir.z - p.z) / 18) * 0.5); } }
          break; }
      }
    }
  }
  private shotsFx(dt: number) {
    const R = this.R, F = this.fx;
    for (const b of R.bullets) { const k = b.bolt ? 0.016 : 0.034; F.line(b.x - b.vx * k, b.y - b.vy * k, b.z - b.vz * k, b.x, b.y, b.z, b.mach ? 0.05 : 0.032, b.mach ? [3.4, 0.9, 0.3] : b.bolt ? [0.6, 0.6, 0.6] : [3, 2.1, 1.1], 1, 1); }
    const seen = new Set<object>();
    for (const g of R.grenades) { seen.add(g); let m = this.nades.get(g); if (!m) { let q = this.nadeGeo.get(g.id); if (!q) { const G = new Geo(); if (g.id === 'mine') { G.cyl(0, -0.06, 0, 0.26, 0.24, 0.1, 10, 0x4a4a40, { m: METAL }); G.cyl(0, 0.04, 0, 0.1, 0.1, 0.05, 8, 0xb0432a, { m: CLOTH }); } else { G.cyl(0, -0.09, 0, 0.09, 0.09, 0.2, 8, { splitter: 0x8a8a80, blitz: 0x3d6a84, rauch: 0x6a6a5a, koeder: 0xb0432a }[g.id] ?? 0x888888, { m: METAL }); G.ball(0, 0.13, 0, 0.03, 0.03, 0.03, 0xff6030, { m: GLOW, k: 2 }); } q = G.build(); this.nadeGeo.set(g.id, q); } m = new THREE.Mesh(q, this.world.mat); m.castShadow = true; this.stage.scene.add(m); this.nades.set(g, m); }
      m.position.set(g.x, g.y, g.z); if (!g.rest) { m.rotation.x += dt * 13; m.rotation.z += dt * 7; } else if (g.id === 'mine') m.rotation.set(0, 0, 0); if (Math.sin(g.t * (g.id === 'mine' ? 3 : 14)) > (g.id === 'mine' ? 0.97 : 0.4)) F.flash(g.x, g.y + 0.15, g.z, 0.13, RED, 0.03); }
    for (const [g, m] of this.nades) if (!seen.has(g)) { m.removeFromParent(); this.nades.delete(g); }
    for (const s of R.shells) { const q = s.t / s.dur, gy = R.w.h(s.x, s.z) + 0.16; F.add({ x: s.x, y: gy, z: s.z, s: s.r, r: 2, g: 0.25, b: 0.08, a: 0.3 + q * 0.5, life: 0.02, k: 3, add: 1, rot: 0 }); F.add({ x: s.x, y: gy, z: s.z, s: Math.max(0.1, s.r * q), r: 1.6, g: 0.2, b: 0.06, a: 0.35, life: 0.02, k: 3, add: 1, rot: 0 }); const h = Math.sin(q * Math.PI) * 22, x = lerp(s.sx, s.x, q), z = lerp(s.sz, s.z, q), y = lerp(s.sy, s.y, q) + h; F.flash(x, y, z, 0.35, WARM, 0.03); if (q > 0.5) F.dust(x, y, z, 1, [0.15, 0.14, 0.13], 0.15, 0.1, 0.4, 0.5); }
  }
  private fieldsFx(dt: number) {
    const R = this.R, F = this.fx, p = R.player; this.fireT -= dt; const tick = this.fireT < 0; if (tick) this.fireT = 0.05;
    let nf: { x: number; z: number; d: number } | null = null;
    for (const f of R.fires) { const d = Math.hypot(f.x - p.x, f.z - p.z); if (!nf || d < nf.d) nf = { x: f.x, z: f.z, d }; if (tick && d < 34) { const a = rnd(0, TAU), l = Math.sqrt(Math.random()) * f.r * 0.9, x = f.x + Math.sin(a) * l, z = f.z + Math.cos(a) * l, k = clamp01(f.t); F.add({ x, y: R.w.h(x, z) + 0.15, z, vy: rnd(1.3, 2.6), s: rnd(0.24, 0.42) * (0.5 + k * 0.5), ds: -0.3, r: 2.1, g: 1.15, b: 0.5, a: 0.85, life: rnd(0.35, 0.65), k: 4, add: 1 }); if (Math.random() < 0.09) F.dust(x, f.y + 1.3, z, 1, [0.05, 0.045, 0.04], 0.5, 0.5, 0.45, 2.2); if (Math.random() < 0.12) F.add({ x, y: f.y + 0.4, z, vx: rnd(-0.6, 1.2), vy: rnd(1.5, 3), vz: rnd(-0.6, 0.6), s: 0.03, r: 3, g: 1.4, b: 0.4, life: rnd(0.7, 1.6), k: 1, add: 1 }); } }
    if (nf && nf.d < 24) audio.loop('fire', 'l_fire', nf.x, nf.z, 0.8, 24);
    for (const s of R.smokes) if (tick && Math.random() < 0.8) { const a = rnd(0, TAU), l = Math.sqrt(Math.random()) * s.r * 0.8, g = rnd(0.32, 0.42); F.add({ x: s.x + Math.sin(a) * l, y: s.y + rnd(0.2, 1.7), z: s.z + Math.cos(a) * l, vx: rnd(-0.3, 0.3), vy: 0.25, vz: rnd(-0.3, 0.3), s: 1, ds: 0.35, r: g, g, b: g, a: 0.55, life: 2.6, k: 0, vr: rnd(-0.4, 0.4) }); }
    for (const r of R.raiders) { if (r.dead || r.gone) continue; if (r.burnT > 0 && Math.random() < dt * 26) F.add({ x: r.x + rnd(-0.25, 0.25), y: r.y + rnd(0.3, 1.5), z: r.z + rnd(-0.25, 0.25), vy: 1.5, s: 0.26, ds: -0.25, r: 2.1, g: 1.1, b: 0.45, a: 0.8, life: 0.4, k: 4, add: 1 }); if (r.act?.kind === 'use' && Math.random() < dt * 5 && this.visible(r.id)) F.flash(r.x + rnd(-0.3, 0.3), r.y + rnd(0.7, 1.4), r.z, 0.06, r.act.id === 'zellpack' ? [0.6, 1.6, 2.2] : [0.6, 1.4, 0.7], 0.3); }
  }
  private lights(dt: number) {
    const R = this.R, S = this.stage, p = R.player, L = R.map.lamps, dark = this.at.dark;
    for (let i = 0; i < L.length; i++) { const l = L[i], d = Math.hypot(l.x - p.x, l.z - p.z); if (d > 36) continue; let f = 1; if (l.flicker) { const q = Math.sin(this.time * 13 + this.lampPh[i]) * Math.sin(this.time * 7.3 + this.lampPh[i] * 2) + Math.sin(this.time * 0.7 + this.lampPh[i]); f = q > 1.05 ? 0.15 : 0.92; } const c = hex(l.col), k = f * (0.9 + dark * 3.2); S.light({ x: l.x, y: l.y + l.h, z: l.z, r: l.r * 1.35, c: [c[0] * k, c[1] * k, c[2] * k], pr: -0.1 }); }
    for (const v of this.world.exits) if (v.lamp && Math.hypot(v.ex.spot.x - p.x, v.ex.spot.z - p.z) < 34 && v.ex.state !== 'closed') { const q = toWorld(v.ex.spot, 0, 2.6), g = v.lamp.uGlow.value; S.light({ x: q.x, y: v.ex.spot.y + 3, z: q.z, r: 9, c: [g.r * 1.3, g.g * 1.3, g.b * 1.3], pr: v.ex.state === 'idle' ? 0 : 1 }); }
    for (const r of R.raiders) if (r.light && !r.dead && !r.gone && (r.isPlayer || this.visible(r.id))) { const sy = -0.24, n = 1 / Math.hypot(1, sy); S.light({ x: r.x + Math.sin(r.yaw) * 0.35, y: r.y + 1.62, z: r.z + Math.cos(r.yaw) * 0.35, r: 19, c: [2.5, 2.25, 1.8], dir: [Math.sin(r.yaw) * n, sy * n, Math.cos(r.yaw) * n], cos: 0.86, occ: r.isPlayer, pr: r.isPlayer ? 5 : 1 }); }
    // a trace of light around the player keeps the figure readable at night
    S.light({ x: p.x, y: p.y + 2.6, z: p.z + 0.6, r: 6 + dark * 5, c: [0.16 + dark * (p.indoors >= 0 ? 0.95 : 0.62), 0.15 + dark * (p.indoors >= 0 ? 0.88 : 0.6), 0.14 + dark * (p.indoors >= 0 ? 0.82 : 0.62)], pr: 4, occ: true, soft: true });
    let n = 0; for (const f of R.fires) if (n < 3 && Math.hypot(f.x - p.x, f.z - p.z) < 26) { n++; const k = clamp01(f.t) * (0.8 + 0.25 * Math.sin(this.time * 17 + f.x)); S.light({ x: f.x, y: f.y + 1, z: f.z, r: 8, c: [2.2 * k, 1.0 * k, 0.32 * k], pr: 0.5 }); }
    for (const m of R.machines) {
      if (m.dead && m.off && m.type === 'ober' && m.deadT < 5) { const k = (1 - m.deadT / 5) * (Math.sin(m.deadT * 40) * Math.sin(m.deadT * 7) > 0.7 ? 0.3 : 1), y = m.y - 1.2, dx = m.aim.x - m.x, dy = m.aim.y - y, dz = m.aim.z - m.z, l = Math.hypot(dx, dy, dz) || 1; S.light({ x: m.x, y, z: m.z, r: 42, c: [5 * k, 4.6 * k, 3.8 * k], dir: [dx / l, dy / l, dz / l], cos: Math.cos(Math.atan(5.4 / l)), pr: 4 }); this.fx.line(m.x, y, m.z, m.aim.x, m.aim.y, m.aim.z, 2.6, [1.1 * k, 1.0 * k, 0.8 * k], 0.06); }
      if (m.dead) continue; const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (m.type === 'ober' && d < 70) { const y = m.y - 1.2, dx = (m.mode === 'beam' ? m.dir.x : m.aim.x) - m.x, dy = m.aim.y - y, dz = (m.mode === 'beam' ? m.dir.z : m.aim.z) - m.z, l = Math.hypot(dx, dy, dz) || 1; const c: C3 = m.mode === 'beam' ? [7, 3.2, 1.2] : m.alert === 2 ? [6.5, 1.8, 0.9] : m.alert === 1 ? [6, 4.2, 1.8] : [4.8, 5.2, 5.4]; S.light({ x: m.x, y, z: m.z, r: 42, c, dir: [dx / l, dy / l, dz / l], cos: Math.cos(Math.atan(5.4 / l)), pr: 4 }); }
      else if (m.type === 'melder' && d < 34) { const dx = m.aim.x - m.x, dy = R.w.h(m.aim.x, m.aim.z) - m.y, dz = m.aim.z - m.z, l = Math.hypot(dx, dy, dz) || 1, c: C3 = m.alert === 2 ? [5, 0.9, 0.4] : m.alert === 1 ? [4.6, 2.8, 0.8] : [2.6, 3.2, 3.6]; S.light({ x: m.x, y: m.y - 0.1, z: m.z, r: 13, c, dir: [dx / l, dy / l, dz / l], cos: 0.93, pr: 1.4 }); }
      else if (m.mode === 'flame') S.light({ x: m.x + Math.sin(m.yaw) * 3.4, y: m.y + 1.6, z: m.z + Math.cos(m.yaw) * 3.4, r: 11, c: [3.6 + Math.random(), 1.7, 0.5], pr: 2 });
      else if (d < 22 && m.state !== 'dormant' && dark > 0.4 && this.visible(m.id)) S.light({ x: m.x + Math.sin(m.yaw) * 1.4, y: m.y + (m.type === 'steiger' ? 2.8 : 0.9), z: m.z + Math.cos(m.yaw) * 1.4, r: 5, c: m.alert === 2 ? [1.6, 0.2, 0.08] : m.alert === 1 ? [1.2, 0.7, 0.1] : [0.35, 0.55, 0.7], pr: -0.2 });
    }
    for (const f of this.flashes) { f.t += dt; const k = 1 - f.t / f.life; if (k > 0) S.light({ x: f.x, y: f.y, z: f.z, r: f.r, c: [f.c[0] * k, f.c[1] * k, f.c[2] * k], pr: 3 }); } this.flashes = this.flashes.filter((f) => f.t < f.life);
  }
  /** Small glints instead of icons: things worth a look catch the light now and then. */
  private hints(dt: number) {
    this.glintT -= dt; if (this.glintT > 0) return; this.glintT = 0.12; const R = this.R, p = R.player;
    for (const b of R.boxes) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d > 11 || (b.opened && !b.items.some((s) => s))) continue; if (Math.random() > 0.075) continue; if (!R.w.los(p.x, p.eye, p.z, b.x, b.y + 1, b.z)) continue; const top = b.type === 'spind' || b.type === 'schrank' ? 1.7 : b.type === 'rucksack' ? 0.4 : 0.8; const c: C3 = b.type === 'medi' ? [0.8, 1.7, 1.1] : b.type === 'waffen' ? [2, 1, 0.4] : [1.7, 1.45, 0.95]; this.fx.add({ x: b.x + rnd(-0.3, 0.3), y: b.y + top, z: b.z + rnd(-0.2, 0.3), s: 0.11, ds: 0.02, r: c[0], g: c[1], b: c[2], a: 0.9, life: 0.55, k: 1, add: 1 }); }
  }
  private ambient(dt: number) {
    const R = this.R, p = R.player, a = this.at, inn = p.indoors >= 0;
    audio.bed('wind', 'wind', (0.16 + a.wind * 0.11) * (inn ? 0.55 : 1), 0.8 + a.wind * 0.1, inn ? 600 : 9000); if (a.rain) audio.bed('rain', 'rain', 0.3 * Math.min(1.5, a.rain) * (inn ? 0.6 : 1), 1, inn ? 900 : 16000);
    this.crowT -= dt; if (this.crowT < 0) { this.crowT = rnd(14, 40); if (R.o.cond !== 'sturm') { const q = rnd(0, TAU); audio.play('crow', { x: p.x + Math.sin(q) * 26, z: p.z + Math.cos(q) * 26, range: 50, vol: 0.5, wet: 0.7, rate: R.o.cond === 'nacht' ? 0.7 : 1 }); } }
    this.creakT -= dt; if (this.creakT < 0) { this.creakT = rnd(16, 45); const q = rnd(0, TAU); audio.play('creak', { x: p.x + Math.sin(q) * 24, z: p.z + Math.cos(q) * 24, range: 52, vol: 0.7, wet: 1, rate: rnd(0.55, 1) }); }
    if (a.rain > 1.5 || (R.o.map === 'siedlung' && R.o.cond !== 'nacht')) { this.boltT -= dt; if (this.boltT < 0) { this.boltT = rnd(22, 55); this.stage.post.uFlash.value = 0.12; audio.play('thunder', { vol: 0.8, delay: rnd(0.5, 1.8), wet: 0.6 }); } }
    // the canary in the cage sings as long as nothing is near
    let near = 99; for (const m of R.machines) if (!m.dead && !m.off && m.type !== 'ober') near = Math.min(near, Math.hypot(m.x - p.x, m.z - p.z)); if (p.canaryLvl >= 3) for (const r of R.raiders) if (r !== p && !r.dead && !r.gone && !R.brains.get(r.id)?.isFriend(p.id)) near = Math.min(near, Math.hypot(r.x - p.x, r.z - p.z));
    const sil = near < p.canary; this.canaryNear = clamp01(near / p.canary); if (sil && !this.canarySilent && !p.dead) { audio.play('flutter', { vol: 0.5 }); this.chirpT = 3; } this.canarySilent = sil;
    if (!sil && !p.dead) { this.chirpT -= dt; if (this.chirpT < 0) { this.chirpT = rnd(2.2, 6.5); audio.play(Math.random() < 0.6 ? 'bird1' : 'bird2', { vol: p.crouch ? 0.13 : 0.26, wet: 0.2 }); } }
    // music follows the danger
    let hot = 0; for (const m of R.machines) if (!m.dead && m.alert === 2 && m.target === p.id && m.type !== 'melder') hot = Math.max(hot, Math.hypot(m.x - p.x, m.z - p.z) < 32 ? 1 : 0); if (R.time - p.lastHurt < 4 || (R.time - p.lastShot < 3 && R.raiders.some((r) => r !== p && !r.dead && Math.hypot(r.x - p.x, r.z - p.z) < 26))) hot = 1;
    this.combat = hot ? Math.min(6, this.combat + dt * 4) : Math.max(0, this.combat - dt); const lift = R.exits.some((e) => (e.state === 'called' || e.state === 'open') && Math.hypot(e.spot.x - p.x, e.spot.z - p.z) < 26);
    const want = p.dead || R.end ? 'none' : this.combat > 1.2 ? 'fight' : lift ? 'lift' : 'dark'; if (want !== this.mus) { this.mus = want; audio.setMusic('mus_dark', want === 'dark' ? 0.75 : 0, 4); audio.setMusic('mus_fight', want === 'fight' ? 0.85 : 0, want === 'fight' ? 0.6 : 3); audio.setMusic('mus_lift', want === 'lift' ? 0.8 : 0, 2); }
  }
  private mus = '';
}
void wrapA;
