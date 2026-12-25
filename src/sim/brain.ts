import { Rng, clamp, damp, wrapA, yawOf } from '../core/math';
import { item, stackValue } from '../data/items';
import type { LineKey } from '../data/lines';
import { count, items } from './inv';
import { toLocal, toWorld } from './mapgen';
import type { Raid } from './raid';
import { IDLE, type Cmd, type Raider } from './raider';
import type { Entity, Exit, LootBox, Machine } from './types';

export type Temper = 'jaeger' | 'opportunist' | 'camper' | 'profi' | 'scheu' | 'freund';
type Rel = 'neutral' | 'hostile' | 'friend';
interface Mem { aw: number; seen: boolean; x: number; z: number; t: number; rel: Rel; met: boolean; aimedAt: number; since: number }
type Mode = 'loot' | 'fight' | 'flee' | 'heal' | 'extract' | 'follow' | 'look' | 'hide' | 'ambush';

const TRAIT: Record<Temper, { brave: number; aim: number; react: number; greed: number }> = {
  jaeger: { brave: 0.9, aim: 0.85, react: 0.35, greed: 1700 }, opportunist: { brave: 0.6, aim: 0.65, react: 0.45, greed: 1400 }, camper: { brave: 0.7, aim: 0.8, react: 0.4, greed: 9999 },
  profi: { brave: 0.65, aim: 0.8, react: 0.4, greed: 1600 }, scheu: { brave: 0.12, aim: 0.45, react: 0.6, greed: 900 }, freund: { brave: 0.5, aim: 0.6, react: 0.5, greed: 1400 },
};

/** Decision making of a computer raider. It only knows what it has seen or heard. */
export class Brain {
  mem = new Map<number, Mem>();
  mode: Mode = 'loot';
  leader = 0; mates = new Set<number>();
  tr = { brave: 0.5, aim: 0.6, react: 0.5, greed: 700 };
  private thinkT = 0; private senseT = 0; private modeT = 0;
  private path: { x: number; z: number }[] | null = null; private pathT = 0; private dest: { x: number; z: number } | null = null; private stuck = 0; private lx = 0; private lz = 0;
  private box: LootBox | null = null; private visited = new Set<number>(); private lootT = 0;
  private foe = 0; private err = 0.3; private onT = 0; private strafe = 1; private strafeT = 0; private burst = 0; private cover: { x: number; z: number } | null = null; private coverT = 0; private nadeT = 6;
  private exit: Exit | null = null; private noiseAt: { x: number; z: number; t: number } | null = null; private peace = 0; private rollCd = 0; private followOf = 0; private betray: number;
  private leaveAt: number; private hideAt: { x: number; z: number } | null = null; private wander: { x: number; z: number } | null = null; private lineT = 0; private wary = 0; private ex = { x: 0, z: 0 };

  constructor(public r: Raider, public temper: Temper, private rng: Rng, private born = 0) {
    const b = TRAIT[temper], v = (x: number) => clamp(x * rng.range(0.8, 1.2), 0.05, 1);
    this.tr = { brave: v(b.brave), aim: v(b.aim), react: b.react * rng.range(0.8, 1.3), greed: b.greed * rng.range(0.6, 1.4) };
    this.senseT = rng.next() * 0.15; this.thinkT = rng.next() * 0.3;
    this.leaveAt = Math.min(0.88, this.born / 720 + rng.range(0.32, 0.72)); this.betray = rng.range(9, 26);
  }
  m(id: number): Mem { let q = this.mem.get(id); if (!q) { q = { aw: 0, seen: false, x: 0, z: 0, t: -99, rel: this.mates.has(id) ? 'friend' : 'neutral', met: false, aimedAt: 0, since: 0 }; this.mem.set(id, q); } return q; }
  isFriend(id: number) { return this.mem.get(id)?.rel === 'friend' || this.mates.has(id); }
  wasHostileTo(id: number) { return this.mem.get(id)?.rel === 'hostile'; }
  following(id: number) { return this.followOf === id; }

