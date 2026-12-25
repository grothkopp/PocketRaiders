import { Rng, clamp, clamp01, damp, dampA, lerp, smooth, wrapA, yawOf } from '../core/math';
import { AI_KITS } from '../data/kits';
import { item, type Stack } from '../data/items';
import { MACHINES, type MType } from '../data/machines';
import { armed, rollLoot } from '../data/loot';
import { EASE, type Ease, type EaseDef } from '../data/ease';
import { NAMES, LINES, type LineKey } from '../data/lines';
import { drowned, floodlit, setup, stepHappenings, type Flock, type Found, type Scene } from './happenings';
import { count, items, mk, put, take } from './inv';
import { buildMap, toLocal, toWorld, type GameMap, type MapId } from './mapgen';
import { MOVE, SHOT, World, type Collider } from './world';
import { IDLE, Raider, fitBag, type Cmd, type Kit } from './raider';
import { makeMachine, partsUpdate, stepMachine, hurtMachine, release, hearMachine } from './machines';
import { Brain, type Temper } from './brain';
import type { Barrel, Bullet, Entity, Ev, Exit, Fire, Grenade, LootBox, Machine, Shell, Smoke } from './types';

export type CondId = 'klar' | 'nacht' | 'sturm';
export interface Conditions { id: CondId; sight: number; hear: number; rich: number; dark: number }
export const CONDS: Record<CondId, Conditions> = {
  klar: { id: 'klar', sight: 1, hear: 1, rich: 1, dark: 0.15 },
  nacht: { id: 'nacht', sight: 0.8, hear: 1.1, rich: 1.45, dark: 0.85 },
  sturm: { id: 'sturm', sight: 0.72, hear: 0.6, rich: 1.2, dark: 0.4 },
};
export interface RaidOpts { map: MapId; cond: CondId; seed: number; kit: Kit; rep: number; canary: number; duration?: number; raiders?: number; /** how forgiving the raid is, hard when left out */ ease?: Ease; /** letters that may be found up there */ letters?: string[]; /** the player knows what the Overman is waiting for */ knows?: boolean }
export type RaidEnd = { how: 'lift' | 'hatch' | 'dead' | 'late'; by: string; where: string } | null;
export interface Prompt { kind: 'loot' | 'call' | 'go' | 'hatch' | 'hack' | 'revive' | 'letter' | 'shake' | 'up'; ref: any; dur: number; blocked?: string }

export class Raid {
  map: GameMap; w: World; rng: Rng; cond: Conditions; /** how forgiving this raid is */ E: EaseDef;
  time = 0; duration: number;
  player: Raider;
  raiders: Raider[] = []; brains = new Map<number, Brain>(); machines: Machine[] = [];
  bullets: Bullet[] = []; grenades: Grenade[] = []; shells: Shell[] = []; fires: Fire[] = []; smokes: Smoke[] = []; barrels: Barrel[] = [];
  boxes: LootBox[] = []; exits: Exit[] = [];
  events: Ev[] = [];
  end: RaidEnd = null;
  pathBudget = 0;
  rep: number;
  private barrelOf = new Map<Collider, Barrel>();
  private boxId = 1; private waveT = 200; private lateT: number; private giantAt: number; private warnT = 0;
  colTmp: Collider[] = []; scene!: Scene; flocks: Flock[] = []; letters: Found[] = []; read: string[] = [];

  constructor(public o: RaidOpts) {
    this.map = buildMap(o.map); this.w = this.map.world; this.rng = new Rng(o.seed); this.cond = CONDS[o.cond]; const E = (this.E = EASE[o.ease ?? 0]);
    this.duration = o.duration ?? 720; this.rep = o.rep;
    const r = this.rng, m = this.map;
    for (const l of m.loot) {
      const it = rollLoot(l.type, l.tier, this.cond.rich, r);
      if (r.chance(0.08)) it.length = 0;
      this.boxes.push({ id: this.boxId++, x: l.x, y: l.y, z: l.z, rot: l.rot, type: l.type, tier: l.tier, items: it, shown: 0, opened: false, t: 0 });
    }
    for (const b of m.barrels) {
      const y = this.w.h(b.x, b.z);
      const e: Barrel = { x: b.x, y, z: b.z, hp: 26, col: this.w.addCircle(b.x, b.z, 0.36, y - 0.5, y + 1.05, MOVE | SHOT, 'metall'), dead: false };
      this.barrels.push(e); this.barrelOf.set(e.col, e);
    }
    const D = this.duration, order = r.shuffle(m.exits.filter((e) => !e.hatch).map((_, i) => i));
    let k = 0;
    for (const e of m.exits) this.exits.push({ spot: e, state: 'idle', t: 0, by: 0, closeAt: e.hatch ? D * 0.98 : D * E.closes[order[k++]] });

    // the player starts away from the lifts, everybody else away from the player
    const lift = (q: { x: number; z: number }) => Math.min(...m.exits.map((e) => Math.hypot(q.x - e.x, q.z - e.z)));
    const spawns = r.shuffle([...m.spawns]), s0 = spawns.find((q) => lift(q) > 36) ?? [...spawns].sort((a, b) => lift(b) - lift(a))[0], far = (q: { x: number; z: number }) => +(Math.hypot(q.x - s0.x, q.z - s0.z) > 62); spawns.sort((a, b) => (a === s0 ? -1 : b === s0 ? 1 : far(b) - far(a)));
    const pl = (this.player = new Raider('', true));
    pl.equip(o.kit); pl.canaryLvl = o.canary; pl.ups = E.ups;
    this.placeRaider(pl, s0); this.kindness();
    for (const s of m.machines) {
      const n = s.type === 'assel' ? (o.ease ? r.int(1, 2) : r.int(2, 3)) : 1;
      let p = s.p * E.machines * (s.type === 'steiger' || s.type === 'brenner' ? E.big : 1);
      if (o.cond === 'nacht') p = Math.min(1, p * 1.2);
      if (!r.chance(p) || Math.hypot(s.x - s0.x, s.z - s0.z) < E.start) continue; // nobody drops in next to a machine
      for (let i = 0; i < n; i++) this.addMachine(s.type as MType, s.x + (n > 1 ? r.range(-s.r, s.r) * 0.6 : 0), s.z + (n > 1 ? r.range(-s.r, s.r) * 0.6 : 0), s.r);
    }
    const nR = o.raiders ?? E.raiders;
    let si = 1;
    for (let i = 0; i < nR; i++, si++) {
      if (!spawns[si]) break;
      this.addBot(spawns[si]);
      if (i === 1 && !o.ease && r.chance(0.6)) this.addDuo(spawns[si]);
    }
    this.lateT = r.range(35, 70);
    this.giantAt = D * (o.cond === 'nacht' ? 0.2 : 0.42) * r.range(0.8, 1.2) * (o.ease ? 1.3 : 1);
    for (const q of this.machines) partsUpdate(this, q, 0);
    setup(this, o.letters ?? []);
  }
  /** Something draws a machine to a place without telling it who is there. */
  lure(m: Machine, x: number, z: number) { hearMachine(this, m, x, z, 0.6, 'lure', 0); }