  // ---- Reactions -----------------------------------------------------------
  hear(R: Raid, x: number, z: number, f: number, kind: string, src: number) {
    if (this.mates.has(src) || this.followOf === src) return;
    const m = this.mem.get(src);
    if (m && m.rel === 'hostile') { if (!m.seen) { const e = 5 * f; m.x = x + this.rng.range(-e, e); m.z = z + this.rng.range(-e, e); m.t = Math.max(m.t, R.time - 1); } }
    if (kind === 'step' && f > 0.75) return;
    if (kind === 'machine' || kind === 'hit' || kind === 'voice') return;
    if (!this.noiseAt || R.time - this.noiseAt.t > 1.5 || kind !== 'step') this.noiseAt = { x, z, t: R.time };
  }
  hurt(R: Raid, by: Entity, dmg: number) {
    const m = this.m(by.id);
    m.x = by.x; m.z = by.z; m.t = R.time; m.aw = 1;
    if (by.kind === 'machine') { this.thinkT = Math.min(this.thinkT, 0.1); return; }
    if (m.rel === 'friend' && dmg < 12) return;
    if (m.rel !== 'hostile') { R.speak(this.r, 'getroffen'); this.turn(R, by.id); if (by.kind === 'raider' && by.isPlayer && this.followOf === by.id) this.followOf = 0; }
    this.thinkT = Math.min(this.thinkT, 0.08);
  }
  private turn(R: Raid, id: number) {
    const m = this.m(id);
    this.mates.delete(id); if (this.followOf === id) this.followOf = 0;
    m.rel = 'hostile'; m.since = R.time;
    for (const k of this.mates) { const b = R.brains.get(k); if (b && b.m(id).rel !== 'hostile') { const q = b.m(id); q.rel = 'hostile'; q.x = m.x; q.z = m.z; q.t = m.t; b.mates.delete(id); } }
  }
  sawDeath(R: Raid, q: Raider, by?: Entity) {
    if (q === this.r || this.r.dead) return;
    this.mates.delete(q.id);
    const near = Math.hypot(q.x - this.r.x, q.z - this.r.z) < 22;
    if (!by || by.kind !== 'raider' || by === this.r || !near || !R.seesRaider(this.r.x, this.r.eye, this.r.z, by)) return;
    if (this.m(by.id).rel === 'hostile' || this.isFriend(by.id)) return;
    if (!R.brains.get(q.id)?.wasHostileTo(by.id) && this.temper !== 'scheu') { const k = this.m(by.id); k.x = by.x; k.z = by.z; k.t = R.time; this.turn(R, by.id); }
  }
  thank(R: Raid, by: Raider) { const m = this.m(by.id); m.rel = 'friend'; m.met = true; this.foe = 0; R.speak(this.r, 'danke', true); if (this.temper !== 'scheu') { this.followOf = by.id; } this.temper = this.temper === 'jaeger' ? 'freund' : this.temper; this.betray = 1e9; }
  canBeDowned(R: Raid) { return R.raiders.some((q) => q !== this.r && !q.dead && !q.gone && Math.hypot(q.x - this.r.x, q.z - this.r.z) < 22 && (q.isPlayer || this.isFriend(q.id))); }
  hearEmote(R: Raid, q: Raider, e: string) {
    const m = this.m(q.id);
    m.met = true; m.x = q.x; m.z = q.z; m.t = R.time;
    if (this.mates.has(q.id)) return;
    if (m.rel === 'hostile') {
      // sometimes a fight can be talked down
      if (e === 'frieden' && !q.aiming && this.temper !== 'jaeger' && this.temper !== 'camper' && this.rng.chance(this.temper === 'freund' ? 0.7 : 0.3) && R.time - m.since > 1) { m.rel = 'neutral'; m.aimedAt = 0; this.foe = 0; this.peace = R.time + 20; R.speak(this.r, 'frieden'); }
      return;
    }
    if (e === 'frieden') { this.peace = R.time + 25; if (this.temper === 'jaeger' && this.rng.chance(0.25)) { this.temper = 'opportunist'; } if (this.temper !== 'jaeger') setTimeoutSim(this, R, this.temper === 'freund' ? 'gruss' : 'frieden'); }
    else if (e === 'komm') {
      const p = { freund: 0.95, opportunist: 0.85, profi: 0.3, scheu: 0.3, jaeger: 0, camper: 0 }[this.temper] + R.rep / 400;
      if (this.rng.chance(p)) { m.rel = 'friend'; this.followOf = q.id; this.mode = 'follow'; setTimeoutSim(this, R, 'dabei'); if (this.temper === 'opportunist') this.betray = R.time + this.rng.range(35, 110); } else setTimeoutSim(this, R, 'nein');
    } else if (e === 'weg') { if (this.followOf === q.id) { this.followOf = 0; m.rel = 'neutral'; } this.hideAt = null; this.mode = this.temper === 'jaeger' ? this.mode : 'flee'; this.modeT = R.time + 4; this.foe = q.id; }
  }
  pend: { key: LineKey; t: number } | null = null;

  // ---- Senses --------------------------------------------------------------
  private sense(R: Raid) {
    const r = this.r, st = 0.15;
    for (const q of R.raiders) {
      if (q === r) continue;
      if (q.dead || q.gone) { this.mem.delete(q.id); continue; }
      const dx = q.x - r.x, dz = q.z - r.z, d = Math.hypot(dx, dz), m = this.m(q.id);
      const S = 24 * R.cond.sight;
      let v = 0;
      if (d < S) {
        const off = Math.abs(wrapA(yawOf(dx, dz) - r.yaw)), fov = m.rel === 'hostile' && R.time - m.t < 4 ? 1.7 : 1.15;
        if ((off < fov || d < 2) && R.seesRaider(r.x, r.eye, r.z, q)) v = q.expo * (1.35 - d / S) + (d < 2 ? 1 : 0);
      }
      m.seen = v > 0.06 && m.aw > 0.5;
      m.aw = clamp(m.aw + (v > 0.06 ? v * st * (m.rel === 'hostile' ? 6 : 3) : -st * 0.15), 0, 1);
      if (m.seen) {
        m.x = q.x; m.z = q.z; m.t = R.time;
        // someone points a gun at me
        const aims = q.aiming && Math.abs(wrapA(yawOf(-dx, -dz) - q.yaw)) < 0.16 && d < 18;
        m.aimedAt = aims && m.rel === 'neutral' ? m.aimedAt + st : Math.max(0, m.aimedAt - st * 0.5);
        this.social(R, q, m, d);
      }
    }
  }
  private social(R: Raid, q: Raider, m: Mem, d: number) {
    const r = this.r;
    if (m.rel === 'friend' || m.rel === 'hostile') return;
    const calm = this.peace > R.time;
    const grace = q.isPlayer && R.time < R.E.grace; // nobody picks a fight with the player at the start
    if (!m.met && d < 17 && !grace) {
      m.met = true; m.since = R.time;
      const hostile = this.temper === 'jaeger' ? 0.95 : this.temper === 'camper' ? 1 : this.temper === 'profi' ? 0.3 : 0;
      if (this.rng.chance(calm ? hostile * 0.5 : hostile)) { R.speak(r, 'feind'); this.turn(R, q.id); return; }
      if (this.temper === 'freund' || this.temper === 'opportunist') R.speak(r, 'frieden');
      else if (this.temper === 'scheu') { R.speak(r, 'flucht'); this.mode = 'flee'; this.modeT = R.time + 5; this.foe = q.id; }
    }
    if (m.aimedAt > 0.9 && m.aimedAt < 1.1) { if (R.time - this.lineT > 9) { R.speak(r, 'warnung'); this.lineT = R.time; } m.aimedAt = 1.12; }
    if (m.aimedAt > 2.6) { if (this.temper === 'scheu') { this.mode = 'flee'; this.modeT = R.time + 5; this.foe = q.id; } else { R.speak(r, 'feind'); this.turn(R, q.id); } return; }
    if (this.temper === 'profi' && d < 4.5 && !calm && R.time - m.since > 2.5) { if (R.time - this.lineT > 9) { R.speak(r, 'abstand'); this.lineT = R.time; m.aimedAt += 0.9; } }
    if (this.temper === 'opportunist' && R.time - m.since > 5) this.tempt(R, q, d);
  }
  /** Opportunists wait for a good moment. */
  private tempt(R: Raid, q: Raider, d: number) {
    if (d > 14 || this.rng.chance(0.6)) return;
    const back = Math.abs(wrapA(yawOf(this.r.x - q.x, this.r.z - q.z) - q.yaw)) > 2;
    const weak = q.hp < 45 || q.downed;
    if (this.r.hp > 60 && ((weak && this.rng.chance(0.25)) || (back && R.time - this.m(q.id).since > this.betray && this.rng.chance(0.12)))) { R.speak(this.r, 'verrat', true); this.turn(R, q.id); }
  }