  // ---- Setup ---------------------------------------------------------------
  /** Outside of the hard shift the place is a little on the player's side: found rounds tend to fit, and one weapon waits close by. */
  private kindness() {
    const p = this.player, r = this.rng, E = this.E, own = p.kit.weapons.flatMap((w) => (w ? [item(w.id).w!.ammo] : []));
    if (own.length && E.fit) for (const b of this.boxes) for (const s of b.items) if (s && item(s.id).cat === 'munition' && !own.includes(s.id as typeof own[0]) && r.chance(E.fit)) { const id = r.pick(own); s.n = Math.max(1, Math.round((s.n * item(id).stack) / item(s.id).stack)); s.id = id; }
    if (!E.gift) return;
    const near = this.boxes.filter((b) => b.type !== 'medi' && b.type !== 'technik' && Math.hypot(b.x - p.x, b.z - p.z) > 5).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (near) near.items = [...near.items.slice(0, 2), ...armed(2, r)];
  }
  private placeRaider(q: Raider, s: { x: number; z: number }) {
    const f = this.w.nearestFree(s.x, s.z, 1) ?? s;
    q.x = f.x; q.z = f.z; q.y = this.w.h(q.x, q.z); q.yaw = q.moveYaw = yawOf(-q.x, -q.z);
    this.raiders.push(q);
  }
  private names: string[] = [];
  private bot(s: { x: number; z: number }, temper: Temper) {
    const r = this.rng;
    if (!this.names.length) this.names = r.shuffle([...NAMES]);
    const q = new Raider(this.names.pop()!, false, r.int(0, 7));
    q.equip(AI_KITS(r, temper, this.o.ease === 2 ? 0 : 1));
    q.voice = r.next();
    this.placeRaider(q, s);
    this.brains.set(q.id, new Brain(q, temper, r, this.time));
    return q;
  }
  private addBot(s: { x: number; z: number }) {
    // A good reputation brings friendlier company
    const g = clamp(this.rep / 100, -1, 1), e = this.E.hostile;
    const t = this.rng.weighted<Temper>([['jaeger', (2.4 - g * 1.5) * e], ['opportunist', 1.7 - g * 0.8], ['camper', (1 - g * 0.5) * e], ['profi', 2], ['scheu', 1.7], ['freund', 2 + g * 1.7]]);
    return this.bot(s, t);
  }
  private addDuo(s: { x: number; z: number }) {
    const a = this.raiders[this.raiders.length - 1], b = this.bot({ x: s.x + 2, z: s.z + 1 }, this.brains.get(a.id)!.temper);
    this.brains.get(b.id)!.leader = a.id; this.brains.get(b.id)!.mates.add(a.id); this.brains.get(a.id)!.mates.add(b.id);
  }
  addMachine(type: MType, x: number, z: number, r: number) {
    const f = MACHINES[type].clear ? this.w.nearestFree(x, z, MACHINES[type].clear) ?? this.w.nearestFree(x, z, 1) ?? { x, z } : { x, z };
    const m = makeMachine(type, f.x, f.z, r, this.w, this.rng);
    this.machines.push(m);
    return m;
  }

  // ---- Helpers -------------------------------------------------------------
  ev(t: string, x: number, y: number, z: number, o: Record<string, any> = {}) { if (this.events.length < 400) this.events.push({ t, x, y, z, ...o }); }
  ent(id: number): Entity | undefined { return this.raiders.find((q) => q.id === id) ?? this.machines.find((q) => q.id === id); }
  raider(id: number) { return this.raiders.find((q) => q.id === id); }
  smokeBetween(x0: number, z0: number, x1: number, z1: number) {
    for (const s of this.smokes) {
      const dx = x1 - x0, dz = z1 - z0, t = clamp01(((s.x - x0) * dx + (s.z - z0) * dz) / (dx * dx + dz * dz + 1e-6));
      if (Math.hypot(x0 + dx * t - s.x, z0 + dz * t - s.z) < s.r * 0.8) return true;
    }
    return false;
  }
  sees(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    return !(this.smokes.length && this.smokeBetween(x0, z0, x1, z1)) && this.w.los(x0, y0, z0, x1, y1, z1);
  }
  /** Can `a` see any of raider b? Head first, then body. */
  seesRaider(x: number, y: number, z: number, b: Raider) {
    return this.sees(x, y, z, b.x, b.y + b.height * 0.92, b.z) || this.sees(x, y, z, b.x, b.y + b.height * 0.5, b.z);
  }
  /** Everyone within earshot hears it; walls swallow almost half of the range. */
  noise(x: number, z: number, r: number, kind: string, src: number) {
    r *= this.cond.hear * drowned(this, kind);
    for (const m of this.machines) if (!m.dead && m.id !== src) {
      const d = Math.hypot(m.x - x, m.z - z);
      if (d < r * m.def.hear && (d < r * 0.55 || this.w.los(m.x, m.y + 1.5, m.z, x, this.w.h(x, z) + 1.2, z))) hearMachine(this, m, x, z, d / r, kind, src);
    }
    for (const [id, b] of this.brains) if (id !== src) {
      const q = b.r, d = Math.hypot(q.x - x, q.z - z);
      if (!q.dead && !q.gone && d < r && (d < r * 0.55 || this.w.los(q.x, q.eye, q.z, x, this.w.h(x, z) + 1.2, z))) b.hear(this, x, z, d / r, kind, src);
    }
  }
  speak(q: Raider, key: LineKey, force = false) {
    if (!force && q.say && this.time - q.say.t < 2.2) return;
    const n = Math.floor(this.rng.next() * LINES[key].length);
    q.say = { key, text: n, t: this.time };
    this.ev('say', q.x, q.y + 1.9, q.z, { id: q.id, key, n, voice: q.voice, player: q.isPlayer });
    this.noise(q.x, q.z, 11, 'voice', q.id);
  }
  inside(x: number, z: number) {
    for (let i = 0; i < this.map.blds.length; i++) { const b = this.map.blds[i], l = toLocal(b, x, z); if (Math.abs(l.x) < b.w / 2 && Math.abs(l.z) < b.d / 2) return i; }
    return -1;
  }

  // ---- Main loop -----------------------------------------------------------
  step(dt: number, cmd: Cmd) {
    if (this.end) return;
    this.time += dt; this.pathBudget = 2;
    for (const q of this.raiders) {
      if (q.dead || q.gone) continue;
      const c = q.isPlayer ? cmd : this.brains.get(q.id)!.think(this, dt);
      this.stepRaider(q, q.downed ? { ...IDLE, mx: c.mx, mz: c.mz, use: c.use, interact: c.interact } : c, dt);
      if (this.end) return;
    }
    for (const m of this.machines) stepMachine(this, m, dt);
    this.separate();
    this.stepBullets(dt); this.stepGrenades(dt); this.stepShells(dt); this.stepFields(dt); this.stepExits(dt); this.director(dt); stepHappenings(this, dt);
    this.machines = this.machines.filter((m) => !(m.dead && m.deadT > 40));
    this.raiders = this.raiders.filter((q) => q.isPlayer || !(q.gone || (q.dead && this.time - q.lastHurt > 60)));
    for (const id of this.brains.keys()) if (!this.raiders.some((q) => q.id === id)) this.brains.delete(id);
  }

  private director(dt: number) {
    const D = this.duration, t = this.time;
    if (t > this.lateT) { // latecomers arrive in a running raid
      this.lateT = t < D * 0.72 ? t + this.rng.range(35, 75) : 1e9;
      const far = this.map.spawns.filter((s) => this.raiders.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 42));
      if (far.length && this.raiders.filter((q) => !q.dead && !q.gone).length < this.E.people && this.o.raiders === undefined) this.addBot(this.rng.pick(far));
    }
    if (t > this.waveT) { // reinforcements from the edge
      this.waveT = t + this.rng.range(80, 120) * this.E.wave;
      const p = this.player, far = this.map.spawns.filter((s) => Math.hypot(p.x - s.x, p.z - s.z) > 45);
      if (far.length && this.machines.filter((m) => !m.dead && m.type !== 'assel' && m.type !== 'posten').length < this.E.crowd) {
        const s = this.rng.pick(far), poi = this.rng.pick(this.map.pois);
        const m = this.addMachine(this.rng.weighted<MType>([['nieter', 4], ['walze', 3], ['melder', 3], ['brenner', 1.6], ['steiger', t > D * 0.5 ? this.E.big : 0]]), s.x, s.z, 18);
        m.home.x = poi.x; m.home.z = poi.z;
      }
    }
    if (t > this.giantAt) { this.giantAt = 1e9; this.addGiant(); }
    for (const mark of [D * 0.5, D - 120, D - 60, D - 30, D - 10]) if (t - dt < mark && t >= mark) this.ev('clock', this.player.x, 0, this.player.z, { left: Math.round(D - mark) });
    if (t > D - 60) { this.warnT -= dt; if (this.warnT < 0) { this.warnT = 7; this.ev('siren', this.player.x, this.player.y, this.player.z); } }
    if (t >= D && !this.end) this.finish('late', '', '');
  }
  addGiant() {
    const g = this.map.giant, p = this.player;
    let best = 0, bd = 0;
    g.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > bd) { bd = d; best = i; } });
    const m = makeMachine('ober', g[best].x, g[best].z, 0, this.w, this.rng);
    m.giantI = best; this.machines.push(m);
    this.ev('giant', m.x, m.y, m.z);
    return m;
  }

  private separate() {
    const L = this.raiders;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (a.dead || b.dead || a.gone || b.gone) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.01 && d < 0.7) { const k = (0.7 - d) / d / 2; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
    }
    for (const m of this.machines) {
      if (m.dead || m.def.fly || m.type === 'assel') continue;
      const R = m.def.r + 0.35;
      for (const q of L) {
        if (q.dead || q.gone) continue;
        const dx = q.x - m.x, dz = q.z - m.z, d = Math.hypot(dx, dz);
        if (d < R && d > 0.01) { q.x += (dx / d) * (R - d); q.z += (dz / d) * (R - d); this.w.resolve(q, 0.34, q.y, 0.45); }
      }
    }
  }

  // ---- Raiders -------------------------------------------------------------
  private stepRaider(q: Raider, c: Cmd, dt: number) {
    const w = this.w, t = this.time;
    q.cool -= dt; q.rollCd -= dt; q.swapT -= dt; q.throwCd -= dt; q.fistCd -= dt; q.slowT -= dt;
    q.bloom = Math.max(0, q.bloom - dt * 5);
    if (q.isPlayer && this.E.regen && !q.downed && q.hp < q.maxHp && t - q.lastHurt > 6 && q.cold <= 0) q.hp = Math.min(q.maxHp, q.hp + this.E.regen * dt); // catching one's breath
    if (q.downed) {
      q.bleed -= dt * (this.brains.has(q.id) ? 1.4 : 1);
      if (q.bleed <= 0) { this.killRaider(q, q.lastHurtBy, 'bleed'); return; }
    }
    if (c.light !== undefined) q.light = c.light;
    if (c.emote) this.emote(q, c.emote);
    // stance
    const mag = Math.min(1, Math.hypot(c.mx, c.mz));
    q.aiming = c.aim !== null && q.rollT <= 0 && !q.downed;
    q.crouch = c.crouch && q.rollT <= 0;
    q.sprinting = c.sprint && !q.crouch && !q.aiming && mag > 0.5 && q.stam > 1 && !q.downed && !q.act;
    if (q.act && (c.roll || (c.fire && q.act.kind !== 'reload') || (mag > 0.35 && q.act.kind !== 'use' && q.act.kind !== 'up' && q.act.kind !== 'reload'))) { this.ev('cancel', q.x, q.y, q.z, { id: q.id }); q.act = null; }
    if (mag > 0.3) q.openBox = null;
    if (q.latched) this.struggle(q, c, mag, dt);
    // roll, which also vaults low cover
    if (c.roll && q.rollCd <= 0 && q.stam >= 22 && !q.downed) {
      const yaw = mag > 0.2 ? yawOf(c.mx, c.mz) : q.yaw;
      q.rollT = 0.46; q.rollCd = 0.75; q.rollX = Math.sin(yaw); q.rollZ = Math.cos(yaw); q.stam -= 24; q.moveYaw = yaw; q.burnT = Math.max(0, q.burnT - 1.5); q.openBox = null;
      this.ev('roll', q.x, q.y, q.z, { id: q.id });
      this.noise(q.x, q.z, 10, 'step', q.id);
    }
    const ws = q.stats, depth = w.waterDepth(q.x, q.z);
    let sp = q.downed ? 0.9 : q.crouch ? 2 : q.sprinting ? 5.9 : 3.9;
    if (!q.downed) {
      if (ws) sp *= q.crouch ? 1 : ws.move;
      if (q.shieldMax > 100) sp *= 0.95;
      if (q.aiming) sp *= 0.72;
      if (q.act?.kind === 'use') sp *= 0.55;
      if (q.latched) sp *= 0.6;
      if (q.slowT > 0) sp *= 0.55;
      if (depth > 0.15) sp *= depth > 0.85 ? 0.46 : 0.62;
    }
    q.stam = clamp(q.stam + (q.sprinting ? -10 : mag > 0.2 ? 11 : 19) * dt, 0, 100);
    let tx = c.mx * sp, tz = c.mz * sp;
    const k = Math.hypot(c.mx, c.mz) > 1 ? 1 / Math.hypot(c.mx, c.mz) : 1;
    tx *= k; tz *= k;
    if (q.rollT > 0) { q.rollT -= dt; tx = q.rollX * 7.6; tz = q.rollZ * 7.6; q.vx = tx; q.vz = tz; }
    q.vx = damp(q.vx, tx, 13, dt); q.vz = damp(q.vz, tz, 13, dt);
    // steep ground: slide down, never climb
    const sl = w.slope(q.x, q.z);
    let mx = q.vx * dt, mz = q.vz * dt;
    if (sl > 0.95) {
      const gx = w.h(q.x + 0.5, q.z) - w.h(q.x - 0.5, q.z), gz = w.h(q.x, q.z + 0.5) - w.h(q.x, q.z - 0.5);
      mx = mx * 0.3 - (gx / sl) * 5 * dt; mz = mz * 0.3 - (gz / sl) * 5 * dt;
    } else {
      const step = Math.hypot(mx, mz);
      if (step > 1e-5) {
        const L = 0.45, ux = mx / step, uz = mz / step, y0 = w.h(q.x, q.z);
        if (w.h(q.x + ux * L, q.z + uz * L) - y0 > L * 1.05) {
          if (w.h(q.x + Math.sign(ux) * L, q.z) - y0 < L) mz = 0; else if (w.h(q.x, q.z + Math.sign(uz) * L) - y0 < L) mx = 0; else { mx = 0; mz = 0; }
        }
      }
    }
    const ox = q.x, oz = q.z;
    q.x += mx; q.z += mz;
    w.resolve(q, 0.34, q.y, q.rollT > 0 ? 1.2 : 0.42);
    const moved = Math.hypot(q.x - ox, q.z - oz);
    q.speed = moved / dt;
    // height follows the ground, low obstacles while rolling
    let gy = w.h(q.x, q.z);
    if (q.rollT > 0) for (const o of w.near(q.x, q.z, 0.3, this.colTmp)) if (o.mask & MOVE && o.y1 < q.y + 1.3 && o.y1 > gy) gy = Math.max(gy, o.y1);
    if (gy < q.y - 0.05) { q.fallV += 22 * dt; q.y = Math.max(gy, q.y - q.fallV * dt); } else { q.fallV = 0; q.y = gy > q.y ? Math.min(gy, q.y + 9 * dt) : gy; if (gy - q.y > 1) q.y = gy; }
    // facing
    if (mag > 0.1) q.moveYaw = dampA(q.moveYaw, yawOf(c.mx, c.mz), 14, dt);
    q.yaw = dampA(q.yaw, c.aim !== null ? c.aim : q.moveYaw, c.aim !== null ? 20 : 10, dt);
    // footsteps
    if (q.rollT <= 0 && !q.downed) {
      q.stepD += moved;
      if (q.stepD > (q.sprinting ? 1.55 : q.crouch ? 0.95 : 1.2)) {
        q.stepD = 0;
        const r = (q.crouch ? 2.2 : q.sprinting ? 17 : 8.5) * (depth > 0.1 ? 1.5 : 1) * (mag < 0.6 && !q.sprinting ? 0.65 : 1);
        this.ev('step', q.x, q.y, q.z, { id: q.id, r, wet: depth > 0.1, in: q.indoors >= 0, c: q.crouch, s: q.sprinting });
        this.noise(q.x, q.z, r, 'step', q.id);
      }
    }
    // hiding: bush, dark, posture
    q.inBush = false;
    for (const b of this.map.bushes) if (!b.burnt && Math.hypot(b.x - q.x, b.z - q.z) < b.r * 0.92) { q.inBush = true; break; }
    q.indoors = this.inside(q.x, q.z);
    let lit = 0;
    for (const l of this.map.lamps) { const d = Math.hypot(l.x - q.x, l.z - q.z); if (d < l.r) lit = Math.max(lit, 1 - d / l.r); }
    if (q.indoors < 0) lit = Math.max(lit, floodlit(this)); q.lit = lit;
    let ex = q.crouch || q.downed ? 0.62 : 1;
    ex *= q.speed > 4.5 ? 1.25 : q.speed > 0.4 ? 1 : 0.8;
    ex *= lerp(1, 0.45, this.cond.dark * (1 - lit));
    if (q.light) ex = Math.max(ex, 0.95) * 1.2;
    if (q.inBush) ex *= q.crouch ? 0.1 : 0.4;
    if (t - q.lastShot < 1.2 && ws && !ws.silenced && ws.noise > 10) ex = Math.max(ex, q.inBush ? 0.7 : 1.2);
    q.expo = ex; q.hidden = clamp01(1 - ex);
    // status effects
    if (q.burnT > 0) { q.burnT -= dt; this.hurtRaider(q, 6 * dt, 0, 'fire', true); if (q.dead) return; if (depth > 0.1) q.burnT = 0; }
    if (q.latched) { if (q.latched.dead) q.latched = null; else this.hurtRaider(q, (q.isPlayer ? this.E.drill : 11) * dt, q.latched.id, 'assel', true); if (q.dead) return; }
    // the sea is cold: it does not kill, but it leaves nobody unharmed
    if (depth > 1.1) { q.cold += dt; if (q.cold > 5 && q.hp > 15) { if (q.cold - dt <= 5) this.ev('cold', q.x, q.y, q.z, { id: q.id }); q.hp -= 2.5 * dt; } } else q.cold = Math.max(0, q.cold - dt * 2);
    // aim
    q.focus = q.aiming ? clamp01(q.focus + dt * (q.speed > 1 ? 0.25 : 1.1)) : Math.max(0, q.focus - dt * 3);
    if (q.isPlayer) this.assist(q);
    // actions
    if (c.interact && !q.act) this.startInteract(q);
    if (c.use && (!q.act || q.act.kind === 'reload')) this.startUse(q, c.use);
    if (c.swap && q.kit.weapons[1 - q.cur]) { q.cur = (1 - q.cur) as 0 | 1; q.swapT = 0.35; q.act = q.act?.kind === 'reload' ? null : q.act; this.ev('swap', q.x, q.y, q.z, { id: q.id }); }
    if (c.reload) this.startReload(q);
    if (c.throwAt && q.throwCd <= 0 && !q.downed) this.throwIt(q, c.throwAt);
    if (q.act) { q.act.t += dt; if (q.act.t >= q.act.dur) this.doneAction(q); }
    if (c.fire && q.aiming && !q.act && q.swapT <= 0) this.shoot(q);
    else if (c.fire && q.aiming && q.act?.kind === 'reload' && ws?.single && q.weapon!.mag! > 0) { q.act = null; }
    if (q.openBox) { const b = q.openBox; if (Math.hypot(b.x - q.x, b.z - q.z) > 2.6) q.openBox = null; else if (b.shown < b.items.length) { b.t += dt; if (b.t > 0.55) { b.t = 0; b.shown++; this.ev('reveal', b.x, b.y, b.z, { id: q.id, item: b.items[b.shown - 1]?.id }); this.noise(b.x, b.z, 5, 'loot', q.id); } } }
  }

  /** With a pillbug on the back: rolling, the big button or wild steering all throw it off, and none of it costs stamina. */
  private struggle(q: Raider, c: Cmd, mag: number, dt: number) {
    q.latchT += dt;
    if (mag > 0.5) { const a = yawOf(c.mx, c.mz); if (Math.abs(wrapA(a - q.wigYaw)) > 1.7) { q.wigYaw = a; q.wig++; } }
    if (c.roll || c.interact || q.wig >= 4 || (q.isPlayer && q.latchT > this.E.hold)) { this.shakeOff(q); c.interact = false; }
  }
  shakeOff(q: Raider) {
    const m = q.latched; if (!m) return;
    const a = q.speed > 0.6 ? q.moveYaw : q.yaw, soft = q.isPlayer && !!this.o.ease;
    q.latched = null; m.latch = 0; m.mode = 'flip'; m.mt = m.open = soft ? 3.6 : 2.6; m.x = q.x - Math.sin(a) * 1.7; m.z = q.z - Math.cos(a) * 1.7; this.w.resolve(m, 0.3, q.y, 0.4);
    if (soft) for (const o of this.machines) if (o.type === 'assel' && o !== m && Math.hypot(o.x - q.x, o.z - q.z) < 9) o.cd = Math.max(o.cd, 2.4); // one at a time
    this.ev('shake', q.x, q.y, q.z, { id: q.id });
    hurtMachine(this, m, m.parts[1], soft ? 14 : 6, 9, q.id);
  }
  startReload(q: Raider) {
    const w = q.weapon, s = q.stats;
    if (!w || !s || q.act || w.mag! >= s.mag || q.rollT > 0) return false;
    if (count(q.kit.bag, s.ammo) + count(q.kit.pocket, s.ammo) <= 0) return false;
    q.act = { kind: 'reload', t: 0, dur: s.reload };
    this.ev('reload', q.x, q.y, q.z, { id: q.id, w: w.id, dur: s.reload });
    return true;
  }
  startUse(q: Raider, id: string) {
    const d = item(id);
    if (!count(q.kit.bag, id) && !count(q.kit.pocket, id)) return;
    if (q.downed && id !== 'spritze') return;
    if (d.shieldHeal && q.shield >= q.shieldMax) return;
    if (d.heal && q.hp >= q.maxHp && id !== 'spritze') return;
    q.act = { kind: 'use', id, t: 0, dur: d.useTime! * (q.downed ? 2 : 1) };
    this.ev('use', q.x, q.y, q.z, { id: q.id, item: id, dur: q.act.dur });
  }
  prompt(q: Raider): Prompt | null {
    let best: Prompt | null = null, bd = 1.9;
    const see = (x: number, z: number, m: number) => { const d = Math.hypot(x - q.x, z - q.z) * m; return d < bd ? ((bd = d), true) : false; };
    if (q.latched) return { kind: 'shake', ref: q.latched, dur: 0 };
    if (q.downed) return q.ups > 0 ? { kind: 'up', ref: q, dur: 1.8 } : null;
    for (const e of this.exits) {
      if (Math.abs(e.spot.x - q.x) > 7 || Math.abs(e.spot.z - q.z) > 7) continue;
      if (e.spot.hatch) { if (e.state !== 'closed' && see(e.spot.x, e.spot.z, 0.7)) best = { kind: 'hatch', ref: e, dur: 2, blocked: count(q.kit.bag, 'schluessel') + count(q.kit.pocket, 'schluessel') ? undefined : 'key' }; continue; }
      if (e.state === 'closed') continue;
      const l = toLocal(e.spot, q.x, q.z);
      if (e.state === 'open' && Math.abs(l.x) < 2.1 && Math.abs(l.z) < 2.1) return { kind: 'go', ref: e, dur: 1 };
      const p = toWorld(e.spot, 3.2, 2.6);
      if (e.state === 'idle' && see(p.x, p.z, 0.75)) best = { kind: 'call', ref: e, dur: 1.4 };
    }
    for (const r of this.raiders) if (r !== q && r.downed && !r.dead && see(r.x, r.z, 0.6)) best = { kind: 'revive', ref: r, dur: 3.2 };
    for (const m of this.machines) if (m.type === 'posten' && !m.dead && !m.off && see(m.x, m.z, 0.9)) {
      if (Math.abs(wrapA(yawOf(q.x - m.x, q.z - m.z) - m.yaw)) > 1.7 && m.alert < 2) best = { kind: 'hack', ref: m, dur: 2.2 };
    }
    if (q.isPlayer) for (const l of this.letters) if (see(l.x, l.z, 0.9)) best = { kind: 'letter', ref: l, dur: 0.5 };
    for (const b of this.boxes) if ((!b.opened || b.items.some((i) => i)) && see(b.x, b.z, b.opened ? 1.15 : 1)) best = { kind: 'loot', ref: b, dur: b.opened || b.type === 'rucksack' || b.type === 'wrack' ? 0.25 : 1.1 };
    return best;
  }
  startInteract(q: Raider) {
    const p = this.prompt(q);
    if (!p || p.blocked) return null;
    if (p.kind === 'shake') { this.shakeOff(q); return p; }
    q.act = { kind: p.kind === 'loot' ? 'open' : p.kind, t: 0, dur: p.dur, ref: p.ref };
    this.ev('act', q.x, q.y, q.z, { id: q.id, kind: p.kind, dur: p.dur });
    if (p.kind === 'loot') this.noise(q.x, q.z, 7, 'loot', q.id);
    return p;
  }
  private doneAction(q: Raider) {
    const a = q.act!;
    q.act = null;
    if (a.kind === 'reload') {
      const w = q.weapon!, s = q.stats!, need = s.single ? 1 : s.mag - w.mag!;
      let n = take(q.kit.bag, s.ammo, need);
      if (n < need) n += take(q.kit.pocket, s.ammo, need - n);
      w.mag! += n;
      this.ev('loaded', q.x, q.y, q.z, { id: q.id });
      if (s.single && w.mag! < s.mag) this.startReload(q);
    } else if (a.kind === 'use') {
      const d = item(a.id!);
      if (!take(q.kit.bag, a.id!, 1) && !take(q.kit.pocket, a.id!, 1)) return;
      if (q.downed) { q.downed = false; q.hp = 35; q.stam = 100; this.ev('revived', q.x, q.y, q.z, { id: q.id }); return; }
      if (d.heal) q.hp = Math.min(q.maxHp, q.hp + d.heal);
      if (d.shieldHeal) q.shield = Math.min(q.shieldMax, q.shield + d.shieldHeal);
      if (a.id === 'spritze') q.stam = 100;
      this.ev('healed', q.x, q.y, q.z, { id: q.id });
    } else if (a.kind === 'open') {
      const b = a.ref as LootBox;
      if (!b.opened) { b.opened = true; q.looted++; }
      q.openBox = b; this.ev('open', b.x, b.y, b.z, { id: q.id, type: b.type });
    } else if (a.kind === 'call') {
      const e = a.ref as Exit;
      if (e.state === 'idle') { e.state = 'called'; e.t = 0; e.by = q.id; this.ev('called', e.spot.x, e.spot.y, e.spot.z, { id: q.id }); }
    } else if (a.kind === 'go') {
      const e = a.ref as Exit;
      if (e.state === 'open') { e.state = 'leaving'; e.t = 0; this.ev('doors', e.spot.x, e.spot.y, e.spot.z, { open: false }); }
    } else if (a.kind === 'hatch') {
      if (take(q.kit.bag, 'schluessel', 1) || take(q.kit.pocket, 'schluessel', 1)) this.leave(q, 'hatch', (a.ref as Exit).spot.name);
    } else if (a.kind === 'letter') {
      const l = a.ref as Found; this.letters = this.letters.filter((k) => k !== l); this.read.push(l.id); this.ev('letter', l.x, l.y, l.z, { id: q.id, letter: l.id });
    } else if (a.kind === 'up') {
      q.ups--; q.downed = false; q.hp = 60; q.stam = 100; q.guard = this.time + 3; this.ev('revived', q.x, q.y, q.z, { id: q.id });
      for (const m of this.machines) if (!m.dead && m.type !== 'ober' && Math.hypot(m.x - q.x, m.z - q.z) < 6) m.stun = Math.max(m.stun, 1.6); // a moment to get away
    } else if (a.kind === 'hack') {
      const m = a.ref as Machine;
      m.off = true; m.dead = true; m.state = 'dead'; m.alert = 0; m.deadT = -1e9;
      q.kills.posten = (q.kills.posten ?? 0) + 1;
      this.dropMachine(m); this.ev('hacked', m.x, m.y + 2, m.z, { id: q.id });
    } else if (a.kind === 'revive') {
      const r = a.ref as Raider;
      if (r.downed && !r.dead) {
        r.downed = false; r.hp = 40; q.helped++;
        this.ev('revived', r.x, r.y, r.z, { id: r.id, by: q.id });
        this.brains.get(r.id)?.thank(this, q);
        if (r.isPlayer) this.speak(q, 'dabei', true);
      }
    }
  }
  dropMachine(m: Machine) {
    const it = machineDrop(m, this.rng);
    if (!it.length) return;
    this.boxes.push({ id: this.boxId++, x: m.x, y: this.w.h(m.x, m.z), z: m.z, rot: m.yaw, type: 'wrack', tier: 1, items: it, shown: 0, opened: false, t: 0, owner: m.type });
  }
  dropItem(q: Raider, s: Stack) {
    let b = this.boxes.find((o) => o.type === 'rucksack' && o.owner === '_' && Math.hypot(o.x - q.x, o.z - q.z) < 1.6);
    if (!b) { b = { id: this.boxId++, x: q.x + Math.sin(q.yaw) * 0.7, y: q.y, z: q.z + Math.cos(q.yaw) * 0.7, rot: q.yaw, type: 'rucksack', tier: 1, items: [], shown: 0, opened: true, t: 0, owner: '_' }; this.boxes.push(b); }
    b.items.push(s); b.shown = b.items.length;
    this.ev('drop', b.x, b.y, b.z);
  }

  private emote(q: Raider, id: string) {
    if (id === 'schicht') { // the one sentence the Overman has been waiting for
      this.speak(q, 'schicht', true);
      const m = this.machines.find((k) => k.type === 'ober' && !k.dead); if (m && this.o.knows && q.indoors < 0 && (m.tracks.get(q.id)?.seen || Math.hypot(m.aim.x - q.x, m.aim.z - q.z) < 7)) release(this, m, q);
      return;
    }
    this.speak(q, id === 'komm' ? 'gruss' : id === 'weg' ? 'abstand' : id === 'danke' ? 'danke' : 'frieden', true);
    this.ev('emote', q.x, q.y, q.z, { id: q.id, emote: id });
    for (const b of this.brains.values()) {
      const o = b.r;
      if (o.dead || o === q || Math.hypot(o.x - q.x, o.z - q.z) > 17 || !this.seesRaider(o.x, o.eye, o.z, q)) continue;
      b.hearEmote(this, q, id);
    }
  }

  // ---- Shooting ------------------------------------------------------------
  /** Soft target help for touch aiming: picks what lies close to the stick direction. */
  private assist(q: Raider) {
    q.aimPt = null;
    const s = q.stats;
    if (!q.aiming || !s) return;
    const ex = q.x, ey = q.y + 1.4, ez = q.z;
    let best = 0.2;
    const tryPt = (x: number, y: number, z: number, r: number, bonus: number, ent: Entity, part?: string, weak?: boolean) => {
      const d = Math.hypot(x - ex, z - ez);
      if (d > s.range * 1.05 || d < 0.3) return;
      const off = Math.abs(wrapA(yawOf(x - ex, z - ez) - q.yaw)) / this.E.assist;
      const lim = Math.min(0.3, 0.075 + (r * 1.1) / d);
      if (off > lim) return;
      const score = off - bonus + d * 0.0016;
      if (score >= best) return;
      if (!this.sees(ex, ey, ez, x, y, z)) return;
      best = score; q.aimPt = { x, y, z, ent, part, weak };
    };
    for (const r of this.raiders) {
      if (r === q || r.dead || r.gone) continue;
      const b = this.brains.get(r.id);
      if (b && b.isFriend(q.id)) continue;
      if (r.inBush && r.crouch && Math.hypot(r.x - q.x, r.z - q.z) > 3.5 && this.time - r.lastShot > 1) continue;
      tryPt(r.x, r.y + r.height * 0.62, r.z, 0.45, r.downed ? -0.05 : 0.02, r);
    }
    for (const m of this.machines) {
      if (m.dead || Math.hypot(m.x - ex, m.z - ez) > s.range + 6) continue;
      for (const p of m.parts) {
        if (p.broken || (p.d.open && m.open <= 0)) continue;
        // armour in front hides the weak spot behind it
        if (p.d.weak && m.parts.some((o) => o !== p && !o.broken && !(o.d.open && m.open <= 0) && o.d.armor > p.d.armor && segSphere(ex, ey, ez, p.x, p.y, p.z, o.x, o.y, o.z, o.d.r * 0.86) >= 0)) continue;
        tryPt(p.x, p.y, p.z, p.d.r, p.d.weak ? 0.02 + q.focus * 0.09 : 0, m, p.d.id, p.d.weak);
      }
    }
  }
  shoot(q: Raider, at?: { x: number; y: number; z: number }) {
    const w = q.weapon, s = q.stats;
    if (!w || !s || q.cool > 0 || q.rollT > 0) return false;
    if (w.mag! <= 0) {
      if (!this.startReload(q)) { q.cool = 0.4; this.ev('empty', q.x, q.y, q.z, { id: q.id }); }
      return false;
    }
    const pt = at ?? q.aimPt;
    q.cool = 1 / s.rate; w.mag!--; q.lastShot = this.time;
    const fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
    const mx = q.x + fx * 0.62 + fz * 0.16, my = q.y + 1.32, mz = q.z + fz * 0.62 - fx * 0.16;
    this.ev('shot', mx, my, mz, { id: q.id, w: w.id, yaw: q.yaw, sil: s.silenced || s.noise < 10 });
    this.noise(q.x, q.z, s.noise, 'shot', q.id);
    const back = this.w.ray(q.x, my, q.z, mx, my, mz, SHOT, false);
    let yaw = q.yaw, slope = 0;
    if (pt) { yaw = yawOf(pt.x - mx, pt.z - mz); slope = (pt.y - my) / Math.max(0.6, Math.hypot(pt.x - mx, pt.z - mz)); if (Math.abs(wrapA(yaw - q.yaw)) > 0.4) yaw = q.yaw; }
    else { const g = this.w.h(q.x + fx * 13, q.z + fz * 13) + 1.1; slope = clamp((g - my) / 13, -0.5, 0.5); }
    const sp = (s.spread * Math.PI) / 180 * (1 + q.bloom) * (q.speed > 1 ? 1.5 : 1) * (1 - q.focus * 0.55) * (q.crouch ? 0.85 : 1);
    if (s.arc) { this.arc(q, mx, my, mz, yaw, s.dmg, s.range); }
    else for (let i = 0; i < (s.pellets ?? 1); i++) {
      if (back.t < 1) { this.ev('hit', back.x, back.y, back.z, { surf: back.col?.surf ?? 'stein' }); break; }
      const g = () => (this.rng.next() + this.rng.next() - 1) * sp;
      const a = yaw + g(), v = slope + g() * 0.6, n = 1 / Math.hypot(1, v);
      this.bullets.push({ x: mx, y: my, z: mz, vx: Math.sin(a) * s.speed * n, vy: v * s.speed * n, vz: Math.cos(a) * s.speed * n, dmg: s.dmg, pen: s.pen, owner: q.id, mach: false, left: s.range * 1.15, bolt: w.id === 'nagler' });
    }
    q.bloom = Math.min(3.2, q.bloom + s.recoil * 0.55); q.focus = Math.max(0, q.focus - s.recoil * 0.12);
    return true;
  }
  /** Electric arc: jumps to the closest machines, only shoves people. */
  private arc(q: Raider, x: number, y: number, z: number, yaw: number, dmg: number, range: number) {
    const pts: number[] = [x, y, z];
    let cx = x, cy = y, cz = z, a = yaw;
    const used = new Set<number>();
    for (let hop = 0; hop < 3; hop++) {
      let best: Entity | null = null, bd = hop ? 5.5 : range, by = 0;
      for (const e of [...this.machines, ...this.raiders]) {
        if (e.dead || used.has(e.id) || e === q || (e.kind === 'raider' && (e.gone || this.brains.get(e.id)?.isFriend(q.id)))) continue;
        const ey = e.kind === 'machine' ? e.parts[0].y : e.y + 1.1, d = Math.hypot(e.x - cx, e.z - cz);
        if (d > bd || (!hop && Math.abs(wrapA(yawOf(e.x - cx, e.z - cz) - a)) > 0.3 + 0.6 / d) || !this.sees(cx, cy, cz, e.x, ey, e.z)) continue;
        bd = d; best = e; by = ey;
      }
      if (!best) break;
      used.add(best.id); pts.push(best.x, by, best.z); cx = best.x; cy = by; cz = best.z;
      const f = dmg * (1 - hop * 0.25);
      if (best.kind === 'machine') { hurtMachine(this, best, best.parts.find((p) => !p.broken && p.d.weak && !p.d.open) ?? best.parts[0], f * 2.2, 99, q.id); best.stun = Math.max(best.stun, best.type === 'ober' ? 0 : best.type === 'steiger' ? 0.02 : 0.12); }
      else { this.hurtRaider(best, f * 0.8, q.id, 'arc'); best.slowT = 0.4; }
    }
    if (pts.length === 3) { const h = this.w.ray(x, y, z, x + Math.sin(yaw) * 5, y - 0.6, z + Math.cos(yaw) * 5, SHOT); pts.push(h.x, h.y, h.z); }
    this.ev('arc', x, y, z, { pts });
  }
  private stepBullets(dt: number) {
    const L = this.bullets;
    for (let i = L.length - 1; i >= 0; i--) {
      const b = L[i];
      const sp = Math.hypot(b.vx, b.vy, b.vz), len = Math.min(b.left, sp * dt), k = len / sp;
      const x1 = b.x + b.vx * k, y1 = b.y + b.vy * k, z1 = b.z + b.vz * k;
      const h = this.w.ray(b.x, b.y, b.z, x1, y1, z1, SHOT);
      let t = h.t, who: Entity | null = null, part: Machine['parts'][0] | null = null;
      for (const q of this.raiders) {
        if (q.id === b.owner || q.dead || q.gone || (q.rollT > 0.12 && q.rollT < 0.42)) continue;
        const s = segCyl(b.x, b.y, b.z, x1, y1, z1, q.x, q.z, 0.36, q.y, q.y + q.height);
        if (s >= 0 && s < t) { t = s; who = q; part = null; }
      }
      for (const m of this.machines) {
        if (m.id === b.owner || m.dead || (b.mach && m.type !== 'assel')) continue;
        const reach = m.type === 'ober' ? 16 : m.def.r + 3 + len;
        if (Math.abs(m.x - b.x) > reach || Math.abs(m.z - b.z) > reach) continue;
        for (const p of m.parts) {
          if (p.broken || (p.d.open && m.open <= 0)) continue;
          const s = segSphere(b.x, b.y, b.z, x1, y1, z1, p.x, p.y, p.z, p.d.r);
          if (s >= 0 && s < t) { t = s; who = m; part = p; }
        }
      }
      const hx = b.x + (x1 - b.x) * t, hy = b.y + (y1 - b.y) * t, hz = b.z + (z1 - b.z) * t;
      if (who) {
        if (who.kind === 'raider') { this.hurtRaider(who, b.dmg, b.owner, b.mach ? 'machine' : 'gun'); this.ev('flesh', hx, hy, hz, { id: who.id, shield: who.shield > 0 }); }
        else hurtMachine(this, who, part!, b.dmg, b.pen, b.owner, hx, hy, hz);
        L.splice(i, 1);
      } else if (h.t < 1) {
        const bar = h.col && this.barrelOf.get(h.col);
        if (bar) this.hurtBarrel(bar, b.dmg, b.owner);
        this.ev('hit', hx, hy, hz, { surf: h.col?.surf ?? 'erde', nx: h.nx, nz: h.nz, bolt: b.bolt });
        if (!b.mach) this.noise(hx, hz, 7, 'hit', b.owner);
        L.splice(i, 1);
      } else { b.x = x1; b.y = y1; b.z = z1; b.vy -= 1.2 * dt; b.left -= len; if (b.left <= 0.01) L.splice(i, 1); }
    }
  }
  hurtBarrel(b: Barrel, dmg: number, owner: number) {
    if (b.dead) return;
    b.hp -= dmg;
    if (b.hp > 0) return;
    b.dead = true; this.w.remove(b.col);
    this.explode(b.x, b.y + 0.6, b.z, 4.6, 85, owner);
    for (let i = 0; i < 3; i++) this.addFire(b.x + this.rng.range(-1.6, 1.6), b.z + this.rng.range(-1.6, 1.6), 1.3, 7, owner);
  }

  // ---- Damage --------------------------------------------------------------
  hurtRaider(q: Raider, dmg: number, by: number, how: string, dot = false) {
    if (q.dead || q.gone || dmg <= 0) return;
    if (q.isPlayer) {
      if (this.time < q.guard) return;
      dmg *= this.E.hurt; if (!dot) dmg = Math.min(dmg, this.E.cap);
    }
    const src = this.ent(by);
    if (src?.kind === 'raider') { if (q.isPlayer) dmg *= 0.85; src.dmgDone += dmg; }
    if (q.downed) { q.bleed -= dmg * (q.isPlayer && this.o.ease ? 0.12 : 0.35); q.lastHurt = this.time; if (q.bleed <= 0) this.killRaider(q, by, how); return; }
    let d = dmg;
    if (q.shield > 0 && how !== 'fire') { const a = Math.min(q.shield, d * 0.85); q.shield -= a; d -= a; if (q.shield <= 0) this.ev('shieldbreak', q.x, q.y + 1, q.z, { id: q.id }); }
    // nobody goes from half healthy to the floor in one moment
    if (q.isPlayer && this.o.ease && d >= q.hp && q.hp > 22 && this.time > q.luckT) { d = q.hp - 8; q.luckT = this.time + 40; q.guard = this.time + 1; }
    q.hp -= d; q.lastHurt = this.time; if (by) q.lastHurtBy = by;
    if (!dot) { if (q.act && q.act.kind !== 'reload' && q.act.kind !== 'use') { q.act = null; this.ev('cancel', q.x, q.y, q.z, { id: q.id }); } q.focus *= 0.5; this.ev('hurt', q.x, q.y + 1.2, q.z, { id: q.id, dmg, by, how, from: src ? yawOf(src.x - q.x, src.z - q.z) : null }); }
    if (src) this.brains.get(q.id)?.hurt(this, src, dmg);
    if (q.hp <= 0) {
      q.hp = 0;
      const mercy = q.isPlayer || this.brains.get(q.id)!.canBeDowned(this);
      if (mercy) {
        q.downed = true; q.bleed = q.isPlayer ? 22 : 14; if (q.isPlayer && q.ups > 0) q.guard = this.time + 1.5; q.act = null; q.latched = null; q.burnT = 0; q.openBox = null;
        this.ev('down', q.x, q.y, q.z, { id: q.id, by });
        this.speak(q, 'boden', true);
      } else this.killRaider(q, by, how);
    }
  }
  killRaider(q: Raider, by: number, how: string) {
    if (q.dead) return;
    q.dead = true; q.downed = false; q.lastHurt = this.time; q.latched = null;
    const src = this.ent(by);
    this.ev('death', q.x, q.y, q.z, { id: q.id, by, how });
    if (src?.kind === 'raider') {
      src.kills.raider = (src.kills.raider ?? 0) + 1;
      const b = this.brains.get(q.id);
      if (b && !b.wasHostileTo(src.id)) src.murders++;
    }
    for (const b of this.brains.values()) b.sawDeath(this, q, src);
    if (q.isPlayer) { this.finish('dead', src ? (src.kind === 'machine' ? '@' + src.type : src.name) : how === 'fire' ? '@fire' : '', ''); return; }
    const k = q.kit, it: Stack[] = [...items(k.bag), ...items(k.pocket)];
    for (const x of [k.weapons[0], k.weapons[1], k.shield, k.pack]) if (x) it.unshift(x);
    this.boxes.push({ id: this.boxId++, x: q.x, y: q.y, z: q.z, rot: q.yaw, type: 'rucksack', tier: 2, items: it.slice(0, 18), shown: 0, opened: false, t: 0, owner: q.name });
  }
  explode(x: number, y: number, z: number, r: number, dmg: number, owner: number, emp = false) {
    this.ev(emp ? 'emp' : 'boom', x, y, z, { r });
    this.noise(x, z, emp ? 30 : 65, 'boom', owner);
    for (const q of [...this.raiders]) {
      if (q.dead || q.gone) continue;
      const d = Math.hypot(q.x - x, q.y + 0.8 - y, q.z - z);
      if (d > r) continue;
      const cover = this.w.ray(x, y + 0.3, z, q.x, q.y + q.height * 0.7, q.z, SHOT).t < 0.98 ? 0.25 : 1;
      const f = smooth(r, r * 0.25, d) * cover;
      if (emp) { q.shield = Math.max(0, q.shield - 60 * f); q.slowT = Math.max(q.slowT, 1.5 * f); if (f > 0.1) this.hurtRaider(q, 3, owner, 'emp'); }
      else { this.hurtRaider(q, dmg * f, owner, 'boom'); const l = Math.max(0.3, Math.hypot(q.x - x, q.z - z)); q.vx += ((q.x - x) / l) * 9 * f; q.vz += ((q.z - z) / l) * 9 * f; }
    }
    for (const m of [...this.machines]) {
      if (m.dead) continue;
      if (emp) { if (Math.hypot(m.x - x, m.z - z) < r + m.def.r && m.type !== 'ober') { m.stun = m.type === 'steiger' ? 3.5 : 6; m.open = Math.max(m.open, m.type === 'walze' ? 6 : 0); this.ev('stun', m.x, m.y + 1, m.z, { id: m.id }); hurtMachine(this, m, m.parts[0], 12, 99, owner); } continue; }
      let bestP = null as Machine['parts'][0] | null, bd = r;
      for (const p of m.parts) {
        if (p.broken || (p.d.open && m.open <= 0)) continue;
        const d = Math.max(0, Math.hypot(p.x - x, p.y - y, p.z - z) - p.d.r);
        if (d < r && p.d.hp) hurtMachine(this, m, p, dmg * 0.7 * smooth(r, r * 0.2, d), 6, owner);
        if (d < bd) { bd = d; bestP = p; }
      }
      if (bestP && !bestP.d.hp && !m.dead) hurtMachine(this, m, bestP, dmg * 1.3 * smooth(r, r * 0.2, bd), 6, owner);
    }
    if (!emp) for (const b of this.barrels) if (!b.dead && Math.hypot(b.x - x, b.z - z) < r) this.hurtBarrel(b, dmg, owner);
  }
  addFire(x: number, z: number, r: number, t: number, owner: number) {
    if (this.w.waterDepth(x, z) > 0.1) return;
    for (const f of this.fires) if (Math.hypot(f.x - x, f.z - z) < 0.8) { f.t = Math.max(f.t, t); f.r = Math.max(f.r, r); return; }
    if (this.fires.length < 40) this.fires.push({ x, y: this.w.h(x, z), z, r, t, owner });
  }

  // ---- Throwables ----------------------------------------------------------
  private throwIt(q: Raider, a: { id: string; x: number; z: number }) {
    if (!take(q.kit.bag, a.id, 1) && !take(q.kit.pocket, a.id, 1)) return;
    q.throwCd = 0.7; q.act = null;
    const dx = a.x - q.x, dz = a.z - q.z, d = clamp(Math.hypot(dx, dz), 0.8, 17), l = Math.hypot(dx, dz) || 1;
    q.yaw = yawOf(dx, dz);
    const T = a.id === 'mine' ? 0.25 : 0.45 + d * 0.035, y0 = q.y + 1.5, gy = this.w.h(q.x + (dx / l) * d, q.z + (dz / l) * d) + 0.1;
    this.grenades.push({ id: a.id, x: q.x, y: y0, z: q.z, vx: ((dx / l) * (a.id === 'mine' ? 0.9 : d)) / T, vy: (gy - y0 + 0.5 * 18 * T * T) / T, vz: ((dz / l) * (a.id === 'mine' ? 0.9 : d)) / T, t: 0, owner: q.id, n: 0, rest: false, dead: false });
    this.ev('throw', q.x, q.y + 1.4, q.z, { id: q.id });
  }
  private stepGrenades(dt: number) {
    for (const g of this.grenades) {
      g.t += dt;
      if (!g.rest) {
        g.vy -= 18 * dt;
        const h = this.w.ray(g.x, g.y, g.z, g.x + g.vx * dt, g.y + g.vy * dt, g.z + g.vz * dt, SHOT, false);
        if (h.t < 1) {
          if (h.nx || h.nz) { const d = g.vx * h.nx + g.vz * h.nz; g.vx = (g.vx - 2 * d * h.nx) * 0.4; g.vz = (g.vz - 2 * d * h.nz) * 0.4; } else { g.vy = Math.abs(g.vy) * 0.3; g.vx *= 0.5; g.vz *= 0.5; }
          this.ev('clink', g.x, g.y, g.z);
        } else { g.x = h.x; g.y = h.y; g.z = h.z; }
        const gy = this.w.h(g.x, g.z) + 0.08;
        if (g.y <= gy) { g.y = gy; if (Math.abs(g.vy) > 2.5) this.ev('clink', g.x, g.y, g.z); g.vy = Math.abs(g.vy) * 0.25; g.vx *= 0.35; g.vz *= 0.35; if (Math.hypot(g.vx, g.vz) < 0.4 && g.vy < 1) { g.rest = true; g.n = 0; } }
      }
      if (g.id === 'splitter' && g.t > 1.9) { g.dead = true; this.explode(g.x, g.y + 0.2, g.z, 5, 95, g.owner); }
      else if (g.id === 'blitz' && g.t > 1.5) { g.dead = true; this.explode(g.x, g.y + 0.2, g.z, 6, 0, g.owner, true); }
      else if (g.id === 'rauch' && g.t > 1.2) { g.dead = true; this.smokes.push({ x: g.x, y: g.y, z: g.z, r: 0.6, t: 14 }); this.ev('smoke', g.x, g.y, g.z); }
      else if (g.id === 'koeder' && g.t > 1) { if (g.t > 1 + g.n * 0.7) { g.n++; this.ev('ring', g.x, g.y, g.z); this.noise(g.x, g.z, 34, 'lure', g.owner); } if (g.t > 7) g.dead = true; }
      else if (g.id === 'mine' && g.t > 1.2) {
        const near = this.machines.some((m) => !m.dead && !m.def.fly && Math.hypot(m.x - g.x, m.z - g.z) < 0.9 + m.def.r) || this.raiders.some((q) => !q.dead && !q.gone && q.id !== g.owner && !this.brains.get(q.id)?.isFriend(g.owner) && Math.hypot(q.x - g.x, q.z - g.z) < 1);
        if (near) { g.dead = true; this.explode(g.x, g.y + 0.3, g.z, 4.4, 150, g.owner); } else if (g.t > 240) g.dead = true;
      }
    }
    if (this.grenades.some((g) => g.dead)) this.grenades = this.grenades.filter((g) => !g.dead);
  }
  private stepShells(dt: number) {
    for (const s of this.shells) { s.t += dt; if (s.t >= s.dur) this.explode(s.x, s.y + 0.3, s.z, s.r, s.dmg, s.owner); }
    if (this.shells.some((s) => s.t >= s.dur)) this.shells = this.shells.filter((s) => s.t < s.dur);
  }
  private stepFields(dt: number) {
    for (const s of this.smokes) { s.t -= dt; s.r = damp(s.r, s.t < 2 ? 1.5 : 4.6, 1.6, dt); }
    this.smokes = this.smokes.filter((s) => s.t > 0);
    for (const f of this.fires) {
      f.t -= dt;
      for (const q of this.raiders) if (!q.dead && !q.gone && Math.hypot(q.x - f.x, q.z - f.z) < f.r + 0.2) { q.burnT = Math.max(q.burnT, 1.2); this.hurtRaider(q, 9 * dt, f.owner, 'fire', true); }
      for (const b of this.map.bushes) if (!b.burnt && Math.hypot(b.x - f.x, b.z - f.z) < b.r + f.r * 0.6) { b.burnt = true; this.ev('ignite', b.x, b.y, b.z, { bush: this.map.bushes.indexOf(b) }); this.addFire(b.x, b.z, b.r, 8, f.owner); break; }
    }
    if (this.fires.some((f) => f.t <= 0)) this.fires = this.fires.filter((f) => f.t > 0);
  }

  // ---- Extraction ----------------------------------------------------------
  static OPEN = 26; static GO = 3.5;
  private stepExits(dt: number) {
    for (const e of this.exits) {
      const s = e.spot;
      if (this.time > e.closeAt && e.state === 'idle') { e.state = 'closed'; this.ev('closed', s.x, s.y, s.z, { name: s.name, hatch: s.hatch }); }
      if (e.state === 'idle' || e.state === 'closed') continue;
      const t0 = e.t;
      e.t += dt;
      if (e.state === 'called') {
        if (Math.floor(t0 / 2.5) !== Math.floor(e.t / 2.5)) { this.ev('bell', s.x, s.y + 3, s.z); this.noise(s.x, s.z, 40, 'bell', 0); }
        if (e.t >= this.E.call) { e.state = 'open'; e.t = 0; this.ev('doors', s.x, s.y, s.z, { open: true }); this.noise(s.x, s.z, 28, 'bell', 0); }
      } else if (e.state === 'open') {
        if (e.t >= Raid.OPEN) { e.state = 'leaving'; e.t = 0; this.ev('doors', s.x, s.y, s.z, { open: false }); }
      } else if (e.state === 'leaving' && e.t >= Raid.GO) {
        for (const q of [...this.raiders]) if (!q.dead && !q.gone && this.inCage(e, q)) this.leave(q, 'lift', s.name);
        e.state = 'idle'; e.t = 0; this.ev('left', s.x, s.y, s.z);
      }
    }
  }
  inCage(e: Exit, q: { x: number; z: number }) { const l = toLocal(e.spot, q.x, q.z); return Math.abs(l.x) < 2.15 && Math.abs(l.z) < 2.2; }
  private leave(q: Raider, how: 'lift' | 'hatch', where: string) {
    q.gone = true; q.downed = false;
    this.ev('gone', q.x, q.y, q.z, { id: q.id });
    if (q.isPlayer) this.finish(how, '', where);
  }
  private finish(how: 'lift' | 'hatch' | 'dead' | 'late', by: string, where: string) { this.end = { how, by, where }; this.ev('end', this.player.x, this.player.y, this.player.z, { how }); }

  // ---- Player inventory during a raid --------------------------------------
  /** Moves an item from the open box into the kit. Weapons and gear go into free slots first. */
  grab(q: Raider, b: LootBox, i: number): 'ok' | 'full' | 'none' {
    const s = b.items[i];
    if (!s || i >= b.shown) return 'none';
    const d = item(s.id), k = q.kit;
    if (d.w) { for (const j of [0, 1] as const) if (!k.weapons[j]) { k.weapons[j] = s; b.items[i] = null; if (!q.weapon) q.cur = j; return 'ok'; } }
    if (d.shield && !k.shield) { k.shield = s; q.shieldMax = d.shield; q.shield = Math.min(q.shield, q.shieldMax); b.items[i] = null; return 'ok'; }
    if (d.slots && (!k.pack || item(k.pack.id).slots! < d.slots)) { const old = k.pack; k.pack = s; fitBag(k); b.items[i] = old; return 'ok'; }
    const left = put(k.bag, s);
    if (left === s.n) return 'full';
    if (left) { s.n = left; return 'full'; }
    b.items[i] = null;
    return 'ok';
  }
}

import { machineLoot } from '../data/loot';
const machineDrop = (m: Machine, rng: Rng) => machineLoot(m.type, rng);

/** Segment against sphere, returns t of entry or -1. */
export function segSphere(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, cx: number, cy: number, cz: number, r: number) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, fx = x0 - cx, fy = y0 - cy, fz = z0 - cz;
  const a = dx * dx + dy * dy + dz * dz, b = fx * dx + fy * dy + fz * dz, c = fx * fx + fy * fy + fz * fz - r * r;
  if (c <= 0) return 0;
  const D = b * b - a * c;
  if (D < 0 || a < 1e-12) return -1;
  const t = (-b - Math.sqrt(D)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}
function segCyl(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, cx: number, cz: number, r: number, ya: number, yb: number) {
  const dx = x1 - x0, dz = z1 - z0, fx = x0 - cx, fz = z0 - cz;
  const a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - r * r;
  let t = 0;
  if (c > 0) { const D = b * b - a * c; if (D < 0 || a < 1e-12) return -1; t = (-b - Math.sqrt(D)) / a; if (t < 0 || t > 1) return -1; }
  const y = y0 + (y1 - y0) * t;
  return y >= ya && y <= yb ? t : -1;
}
export { mk };