  // ---- Thinking ------------------------------------------------------------
  think(R: Raid, dt: number): Cmd {
    const r = this.r, c: Cmd = { ...IDLE };
    if (this.pend && R.time > this.pend.t) { R.speak(r, this.pend.key, true); this.pend = null; }
    if (r.downed) { const f = R.raiders.find((q) => this.isFriend(q.id) && !q.dead && !q.gone); if (f && Math.hypot(f.x - r.x, f.z - r.z) > 1.5) this.toward(c, f.x, f.z, 0.8); if (count(r.kit.bag, 'spritze')) c.use = 'spritze'; return c; }
    this.senseT -= dt; if (this.senseT <= 0) { this.senseT = 0.15; this.sense(R); }
    this.thinkT -= dt; if (this.thinkT <= 0) { this.thinkT = 0.28; this.decide(R); }
    this.rollCd -= dt; this.nadeT -= dt; this.strafeT -= dt;
    c.light = R.cond.dark > 0.6 && this.mode !== 'ambush' && this.mode !== 'fight' && r.voice > 0.5;
    if (r.latched || (r.burnT > 1 && this.rollCd <= 0)) { c.roll = true; this.rollCd = 1.2; c.mx = Math.sin(r.yaw + 1.6); c.mz = Math.cos(r.yaw + 1.6); return c; }
    // the ground under a shell or a fire is a bad place
    for (const s of R.shells) if (Math.hypot(s.x - r.x, s.z - r.z) < s.r + 0.8) { this.away(c, s.x, s.z); c.sprint = true; if (s.dur - s.t < 0.5 && this.rollCd <= 0) { c.roll = true; this.rollCd = 2; } return c; }
    for (const g of R.grenades) if ((g.id === 'splitter') && Math.hypot(g.x - r.x, g.z - r.z) < 5) { this.away(c, g.x, g.z); c.sprint = true; return c; }
    for (const f of R.fires) if (Math.hypot(f.x - r.x, f.z - r.z) < f.r + 0.5) { this.away(c, f.x, f.z); return c; }
    for (const m of R.machines) {
      if (m.dead) continue;
      if (m.mode === 'charge' && Math.hypot(m.x - r.x, m.z - r.z) < 6) { const s = Math.sign(m.dir.x * (r.z - m.z) - m.dir.z * (r.x - m.x)) || 1; c.mx = -m.dir.z * s; c.mz = m.dir.x * s; if (Math.hypot(m.x - r.x, m.z - r.z) < 4 && this.rollCd <= 0) { c.roll = true; this.rollCd = 1.4; } c.sprint = true; return c; }
      if (m.mode === 'stomp' && Math.hypot(m.x - r.x, m.z - r.z) < 5.4) { this.away(c, m.x, m.z); c.roll = this.rollCd <= 0; if (c.roll) this.rollCd = 1.5; c.sprint = true; return c; }
      if (m.type === 'ober' && m.mode === 'beam' && m.target === r.id) { this.away(c, m.dir.x, m.dir.z); c.sprint = true; return c; }
      if (m.type === 'brenner' && m.mode === 'flame' && Math.hypot(m.x - r.x, m.z - r.z) < 8) { this.away(c, m.x, m.z); c.sprint = true; return c; }
    }
    switch (this.mode) {
      case 'fight': this.doFight(R, c, dt); break;
      case 'flee': this.doFlee(R, c, dt); break;
      case 'heal': this.doHeal(R, c); break;
      case 'follow': this.doFollow(R, c, dt); break;
      case 'extract': this.doExtract(R, c, dt); break;
      case 'ambush': case 'hide': this.doHide(R, c, dt); break;
      case 'look': if (!this.dest || this.go(R, c, this.dest.x, this.dest.z, dt, false)) { this.mode = 'loot'; this.noiseAt = null; } break;
      default: this.doLoot(R, c, dt);
    }
    const w = r.weapon, s = r.stats;
    if (w && s && !r.act && w.mag! < s.mag * (this.mode === 'fight' ? 0.01 : 0.6)) { c.reload = true; if (this.mode === 'fight' && this.rng.chance(0.1)) R.speak(r, 'nachladen'); }
    return c;
  }
  private worth() { const k = this.r.kit; return items(k.bag).reduce((a, s) => a + (item(s.id).cat === 'munition' ? 0 : stackValue(s)), 0); }
  private danger(R: Raid): { e: Entity; d: number; s: number } | null {
    const r = this.r;
    let best: { e: Entity; d: number; s: number } | null = null;
    for (const [id, m] of this.mem) {
      if (m.rel !== 'hostile' || R.time - m.t > 7) continue;
      const q = R.raider(id);
      if (!q || q.dead || q.gone || (q.downed && this.temper !== 'jaeger')) continue;
      const d = Math.hypot(m.x - r.x, m.z - r.z), s = 1.4 - d / 40 + (m.seen ? 0.6 : 0) + (id === this.foe ? 0.2 : 0);
      if (!best || s > best.s) best = { e: q, d, s };
    }
    for (const m of R.machines) {
      if (m.dead || m.off || m.state === 'dormant') continue;
      const d = Math.hypot(m.x - r.x, m.z - r.z);
      const on = m.alert === 2 && (m.target === r.id || this.isFriend(m.target));
      if (d > 26 || (!on && d > (m.type === 'ober' ? 20 : 11))) continue;
      if (!on && !(d < 11 && R.sees(r.x, r.eye, r.z, m.x, m.y + 1, m.z))) continue;
      const s = (on ? 1.2 : 0.35) + m.def.value * 0.02 - d / 40;
      if (!best || s > best.s) best = { e: m, d, s };
    }
    return best;
  }
  private decide(R: Raid) {
    const r = this.r, t = R.time, D = R.duration;
    if (t < this.modeT && this.mode === 'flee') return;
    const dg = this.danger(R), hp = (r.hp + r.shield) / (r.maxHp + r.shieldMax);
    const ammo = r.stats ? (r.weapon!.mag ?? 0) + count(r.kit.bag, r.stats.ammo) : 0;
    const med = count(r.kit.bag, 'verband') + count(r.kit.bag, 'kasten') > 0;
    if (dg) {
      const mach = dg.e.kind === 'machine' ? (dg.e as Machine) : null;
      const on = !mach || (mach.alert === 2 && (mach.target === r.id || this.isFriend(mach.target)));
      if (mach && !on) { // unseen machine nearby: keep away, or quietly wait
        if (mach.type === 'ober' || mach.type === 'steiger') { if (this.mode !== 'hide') { if (mach.type === 'ober' && this.rng.chance(0.4)) R.speak(r, 'gross'); this.setHide(R, 'hide'); } this.modeT = t + 3; return; }
        this.wary = t + 2.5;
      } else {
        let nerve = this.tr.brave + (hp - 0.5) * 0.8 + (this.mates.size || this.followOf ? 0.25 : 0);
        if (mach) nerve -= 0.22 + (mach.type === 'ober' ? 9 : mach.type === 'steiger' ? 0.75 : mach.type === 'brenner' ? 0.45 : mach.type === 'posten' ? 0.5 : mach.type === 'walze' ? 0.2 : 0);
        else if ((dg.e as Raider).downed) nerve += 0.5;
        if (ammo < 3) nerve = -1;
        if (mach && this.foe !== mach.id && this.rng.chance(0.35)) R.speak(r, 'maschine');
        const run = nerve < (this.mode === 'flee' ? 0.45 : 0.28);
        if (run) { if (this.mode !== 'flee' && !mach) R.speak(r, 'flucht'); this.mode = 'flee'; this.modeT = t + 2.5; this.foe = dg.e.id; this.hideAt = null; return; }
        if (this.foe !== dg.e.id) { this.foe = dg.e.id; this.err = 0.34; this.onT = 0; this.cover = null; }
        this.mode = 'fight'; return;
      }
    }
    if ((this.mode === 'hide' || this.mode === 'flee') && t < this.modeT) return;
    if (r.hp < 65 && med || (r.shieldMax && r.shield < r.shieldMax * 0.4 && count(r.kit.bag, 'zellpack'))) { this.mode = 'heal'; return; }
    if (this.followOf) {
      const f = R.raider(this.followOf);
      if (!f || f.dead || f.gone) this.followOf = 0;
      else {
        if (this.temper === 'opportunist') { const q = this.m(f.id), d = Math.hypot(f.x - r.x, f.z - r.z); if (t > this.betray && d < 9 && (f.hp < 60 || R.exits.some((e) => e.state === 'open' && R.inCage(e, f)) || this.rng.chance(0.02))) { R.speak(r, 'verrat', true); q.x = f.x; q.z = f.z; q.t = t; q.rel = 'neutral'; this.turn(R, f.id); this.foe = f.id; this.mode = 'fight'; return; } }
        this.mode = 'follow'; return;
      }
    }
    if (this.leader) { const l = R.raider(this.leader); if (!l || l.dead || l.gone) this.leader = 0; else { this.mode = 'follow'; return; } }
    if (this.exit && this.mode === 'extract' && this.exit.state !== 'closed') return;
    if (t > D * this.leaveAt || this.worth() > this.tr.greed || (r.hp < 40 && !med) || ammo < 4) { this.mode = 'extract'; if (!this.exit || this.exit.state === 'closed') this.exit = null; return; }
    if (this.temper === 'camper' && t > 45) { if (this.mode !== 'ambush') this.setHide(R, 'ambush'); return; }
    if (this.noiseAt && t - this.noiseAt.t < 5 && t - this.noiseAt.t > 0.3 && this.mode !== 'look') {
      const d = Math.hypot(this.noiseAt.x - r.x, this.noiseAt.z - r.z);
      if ((this.temper === 'jaeger' && d < 60) || (this.temper === 'opportunist' && d < 22)) { this.mode = 'look'; this.dest = { ...this.noiseAt }; this.path = null; return; }
      if (this.temper === 'scheu' && d < 24) { this.setHide(R, 'hide'); this.modeT = t + 6; return; }
      this.noiseAt = null;
    }
    if (this.mode !== 'look') this.mode = 'loot';
  }

  // ---- Movement ------------------------------------------------------------
  private toward(c: Cmd, x: number, z: number, k = 1) { const dx = x - this.r.x, dz = z - this.r.z, d = Math.hypot(dx, dz) || 1; c.mx = (dx / d) * k; c.mz = (dz / d) * k; }
  private away(c: Cmd, x: number, z: number) { const dx = this.r.x - x, dz = this.r.z - z, d = Math.hypot(dx, dz) || 1; c.mx = dx / d; c.mz = dz / d; }
  private go(R: Raid, c: Cmd, x: number, z: number, dt: number, sprint: boolean, sneak = false): boolean {
    const r = this.r;
    this.pathT -= dt;
    const last = this.path?.[this.path.length - 1] ?? r;
    if (!this.path || (this.pathT <= 0 && Math.hypot(last.x - x, last.z - z) > 1.6)) {
      if (R.pathBudget <= 0) return false;
      R.pathBudget--; this.pathT = 0.9; this.path = R.w.path(r.x, r.z, x, z, 1) ?? [];
    }
    while (this.path.length && Math.hypot(this.path[0].x - r.x, this.path[0].z - r.z) < 0.55) this.path.shift();
    const n = this.path[0];
    if (!n) return true;
    this.toward(c, n.x, n.z, 1); c.sprint = sprint; c.crouch = sneak;
    this.stuck += dt;
    if (this.stuck > 0.7) { if (Math.hypot(r.x - this.lx, r.z - this.lz) < 0.35) { this.path = null; const a = this.rng.range(0, 6.28); r.vx += Math.sin(a) * 4; r.vz += Math.cos(a) * 4; if (this.rollCd <= 0 && this.rng.chance(0.4)) { c.roll = true; this.rollCd = 2; } } this.stuck = 0; this.lx = r.x; this.lz = r.z; }
    return false;
  }
  private setHide(R: Raid, mode: 'hide' | 'ambush') {
    const r = this.r;
    this.mode = mode; this.hideAt = null; this.path = null;
    let cx = r.x, cz = r.z, max = 22;
    if (mode === 'ambush') { const o = R.exits.filter((e) => !e.spot.hatch && e.state !== 'closed').sort((a, b) => Math.hypot(a.spot.x - r.x, a.spot.z - r.z) - Math.hypot(b.spot.x - r.x, b.spot.z - r.z))[0]; if (o) { cx = o.spot.x; cz = o.spot.z; this.exit = o; max = 16; } }
    let bd = max;
    for (const b of R.map.bushes) if (!b.burnt) { const d = Math.hypot(b.x - cx, b.z - cz); if (d < bd && (mode === 'hide' || d > 4)) { bd = d; this.hideAt = { x: b.x, z: b.z }; } }
    if (!this.hideAt) for (const b of R.map.blds) { const d = Math.hypot(b.x - cx, b.z - cz); if (d < 30) { this.hideAt = { x: b.x, z: b.z }; break; } }
    if (!this.hideAt) this.hideAt = { x: cx + 4, z: cz + 4 };
  }
  private doHide(R: Raid, c: Cmd, dt: number) {
    if (!this.hideAt) { this.mode = 'loot'; return; }
    const there = this.go(R, c, this.hideAt.x, this.hideAt.z, dt, this.mode === 'hide', false);
    if (there) { c.crouch = true; if (this.exit && this.mode === 'ambush') c.aim = yawOf(this.exit.spot.x - this.r.x, this.exit.spot.z - this.r.z) + Math.sin(R.time * 0.5) * 0.5; if (this.mode === 'ambush' && (this.exit!.state === 'closed' || R.time > R.duration * 0.86)) this.mode = 'extract'; if (this.mode === 'hide' && R.time > this.modeT) this.mode = 'loot'; }
  }
  private doHeal(R: Raid, c: Cmd) {
    const r = this.r;
    c.crouch = true;
    if (!r.act) { if (r.hp < 45 && count(r.kit.bag, 'kasten')) c.use = 'kasten'; else if (r.hp < 75 && count(r.kit.bag, 'verband')) c.use = 'verband'; else if (r.shield < r.shieldMax * 0.6 && count(r.kit.bag, 'zellpack')) c.use = 'zellpack'; else this.mode = 'loot'; }
  }
  private doFollow(R: Raid, c: Cmd, dt: number) {
    const l = R.raider(this.followOf || this.leader), r = this.r;
    if (!l) { this.mode = 'loot'; return; }
    const d = Math.hypot(l.x - r.x, l.z - r.z);
    if (l.downed && !r.act) { if (d > 1.2) this.go(R, c, l.x, l.z, dt, true); else c.interact = true; return; }
    if (r.act) return;
    const ex = R.exits.find((e) => (e.state === 'open' || e.state === 'leaving') && R.inCage(e, l));
    if (ex) { const p = toWorld(ex.spot, r.voice * 2 - 1, -0.9); if (Math.hypot(p.x - r.x, p.z - r.z) > 0.5) this.go(R, c, p.x, p.z, dt, true); return; }
    if (d > 4.5) this.go(R, c, l.x, l.z, dt, d > 9, l.crouch && d < 9);
    else { c.crouch = l.crouch; if (l.aiming) c.aim = null; const k = this.nearBox(R, 4); if (k && l.speed < 1) this.lootBox(R, c, k, dt); }
  }
  private nearBox(R: Raid, max: number) {
    const r = this.r;
    let b: LootBox | null = null, bs = max;
    for (const q of R.boxes) {
      if (this.visited.has(q.id) || (q.opened && !q.items.some((s) => s))) continue;
      const d = Math.hypot(q.x - r.x, q.z - r.z) * (q.type === 'rucksack' ? 0.6 : q.opened ? 1.6 : 1) * (0.8 + ((q.id * 7919 + r.id * 31) % 100) / 160);
      if (d < bs) { bs = d; b = q; }
    }
    return b;
  }
  private lootBox(R: Raid, c: Cmd, b: LootBox, dt: number) {
    const r = this.r, d = Math.hypot(b.x - r.x, b.z - r.z);
    if (d > 1.5 && !this.go(R, c, b.x, b.z, dt, d > 25 && this.temper !== 'scheu' && this.wary < R.time - 6, this.wary > R.time)) return;
    if (Math.hypot(b.x - r.x, b.z - r.z) > 2.4) { this.visited.add(b.id); this.box = null; return; }
    c.crouch = true; this.lootT += dt;
    if (!b.opened && this.lootT > 1.3) { b.opened = true; R.ev('open', b.x, b.y, b.z, { id: r.id, type: b.type }); R.noise(b.x, b.z, 7, 'loot', r.id); }
    if (this.lootT > 1.3 + b.items.length * 0.7) {
      b.shown = b.items.length;
      for (let i = 0; i < b.items.length; i++) { const s = b.items[i]; if (s && (item(s.id).value > 7 || item(s.id).cat === 'munition')) R.grab(r, b, i); }
      r.looted++; this.lootT = 0; this.visited.add(b.id); this.box = null;
    }
  }
  private doLoot(R: Raid, c: Cmd, dt: number) {
    const r = this.r;
    if (this.box && this.visited.has(this.box.id)) this.box = null;
    if (!this.box) { this.box = this.nearBox(R, 70); this.lootT = 0; this.path = null; }
    if (this.box) { this.lootBox(R, c, this.box, dt); return; }
    if (!this.wander || this.go(R, c, this.wander.x, this.wander.z, dt, false, this.wary > R.time)) { const p = this.rng.pick(R.map.pois); this.wander = { x: p.x + this.rng.range(-5, 5), z: p.z + this.rng.range(-5, 5) }; this.path = null; }
    void r;
  }
  private doExtract(R: Raid, c: Cmd, dt: number) {
    const r = this.r;
    if (!this.exit || this.exit.state === 'closed') {
      let bd = 1e9; this.exit = null;
      for (const e of R.exits) if (!e.spot.hatch && e.state !== 'closed') { const d = Math.hypot(e.spot.x - r.x, e.spot.z - r.z) - (e.state === 'open' || e.state === 'called' ? 25 : 0); if (d < bd) { bd = d; this.exit = e; } }
      this.path = null;
      if (!this.exit) { this.doLoot(R, c, dt); return; }
    }
    const e = this.exit, l = toLocal(e.spot, r.x, r.z);
    if (r.act) return;
    if (e.state === 'open' || e.state === 'leaving') {
      const p = toWorld(e.spot, r.voice * 2 - 1, -0.6);
      if (Math.abs(l.x) < 1.8 && l.z < 1.2 && l.z > -1.8) { c.crouch = false; c.aim = e.spot.rot + Math.sin(R.time) * 0.5; if (e.state === 'open' && e.t > 7) c.interact = true; return; }
      this.go(R, c, p.x, p.z, dt, true); return;
    }
    const p = toWorld(e.spot, 3.2, 3.6);
    if (e.state === 'idle') { if (Math.hypot(p.x - r.x, p.z - r.z) > 1 && !this.go(R, c, p.x, p.z, dt, Math.hypot(p.x - r.x, p.z - r.z) > 14 && r.stam > 30)) return; if (e.t === 0) c.interact = true; if (R.time - this.lineT > 25) { this.lineT = R.time; R.speak(r, 'lift'); } return; }
    // called: wait somewhere less exposed
    if (this.ex.x !== e.spot.x || (this.hideAt && Math.hypot(this.hideAt.x - e.spot.x, this.hideAt.z - e.spot.z) > 14)) { this.ex = { x: e.spot.x, z: e.spot.z }; let b: { x: number; z: number } | null = null, bd = 11; for (const q of R.map.bushes) { const d = Math.hypot(q.x - e.spot.x, q.z - e.spot.z); if (!q.burnt && d < bd) { bd = d; b = q; } } this.hideAt = b ? { x: b.x, z: b.z } : toWorld(e.spot, -4, 1); }
    if (!this.hideAt || this.go(R, c, this.hideAt.x, this.hideAt.z, dt, false)) { c.crouch = true; c.aim = R.time * 0.6; }
  }
  private doFlee(R: Raid, c: Cmd, dt: number) {
    const r = this.r, m = this.mem.get(this.foe), e = R.ent(this.foe);
    const fx = m && m.t > 0 ? m.x : e?.x ?? r.x + 1, fz = m && m.t > 0 ? m.z : e?.z ?? r.z;
    if (!this.hideAt) {
      let bs = -1e9;
      for (let i = 0; i < 14; i++) {
        const a = this.rng.range(0, 6.28), d = this.rng.range(8, 20), x = r.x + Math.sin(a) * d, z = r.z + Math.cos(a) * d;
        if (!R.w.walkable(x, z, 1)) continue;
        const s = Math.hypot(x - fx, z - fz) - (R.w.los(fx, r.y + 1.5, fz, x, R.w.h(x, z) + 1, z) ? 9 : 0) - d * 0.3 - (Math.abs(wrapA(yawOf(fx - r.x, fz - r.z) - a)) < 0.7 ? 14 : 0);
        if (s > bs) { bs = s; this.hideAt = { x, z }; }
      }
      this.path = null;
    }
    if (count(r.kit.bag, 'rauch') && this.nadeT <= 0 && this.rng.chance(0.03)) { c.throwAt = { id: 'rauch', x: (r.x * 2 + fx) / 3, z: (r.z * 2 + fz) / 3 }; this.nadeT = 14; }
    if (!this.hideAt || this.go(R, c, this.hideAt.x, this.hideAt.z, dt, true)) this.hideAt = null;
  }

  // ---- Fighting ------------------------------------------------------------
  private doFight(R: Raid, c: Cmd, dt: number) {
    const r = this.r, e = R.ent(this.foe), s = r.stats;
    if (!e || e.dead || !s) { this.mode = 'loot'; if (e?.dead && e.kind === 'raider' && this.rng.chance(0.5)) R.speak(r, 'getoetet'); return; }
    const mach = e.kind === 'machine' ? (e as Machine) : null, m = this.m(e.id);
    let seen: boolean, tx: number, tz: number, ty: number;
    if (mach) {
      const p = mach.parts.filter((q) => !q.broken && (!q.d.open || mach.open > 0)).sort((a, b) => score(b) - score(a))[0];
      function score(q: Machine['parts'][0]) { return (q.d.weak ? 2 : 0) + q.d.mul - Math.max(0, q.d.armor - s!.pen) * 0.4 - (q.d.weak && Math.abs(wrapA(yawOf(q.x - mach!.x, q.z - mach!.z) - yawOf(r.x - mach!.x, r.z - mach!.z))) > 1.9 && Math.hypot(q.d.x, q.d.z) > 0.3 ? 3 : 0); }
      tx = p.x; tz = p.z; ty = p.y; seen = R.sees(r.x, r.y + 1.4, r.z, tx, ty, tz); if (seen) { m.x = mach.x; m.z = mach.z; m.t = R.time; }
    } else { const q = e as Raider; seen = m.seen; tx = seen ? q.x + q.vx * 0.09 : m.x; tz = seen ? q.z + q.vz * 0.09 : m.z; ty = q.y + q.height * 0.62; }
    const d = Math.hypot(tx - r.x, tz - r.z);
    // aim settles over time, depending on skill
    const atPlayer = e.kind === 'raider' && e.isPlayer;
    const ang = yawOf(tx - r.x, tz - r.z);
    this.onT = seen ? this.onT + dt : Math.max(0, this.onT - dt);
    const floor = 0.02 + (1 - this.tr.aim) * 0.09 + (r.speed > 3 ? 0.03 : 0) + (mach ? 0 : (e as Raider).speed > 4.5 ? 0.05 : 0) + (atPlayer ? (R.E.stray - 1) * 0.09 : 0);
    this.err = damp(this.err, floor, 1.3 + this.tr.aim, dt);
    c.aim = ang + Math.sin(R.time * 2.1 + r.id) * this.err * 0.7 + Math.sin(R.time * 5.3 + r.id * 3) * this.err * 0.35;
    // throw something when the enemy sits behind cover
    if (!mach && !seen && R.time - m.t < 3 && d > 5 && d < 15 && this.nadeT <= 0 && count(r.kit.bag, 'splitter')) { c.throwAt = { id: 'splitter', x: m.x, z: m.z }; this.nadeT = 9; return; }
    if (mach && count(r.kit.bag, 'splitter') && this.nadeT <= 0 && d > 5 && d < 13 && !mach.def.fly) { c.throwAt = { id: 'splitter', x: mach.x, z: mach.z }; this.nadeT = 9; return; }
    if (seen && this.onT > this.tr.react + (atPlayer ? R.E.late : 0) && d < s.range && Math.abs(wrapA(c.aim - r.yaw)) < 0.12 + 0.5 / d) {
      if (this.burst <= 0) this.burst = s.auto ? this.rng.range(0.4, 0.9) + (d < 7 ? 0.6 : 0) : 0.3;
      if (this.burst > 0.12) { if (!this.blockedByFriend(R, tx, tz)) { c.fire = true; r.aimPt = { x: tx, y: ty, z: tz, ent: e }; const ea = Math.sin(R.time * 3.7 + r.id) * this.err; r.aimPt.x += Math.cos(ang) * ea * d; r.aimPt.z -= Math.sin(ang) * ea * d; } }
      this.burst -= dt * (s.auto ? 1 : 0.4);
    } else this.burst = Math.max(-0.2, this.burst - dt);
    // position: cover while reloading or hurt, otherwise preferred distance with side steps
    const want = mach ? (mach.type === 'assel' ? 5 : 12) : s.pellets ? 5 : s.range > 40 ? 17 : s.range > 30 ? 12 : 8;
    const weak = r.hp < 55 || r.act?.kind === 'reload';
    this.coverT -= dt;
    if ((weak || mach?.type === 'nieter' || mach?.type === 'steiger') && this.coverT <= 0) { this.coverT = 2.2; this.cover = this.findCover(R, m.x, m.z, e.y + (mach?.def.fly ? 0 : 1.5)); this.path = null; }
    if (weak && this.cover) { const there = this.go(R, c, this.cover.x, this.cover.z, dt, true); if (there) { c.crouch = true; if (!seen && !r.act && r.hp < 60 && count(r.kit.bag, 'verband')) { c.aim = null; c.use = 'verband'; } } else if (!seen) c.aim = null; return; }
    if (!seen) {
      if (R.time - m.t > 4 && this.rng.chance(0.01)) R.speak(r, 'verloren');
      // approach from the side instead of through the door
      const f = this.tr.brave > 0.55 ? 1 : 0.4;
      if (d > 2.5) this.go(R, c, m.x + Math.cos(ang) * this.strafe * 4 * f, m.z - Math.sin(ang) * this.strafe * 4 * f, dt, false, d < 10); else m.t = -99;
      return;
    }
    if (this.strafeT <= 0) { this.strafeT = this.rng.range(0.6, 1.8); this.strafe = this.rng.chance(0.55) ? -this.strafe : this.strafe; }
    const k = clamp((d - want) / 4, -1, 1), side = this.strafe * (0.4 + this.tr.aim * 0.5);
    let mx = Math.sin(ang) * k + Math.cos(ang) * side, mz = Math.cos(ang) * k - Math.sin(ang) * side;
    if (!R.w.walkLine(r.x, r.z, r.x + mx * 1.3, r.z + mz * 1.3, 1)) { this.strafe *= -1; this.strafeT = 0.8; mx = Math.sin(ang) * k; mz = Math.cos(ang) * k; }
    c.mx = mx; c.mz = mz;
    if (R.time - r.lastHurt < 0.15 && this.rollCd <= 0 && this.rng.chance(this.tr.aim * 0.35)) { c.roll = true; this.rollCd = 3; c.mx = Math.cos(ang) * this.strafe; c.mz = -Math.sin(ang) * this.strafe; }
    if (d > 13 && r.speed < 1 && this.tr.aim > 0.7) c.crouch = true;
  }
  private blockedByFriend(R: Raid, tx: number, tz: number) {
    const r = this.r, a = yawOf(tx - r.x, tz - r.z), d = Math.hypot(tx - r.x, tz - r.z);
    return R.raiders.some((q) => q !== r && !q.dead && !q.gone && this.isFriend(q.id) && Math.hypot(q.x - r.x, q.z - r.z) < d && Math.abs(wrapA(yawOf(q.x - r.x, q.z - r.z) - a)) < 0.16);
  }
  private findCover(R: Raid, fx: number, fz: number, fy: number) {
    const r = this.r;
    let best: { x: number; z: number } | null = null, bs = 1e9;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.28, d = 2 + (i % 4) * 2.2, x = r.x + Math.sin(a) * d, z = r.z + Math.cos(a) * d;
      if (!R.w.walkable(x, z, 1) || R.w.los(fx, fy, fz, x, R.w.h(x, z) + 0.9, z)) continue;
      const s = d + (Math.hypot(x - fx, z - fz) < 4 ? 8 : 0);
      if (s < bs) { bs = s; best = { x, z }; }
    }
    return best;
  }
}
function setTimeoutSim(b: Brain, R: Raid, key: LineKey) { b.pend = { key, t: R.time + 0.8 + Math.random() * 0.5 }; }
