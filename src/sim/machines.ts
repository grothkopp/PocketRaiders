import { Rng, clamp, clamp01, damp, dampA, lerp, turnTo, wrapA, yawOf } from '../core/math';
import { MACHINES, type MType } from '../data/machines';
import { MOVE, SHOT, World } from './world';
import type { Raid } from './raid';
import type { Raider } from './raider';
import type { Foot, Machine, Part, Track } from './types';

let mid = 100000;
const foot = (): Foot => ({ x: 0, y: 0, z: 0, sx: 0, sz: 0, tx: 0, tz: 0, t: 1, lift: 0 });
/** Where the feet want to stand, relative to the body. */
export const GAIT: Partial<Record<MType, { home: [number, number][]; thr: number; dur: number; lift: number }>> = {
  steiger: { home: [[-2.5, 2.2], [2.5, 2.2], [-2.5, -2.2], [2.5, -2.2]], thr: 1.35, dur: 0.34, lift: 0.8 },
  brenner: { home: [[-1.15, 1], [1.15, 1], [-1.15, -1], [1.15, -1]], thr: 0.7, dur: 0.2, lift: 0.35 },
  ober: { home: [[0, 7.5], [-6.6, -4], [6.6, -4]], thr: 5.2, dur: 1.15, lift: 3.4 },
};

export function makeMachine(type: MType, x: number, z: number, r: number, w: World, rng: Rng): Machine {
  const def = MACHINES[type];
  const parts: Part[] = def.parts.map((d) => ({ d, hp: d.hp ?? 0, broken: false, lx: d.x, ly: d.y, lz: d.z, x, y: 0, z }));
  const yaw = type === 'posten' ? yawOf(-x, -z) + rng.range(-1, 1) : rng.range(-3, 3);
  const m: Machine = {
    id: mid++, kind: 'machine', type, def, x, y: w.h(x, z) + (def.fly ?? 0), z, vx: 0, vz: 0, yaw, pitch: 0, hp: def.hp, parts,
    state: type === 'assel' ? 'dormant' : 'patrol', stT: 0, alert: 0, home: { x, z, r, yaw }, goal: null, path: null, pathT: 0, tracks: new Map(), target: 0, senseT: rng.next() * 0.2,
    mode: '', mt: 0, cd: rng.range(0.5, 2), cd2: rng.range(3, 6), shots: 0, open: 0, stun: 0, off: false, dead: false, deadT: 0,
    feet: (GAIT[type]?.home ?? []).map(foot), dir: { x: 0, z: 1 }, aim: { x, y: 0, z: z + 4 }, orbit: rng.chance(0.5) ? 1 : -1, hitT: -99, stuckT: 0, thr: 1, topple: 0, toppled: 0, warned: false, hurtBy: 0, seed: rng.next(), latch: 0, giantI: 0,
  };
  const g = GAIT[type];
  if (g) m.feet.forEach((f, i) => { const [hx, hz] = g.home[i], c = Math.cos(yaw), s = Math.sin(yaw); f.x = f.tx = f.sx = x + hx * c + hz * s; f.z = f.tz = f.sz = z - hx * s + hz * c; f.y = w.h(f.x, f.z); });
  return m;
}

/** Shared by hit test and view: knee position between hip and foot, bent outwards. */
export function knee(hx: number, hy: number, hz: number, f: { x: number; y: number; z: number }, cx: number, cz: number, up: number, out: number) {
  const mx = (hx + f.x) / 2, mz = (hz + f.z) / 2, dx = f.x - cx, dz = f.z - cz, d = Math.hypot(dx, dz) || 1;
  return { x: mx + (dx / d) * out, y: (hy + f.y) / 2 + up, z: mz + (dz / d) * out };
}
export const bodyH = (m: Machine) => (m.type === 'steiger' ? lerp(3.3, 1.35, m.topple) : m.type === 'brenner' ? 1.1 : 0);

export function partsUpdate(R: Raid, m: Machine, _dt: number) {
  const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
  const dy = m.type === 'steiger' ? bodyH(m) - 3.3 : 0;
  for (const p of m.parts) {
    if (m.type === 'steiger' && p.d.id.startsWith('knee')) {
      const i = +p.d.id[4], [hx, hz] = GAIT.steiger!.home[i], ax = hx * 0.42, az = hz * 0.42;
      const k = knee(m.x + ax * c + az * s, m.y + bodyH(m), m.z - ax * s + az * c, m.feet[i], m.x, m.z, 0.75, 0.6);
      p.x = k.x; p.y = k.y; p.z = k.z; continue;
    }
    if (m.type === 'ober' && p.d.id.startsWith('vent')) {
      const f = m.feet[+p.d.id[4]];
      p.x = lerp(f.x, m.x, 0.06); p.y = f.y + 2.6; p.z = lerp(f.z, m.z, 0.06); continue;
    }
    p.x = m.x + p.lx * c + p.lz * s; p.y = m.y + p.ly + dy; p.z = m.z - p.lx * s + p.lz * c;
  }
}

// ---- Senses ----------------------------------------------------------------
const track = (m: Machine, id: number): Track => { let t = m.tracks.get(id); if (!t) { t = { id, aw: 0, x: 0, z: 0, t: -99, seen: false }; m.tracks.set(id, t); } return t; };

/** How clearly a machine sees a raider right now (0 = not at all). */
function view(R: Raid, m: Machine, q: Raider) {
  const dx = q.x - m.x, dz = q.z - m.z, d = Math.hypot(dx, dz);
  if (m.type === 'melder') {
    const l = Math.hypot(q.x - m.aim.x, q.z - m.aim.z);
    if (l > 3.1 || (q.inBush && q.crouch) || q.indoors >= 0) return 0;
    return R.seesRaider(m.x, m.y, m.z, q) ? 1.3 : 0;
  }
  const S = m.def.sight * R.cond.sight * (m.alert === 2 ? 1.25 : 1) * (q.isPlayer ? 0.4 + 0.6 * R.E.view : 1);
  if (d > S) return 0;
  const off = Math.abs(wrapA(yawOf(dx, dz) - m.yaw));
  const fov = m.alert === 2 ? Math.max(m.def.fov, 1.5) : m.def.fov;
  const near = d < 2.2 && !(q.inBush && q.crouch);
  if (off > fov && !near) return 0;
  const ey = m.def.fly ? m.y : m.y + (m.type === 'steiger' ? 2.9 : 1.5);
  if (!R.seesRaider(m.x, ey, m.z, q)) return 0;
  const f = 1 - (d / S) * 0.75;
  return q.expo * f * f * 2.2 * (off > fov * 0.6 ? 0.6 : 1) + (near ? 2 : 0);
}
function sense(R: Raid, m: Machine, dt: number) {
  m.senseT -= dt;
  if (m.senseT > 0) return;
  const st = 0.12; m.senseT = st;
  let best: Track | null = null, bs = 0;
  for (const q of R.raiders) {
    if (q.dead || q.gone) { m.tracks.delete(q.id); continue; }
    if (Math.abs(q.x - m.x) > 45 || Math.abs(q.z - m.z) > 45) { if (m.tracks.has(q.id)) { const t = m.tracks.get(q.id)!; t.seen = false; t.aw = Math.max(0, t.aw - st * 0.2); } continue; }
    const t = track(m, q.id);
    let v = view(R, m, q);
    if (q.downed) v *= 0.25; if (q.isPlayer) v *= R.E.view;
    t.seen = v > 0.02;
    if (t.seen) { t.aw = Math.min(1.2, t.aw + v * st * (m.alert ? 2.2 : 1.05)); if (t.aw > 0.3) { t.x = q.x; t.z = q.z; t.t = R.time; } }
    else t.aw = Math.max(0, t.aw - st * (m.alert === 2 ? 0.1 : 0.22));
    if (t.aw >= 1 || (m.alert === 2 && t.aw > 0.4)) {
      const s = (t.seen ? 2 : 1) + (q.id === m.target ? 0.5 : 0) + (q.id === m.hurtBy ? 0.6 : 0) - Math.hypot(q.x - m.x, q.z - m.z) / 40;
      if (!best || s > bs) { best = t; bs = s; }
    }
  }
  if (best) {
    if (m.alert < 2) { m.alert = 2; m.cd = Math.max(m.cd, 0.7); R.ev('spotted', m.x, m.y + 1, m.z, { id: m.id, type: m.type, who: best.id }); if (m.type !== 'melder' && m.type !== 'assel') alarm(R, m, best, 16); }
    m.target = best.id;
    if (m.state !== 'combat') { m.state = 'combat'; m.stT = 0; m.goal = null; m.path = null; if (m.mode === 'scan') m.mode = ''; }
  } else {
    let mx: Track | null = null;
    for (const t of m.tracks.values()) if (t.aw > 0.4 && (!mx || t.aw > mx.aw)) mx = t;
    if (mx && m.state === 'patrol') { m.state = 'look'; m.stT = 0; m.goal = { x: mx.x, z: mx.z }; m.path = null; m.alert = 1; R.ev('suspect', m.x, m.y + 1, m.z, { id: m.id, type: m.type }); }
  }
}
/** Calls nearby machines to a place. */
function alarm(R: Raid, m: Machine, t: Track, r: number) {
  for (const o of R.machines) if (o !== m && !o.dead && o.alert < 2 && o.type !== 'posten' && o.type !== 'assel' && Math.hypot(o.x - m.x, o.z - m.z) < r) {
    o.state = 'look'; o.stT = 0; o.alert = 1; o.goal = { x: t.x + R.rng.range(-3, 3), z: t.z + R.rng.range(-3, 3) }; o.path = null;
    const k = track(o, t.id); k.aw = Math.max(k.aw, 0.5); k.x = t.x; k.z = t.z; k.t = R.time;
  }
}
export function hearMachine(R: Raid, m: Machine, x: number, z: number, f: number, kind: string, src: number) {
  if (m.off || m.stun > 0 || kind === 'bell' && m.type === 'posten') return;
  if (m.type === 'assel' && m.state === 'dormant') { if (Math.hypot(m.x - x, m.z - z) < (kind === 'step' ? 4.5 : 7) && kind !== 'machine') { m.mode = 'wake'; m.mt = 0.5; const q = R.raider(src); if (q) { const t = track(m, src); t.aw = 1; t.x = x; t.z = z; } } return; }
  if (m.alert === 2 && kind !== 'lure') { const t = m.tracks.get(src); if (t && !t.seen && kind !== 'bell') { t.x = x; t.z = z; t.t = R.time; t.aw = Math.min(1.1, t.aw + 0.15); } return; }
  const lure = kind === 'lure';
  if (lure && m.state === 'combat' && [...m.tracks.values()].some((t) => t.seen)) return;
  const e = (kind === 'step' ? 3 : 6) * f;
  const urgent = kind === 'shot' || kind === 'boom' || lure || kind === 'bell' || f < 0.5;
  const q = R.raider(src);
  if (q && !lure) { const t = track(m, src); t.aw = Math.min(0.75, t.aw + (kind === 'step' ? 0.22 : 0.4) * (1 - f * 0.6)); t.x = x; t.z = z; t.t = R.time; }
  if (!urgent && m.state === 'look') return;
  if (m.state !== 'combat' || lure) {
    if (m.state === 'patrol') R.ev('suspect', m.x, m.y + 1, m.z, { id: m.id, type: m.type });
    m.state = 'look'; m.stT = lure ? -3 : 0; m.alert = 1; m.goal = { x: x + R.rng.range(-e, e), z: z + R.rng.range(-e, e) }; m.path = null;
  }
}

// ---- Damage ----------------------------------------------------------------
export function hurtMachine(R: Raid, m: Machine, p: Part, dmg: number, pen: number, owner: number, hx = p.x, hy = p.y, hz = p.z) {
  if (m.dead) return;
  const shellShut = m.type === 'assel' && m.state === 'dormant';
  const a = shellShut ? 9 : p.d.armor;
  const thru = pen >= a ? 1 : Math.max(0.1, Math.pow(pen / a, 1.4));
  const q = R.raider(owner);
  const real = dmg * thru * p.d.mul * (q?.isPlayer ? R.E.hit : 1);
  if (q) { q.dmgDone += real; m.hurtBy = owner; }
  m.hitT = R.time;
  R.ev('mhit', hx, hy, hz, { id: m.id, type: m.type, weak: !!p.d.weak, ping: thru < 0.5, by: owner, part: p.d.id });
  if (p.d.hp && !p.broken) { p.hp -= real; m.hp -= real * 0.45; if (p.hp <= 0) breakPart(R, m, p, owner); }
  else m.hp -= real;
  if (m.type === 'assel' && m.state === 'dormant') { m.mode = 'wake'; m.mt = 0.25; }
  // getting shot gives the shooter away
  if (q && !q.dead) {
    const t = track(m, owner), d = Math.hypot(q.x - m.x, q.z - m.z);
    const quiet = q.stats && q.stats.noise < 10;
    t.aw = Math.min(1.1, t.aw + (quiet ? 0.3 : 0.6)); const er = quiet ? 7 : d * 0.12;
    t.x = q.x + R.rng.range(-er, er); t.z = q.z + R.rng.range(-er, er); t.t = R.time;
    if (m.state !== 'combat' && m.type !== 'assel') { m.state = 'look'; m.stT = 0; m.alert = 1; m.goal = { x: t.x, z: t.z }; m.path = null; m.yaw = dampA(m.yaw, yawOf(t.x - m.x, t.z - m.z), 6, 0.1); }
  }
  if (m.hp <= 0) kill(R, m, owner);
}
function breakPart(R: Raid, m: Machine, p: Part, owner: number) {
  p.broken = true;
  R.ev('break', p.x, p.y, p.z, { id: m.id, type: m.type, part: p.d.id, by: owner });
  if (m.type === 'nieter') { const n = m.parts.filter((q) => q.d.id.startsWith('jet') && q.broken).length; m.thr = n === 1 ? 0.55 : 0; if (n === 2) kill(R, m, owner); }
  if (m.type === 'brenner') { m.hp = Math.min(m.hp, 1); kill(R, m, owner); R.explode(p.x, p.y, p.z, 5.5, 75, owner); for (let i = 0; i < 5; i++) R.addFire(m.x + R.rng.range(-2.5, 2.5), m.z + R.rng.range(-2.5, 2.5), 1.4, 9, owner); }
  if (m.type === 'steiger') {
    if (p.d.id === 'head') { m.stun = Math.max(m.stun, 1.4); }
    else { const n = m.parts.filter((q) => q.d.id.startsWith('knee') && q.broken).length; if (n >= 2) { m.toppled = n === 4 ? 1e9 : 6.5; m.open = Math.max(m.open, m.toppled); m.mode = ''; R.ev('topple', m.x, m.y, m.z, { id: m.id }); R.noise(m.x, m.z, 40, 'machine', m.id); } }
  }
}
function kill(R: Raid, m: Machine, owner: number) {
  if (m.dead) return;
  m.dead = true; m.state = 'dead'; m.hp = 0; m.deadT = 0; m.alert = 0; m.latch = 0;
  const q = R.raider(owner);
  if (q) q.kills[m.type] = (q.kills[m.type] ?? 0) + 1;
  for (const r of R.raiders) if (r.latched === m) r.latched = null;
  R.ev('mdeath', m.x, m.y + 0.8, m.z, { id: m.id, type: m.type, by: owner, big: m.type === 'steiger' || m.type === 'ober' });
  if (!m.def.fly) R.dropMachine(m);
}

/** The shift is over: the Overman switches itself off. */
export function release(R: Raid, m: Machine, q: Raider) {
  if (m.dead) return;
  m.dead = true; m.off = true; m.state = 'dead'; m.deadT = 0; m.alert = 0; m.mode = ''; q.kills.ober = (q.kills.ober ?? 0) + 1;
  R.ev('released', m.x, m.y, m.z, { id: m.id, by: q.id });
}

// ---- Movement --------------------------------------------------------------
function goTo(R: Raid, m: Machine, x: number, z: number, sp: number, dt: number, face = true) {
  m.pathT -= dt;
  const last = m.path && m.path[m.path.length - 1];
  if (!m.path || (m.pathT <= 0 && last && Math.hypot(last.x - x, last.z - z) > 2.5)) {
    if (R.pathBudget <= 0) return false;
    R.pathBudget--; m.pathT = 1.1; m.path = R.w.path(m.x, m.z, x, z, m.def.clear) ?? [];
  }
  while (m.path.length && Math.hypot(m.path[0].x - m.x, m.path[0].z - m.z) < 0.7) m.path.shift();
  const n = m.path[0];
  if (!n) { m.vx = damp(m.vx, 0, 8, dt); m.vz = damp(m.vz, 0, 8, dt); return true; }
  const a = yawOf(n.x - m.x, n.z - m.z);
  if (face) m.yaw = turnTo(m.yaw, a, m.def.turn * 1.4 * dt);
  const f = face ? clamp01(Math.cos(wrapA(a - m.yaw)) * 1.4 - 0.2) : 1;
  m.vx = damp(m.vx, Math.sin(a) * sp * f, 6, dt); m.vz = damp(m.vz, Math.cos(a) * sp * f, 6, dt);
  const ox = m.x, oz = m.z;
  walk(R, m, dt);
  if (Math.hypot(m.x - ox, m.z - oz) < sp * f * dt * 0.25 && f > 0.5) { m.stuckT += dt; if (m.stuckT > 1) { m.stuckT = 0; m.path = null; m.goal = null; } } else m.stuckT = 0;
  return false;
}
function walk(R: Raid, m: Machine, dt: number) {
  m.x += m.vx * dt; m.z += m.vz * dt;
  const hit = R.w.resolve(m, Math.min(1.1, m.def.r * 0.8), m.y, 0.5, 2.4);
  m.y = damp(m.y, R.w.h(m.x, m.z), 12, dt);
  return hit;
}
function fly(R: Raid, m: Machine, x: number, z: number, alt: number, sp: number, dt: number) {
  const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz);
  const v = Math.min(sp, d * 1.6);
  m.vx = damp(m.vx, d > 0.1 ? (dx / d) * v : 0, 2.4, dt); m.vz = damp(m.vz, d > 0.1 ? (dz / d) * v : 0, 2.4, dt);
  m.x += m.vx * dt; m.z += m.vz * dt;
  R.w.resolve(m, 0.8, m.y - 0.6, 0.1, 1.2);
  m.y = damp(m.y, Math.max(R.w.h(m.x, m.z), R.w.h(m.x + m.vx, m.z + m.vz)) + alt + Math.sin(R.time * 1.3 + m.seed * 9) * 0.25, 1.8, dt);
  return d < 1.2;
}
function gait(R: Raid, m: Machine, dt: number) {
  const g = GAIT[m.type];
  if (!g) return;
  const c = Math.cos(m.yaw), s = Math.sin(m.yaw), n = m.feet.length;
  let stepping = 0;
  for (const f of m.feet) if (f.t < 1) stepping++;
  const big = m.type === 'ober', max = n === 4 ? 2 : 1;
  m.feet.forEach((f, i) => {
    if (f.t < 1) {
      f.t = Math.min(1, f.t + dt / g.dur);
      const e = f.t * f.t * (3 - 2 * f.t);
      f.x = lerp(f.sx, f.tx, e); f.z = lerp(f.sz, f.tz, e); f.lift = Math.sin(f.t * Math.PI) * g.lift; f.y = R.w.h(f.x, f.z) + f.lift;
      if (f.t >= 1) {
        R.ev(big ? 'bigstep' : 'mstep', f.x, f.y, f.z, { id: m.id, type: m.type });
        if (big) for (const q of R.raiders) if (!q.dead && !q.gone && Math.hypot(q.x - f.x, q.z - f.z) < 1.7) R.hurtRaider(q, 90, m.id, 'stomp');
      }
      return;
    }
    const [hx, hz] = g.home[i], wx = m.x + hx * c + hz * s + m.vx * g.dur * 1.2, wz = m.z - hx * s + hz * c + m.vz * g.dur * 1.2;
    const d = Math.hypot(wx - f.x, wz - f.z);
    if (d > g.thr && stepping < max && !(n === 4 && m.feet[[1, 0, 3, 2][i]].t < 1)) { f.t = 0; f.sx = f.x; f.sz = f.z; const ov = big ? 1 : 1.15; f.tx = f.x + (wx - f.x) * ov; f.tz = f.z + (wz - f.z) * ov; stepping++; }
    else f.y = damp(f.y, R.w.h(f.x, f.z), 10, dt);
  });
}
const shootAt = (R: Raid, m: Machine, x: number, y: number, z: number, tx: number, ty: number, tz: number, dmg: number, spread: number, speed: number) => {
  if (R.player.id === m.target) spread *= R.E.stray;
  const g = () => (R.rng.next() + R.rng.next() - 1) * spread;
  const d = Math.hypot(tx - x, tz - z), a = yawOf(tx - x, tz - z) + g(), v = (ty - y) / Math.max(1, d) + g() * 0.5, n = 1 / Math.hypot(1, v);
  R.bullets.push({ x, y, z, vx: Math.sin(a) * speed * n, vy: v * speed * n, vz: Math.cos(a) * speed * n, dmg, pen: 1, owner: m.id, mach: true, left: 34, bolt: false });
  R.ev('mshot', x, y, z, { id: m.id, type: m.type, yaw: a });
  R.noise(m.x, m.z, 34, 'machine', m.id);
};

/** How much longer a machine announces its attack, depending on whom it is after. */
const tell = (R: Raid, m: Machine) => (m.target === R.player.id ? R.E.tell : 1);

// ---- Brains ----------------------------------------------------------------
export function stepMachine(R: Raid, m: Machine, dt: number) {
  if (m.dead) {
    m.deadT += dt;
    if (m.def.fly && m.type !== 'ober' && m.y > R.w.h(m.x, m.z) + 0.3) { // crash
      m.pitch += dt * 9; m.x += m.vx * dt; m.z += m.vz * dt; m.y -= (4 + m.deadT * 16) * dt; m.yaw += dt * 9; R.w.resolve(m, 0.5, m.y, 0.1);
      const g = R.w.h(m.x, m.z) + 0.25;
      if (m.y <= g) { m.y = g; R.dropMachine(m); if (m.type === 'nieter') R.explode(m.x, m.y + 0.3, m.z, 2.6, 30, m.hurtBy); else R.ev('crash', m.x, m.y, m.z); }
    }
    if (m.type === 'ober' && m.y > R.w.h(m.x, m.z) + 2.6) { m.y -= (m.off ? Math.min(2.4, m.deadT * 0.8) : Math.min(14, m.deadT * 5)) * dt; if (m.y <= R.w.h(m.x, m.z) + 2.6) { R.ev('bigfall', m.x, m.y, m.z); R.dropMachine(m); for (const q of R.raiders) if (Math.hypot(q.x - m.x, q.z - m.z) < 4.5) R.hurtRaider(q, 200, m.id, 'stomp'); } }
    if (m.type === 'steiger') m.topple = Math.min(1, m.topple + dt * 2.5);
    return;
  }
  m.stT += dt; m.mt -= dt; m.cd -= dt; m.cd2 -= dt; m.open -= dt;
  if (m.type === 'ober') { stepGiant(R, m, dt); gait(R, m, dt); partsUpdate(R, m, dt); return; }
  if (m.toppled > 0) {
    m.toppled -= dt; m.topple = Math.min(1, m.topple + dt * 3); m.vx = m.vz = 0;
    if (m.toppled <= 0) { m.open = 0; const k = m.parts.filter((p) => p.d.id.startsWith('knee') && p.broken); if (k.length < 4) { for (const p of k.slice(0, k.length - 1)) { p.broken = false; p.hp = p.d.hp! * 0.5; } } }
    partsUpdate(R, m, dt); return;
  }
  m.topple = Math.max(0, m.topple - dt * 1.4);
  if (m.stun > 0) {
    m.stun -= dt; m.vx = damp(m.vx, 0, 5, dt); m.vz = damp(m.vz, 0, 5, dt);
    if (m.def.fly) { m.y = Math.max(R.w.h(m.x, m.z) + 0.4, m.y - dt * 5); }
    if (m.type === 'steiger') { m.topple = Math.min(0.6, m.topple + dt * 3); }
    if (m.latch) { const q = R.raider(m.latch); if (q) q.latched = null; m.latch = 0; }
    partsUpdate(R, m, dt); return;
  }
  sense(R, m, dt);
  const T = m.tracks.get(m.target), q = R.raider(m.target);
  if (m.state === 'combat' && (!q || q.dead || q.gone || !T || (!T.seen && R.time - T.t > (m.type === 'posten' ? 3.5 : 6)))) {
    m.state = 'search'; m.stT = 0; m.alert = 1; m.goal = T ? { x: T.x, z: T.z } : null; m.path = null; m.mode = ''; if (T) T.aw = 0.35;
    R.ev('lost', m.x, m.y, m.z, { id: m.id, type: m.type });
  }
  STEP[m.type](R, m, dt, q, T);
  gait(R, m, dt); partsUpdate(R, m, dt);
}

/** Common behaviour outside of combat. Returns true if it took care of the machine. */
function calm(R: Raid, m: Machine, dt: number) {
  if (m.state === 'combat') return false;
  const slow = m.state === 'patrol' ? 0.5 : 0.85, alt = m.def.fly;
  const go = (x: number, z: number) => (alt ? fly(R, m, x, z, alt, m.def.speed * slow, dt) : goTo(R, m, x, z, m.def.speed * slow, dt));
  if (m.state === 'patrol') {
    m.alert = 0;
    if (!m.goal && m.mt <= 0) {
      const a = R.rng.range(0, 6.28), r = R.rng.range(0.3, 1) * m.home.r;
      const f = alt ? { x: clamp(m.home.x + Math.sin(a) * r, -94, 94), z: clamp(m.home.z + Math.cos(a) * r, -94, 94) } : R.w.nearestFree(m.home.x + Math.sin(a) * r, m.home.z + Math.cos(a) * r, m.def.clear);
      m.goal = f; m.path = null;
    }
    if (m.goal) { if (alt) m.yaw = turnTo(m.yaw, yawOf(m.goal.x - m.x, m.goal.z - m.z), m.def.turn * 0.5 * dt); if (go(m.goal.x, m.goal.z)) { m.goal = null; m.mt = R.rng.range(1.5, 5); m.orbit = R.rng.chance(0.5) ? 1 : -1; } }
    else { if (!alt) { m.vx = m.vz = 0; } else fly(R, m, m.x, m.z, alt, 1, dt); m.yaw += Math.sin(R.time * 0.7 + m.seed * 20) * 0.5 * dt * m.orbit; }
    return true;
  }
  // look / search
  if (m.goal && m.stT < 14) {
    if (alt) m.yaw = turnTo(m.yaw, yawOf(m.goal.x - m.x, m.goal.z - m.z), m.def.turn * dt);
    if (m.stT > 0.7 && go(m.goal.x, m.goal.z)) { m.goal = null; m.stT = Math.max(m.stT, 0); m.mt = 1.6; m.shots = 0; }
    else if (m.stT <= 0.7) m.yaw = turnTo(m.yaw, yawOf(m.goal.x - m.x, m.goal.z - m.z), m.def.turn * dt);
  } else {
    m.yaw += m.orbit * dt * 0.9; if (alt) fly(R, m, m.x, m.z, alt, 1, dt);
    if (m.mt <= 0) {
      if (m.state === 'search' && m.shots < 3) { m.shots++; m.orbit *= -1; const a = R.rng.range(0, 6.28); m.goal = alt ? { x: m.x + Math.sin(a) * 7, z: m.z + Math.cos(a) * 7 } : R.w.nearestFree(m.x + Math.sin(a) * 7, m.z + Math.cos(a) * 7, m.def.clear); m.path = null; m.mt = 2; if (m.stT > 14) m.stT = 8; if (m.shots >= 3) m.stT = 20; }
      else { m.state = 'patrol'; m.goal = null; m.path = null; m.mt = 1; m.shots = 0; m.alert = 0; R.ev('calm', m.x, m.y, m.z, { id: m.id, type: m.type }); }
    }
  }
  return true;
}

type Step = (R: Raid, m: Machine, dt: number, q: Raider | undefined, T: Track | undefined) => void;
const STEP: Record<MType, Step> = {
  melder(R, m, dt, q, T) {
    const c = Math.sin(R.time * 0.9 + m.seed * 9) * (m.state === 'patrol' ? 1.6 : 0.8);
    const gx = m.x + Math.sin(m.yaw) * 3.4 + Math.cos(m.yaw) * c, gz = m.z + Math.cos(m.yaw) * 3.4 - Math.sin(m.yaw) * c;
    if (m.state === 'combat' && q && T) {
      if (m.mode !== 'siren' && m.mode !== 'track') { m.mode = 'siren'; m.mt = 1.9; R.ev('windup', m.x, m.y, m.z, { id: m.id, type: m.type }); }
      if (m.mode === 'siren' && m.mt <= 0) { m.mode = 'track'; m.mt = 9; R.ev('alarm', m.x, m.y, m.z, { id: m.id }); alarm(R, m, T, q.isPlayer && R.o.ease ? 34 : 60); }
      if (m.mode === 'track' && m.mt <= 0 && T.seen) { m.mt = 9; R.ev('alarm', m.x, m.y, m.z, { id: m.id }); alarm(R, m, T, q.isPlayer && R.o.ease ? 34 : 60); }
      m.aim.x = damp(m.aim.x, T.x, 3.2, dt); m.aim.z = damp(m.aim.z, T.z, 3.2, dt);
      m.yaw = turnTo(m.yaw, yawOf(T.x - m.x, T.z - m.z), m.def.turn * dt);
      const a = yawOf(m.x - T.x, m.z - T.z) + m.orbit * dt * 20 * (R.time - m.hitT < 1.5 ? 1 : 0.15);
      fly(R, m, T.x + Math.sin(a) * 6.5, T.z + Math.cos(a) * 6.5, 5.4, 4.6, dt);
      return;
    }
    m.mode = ''; m.aim.x = damp(m.aim.x, gx, 3, dt); m.aim.z = damp(m.aim.z, gz, 3, dt);
    calm(R, m, dt);
  },
  nieter(R, m, dt, q, T) {
    const alt = m.thr < 1 ? 2.2 : 4.2;
    if (calm(R, m, dt)) return;
    if (!q || !T) return;
    const d = Math.hypot(T.x - m.x, T.z - m.z);
    m.yaw = turnTo(m.yaw, yawOf(T.x - m.x, T.z - m.z), (m.mode === 'burst' ? 0.7 : m.def.turn) * dt);
    if (m.thr < 1) m.yaw += Math.sin(R.time * 7) * dt * 1.4;
    if (m.mode === 'aim') {
      m.aim.x = damp(m.aim.x, q.x, 5, dt); m.aim.z = damp(m.aim.z, q.z, 5, dt); m.aim.y = q.y + q.height * 0.6;
      fly(R, m, m.x, m.z, alt, 1, dt);
      if (!T.seen) { m.mode = ''; m.cd = 0.5; } else if (m.mt <= 0) { m.mode = 'burst'; m.shots = 6; m.mt = 0; }
      return;
    }
    if (m.mode === 'burst') {
      fly(R, m, m.x, m.z, alt, 1, dt);
      if (m.mt <= 0) {
        m.mt = 0.1; m.shots--; const p = m.parts[0];
        shootAt(R, m, p.x, p.y - 0.25, p.z, m.aim.x, m.aim.y, m.aim.z, 11, m.thr < 1 ? 0.2 : 0.06, 32);
        m.aim.x = damp(m.aim.x, q.x, 2, 0.1); m.aim.z = damp(m.aim.z, q.z, 2, 0.1);
        if (m.shots <= 0) { m.mode = ''; m.cd = R.rng.range(1.7, 2.7) * tell(R, m); m.orbit = R.rng.chance(0.4) ? -m.orbit : m.orbit; }
      }
      return;
    }
    const want = T.seen ? 9.5 : 5, a = yawOf(m.x - T.x, m.z - T.z) + m.orbit * 0.55;
    fly(R, m, T.x + Math.sin(a) * want, T.z + Math.cos(a) * want, alt, m.def.speed * m.thr, dt);
    if (m.cd <= 0 && T.seen && d < 16) { m.mode = 'aim'; m.mt = 0.75 * tell(R, m); m.aim = { x: q.x, y: q.y + 1, z: q.z }; R.ev('windup', m.x, m.y, m.z, { id: m.id, type: m.type }); }
  },
  assel(R, m, dt, q, T) {
    if (m.latch) {
      const r = R.raider(m.latch);
      if (!r || r.dead || r.gone || r.latched !== m) { m.latch = 0; m.mode = ''; m.cd = 1; }
      else { m.x = r.x - Math.sin(r.yaw) * 0.32; m.z = r.z - Math.cos(r.yaw) * 0.32; m.y = r.y + 0.95; m.yaw = r.yaw; m.open = 0.2; return; }
    }
    if (m.state === 'dormant') {
      if (m.mode === 'wake') { if (m.mt <= 0) { m.state = 'combat'; m.mode = ''; m.alert = 2; m.cd = 0.3; let b: Raider | null = null, bd = 12; for (const r of R.raiders) { const d = Math.hypot(r.x - m.x, r.z - m.z); if (!r.dead && !r.gone && d < bd) { bd = d; b = r; } } if (b) { m.target = b.id; const t = track(m, b.id); t.aw = 1; t.x = b.x; t.z = b.z; t.t = R.time; } R.ev('spotted', m.x, m.y + 0.5, m.z, { id: m.id, type: m.type, who: m.target }); } return; }
      if (m.senseT <= 0) for (const r of R.raiders) if (!r.dead && !r.gone && Math.hypot(r.x - m.x, r.z - m.z) < (r.crouch ? 1.9 : 3.6) && R.w.los(m.x, m.y + 0.5, m.z, r.x, r.y + 0.8, r.z)) { m.mode = 'wake'; m.mt = 0.55 * (r.isPlayer ? R.E.tell : 1); R.ev('windup', m.x, m.y, m.z, { id: m.id, type: m.type }); }
      return;
    }
    if (m.mode === 'flip') { m.y = damp(m.y, R.w.h(m.x, m.z), 9, dt); if (m.mt <= 0) { m.mode = ''; m.cd = 0.8; } return; }
    if (m.mode === 'leap') {
      m.x += m.dir.x * 9.5 * dt; m.z += m.dir.z * 9.5 * dt; const wall = R.w.resolve(m, 0.3, m.y, 0.4);
      m.y = R.w.h(m.x, m.z) + Math.sin(clamp01(1 - m.mt / 0.5) * Math.PI) * 1.1; m.open = 0.15;
      for (const r of R.raiders) if (!r.dead && !r.gone && !r.latched && !r.downed && r.rollT <= 0 && R.time >= r.guard && Math.hypot(r.x - m.x, r.z - m.z) < 0.75) { r.latched = m; r.latchT = 0; r.wig = 0; r.wigYaw = r.moveYaw; m.latch = r.id; R.hurtRaider(r, 10, m.id, 'assel'); R.ev('latch', r.x, r.y + 1, r.z, { id: r.id }); return; }
      if (m.mt <= 0 || wall) { m.mode = 'flip'; m.mt = m.open = 1.3 * tell(R, m); }
      return;
    }
    if (m.state !== 'combat') { calm(R, m, dt); if (m.state === 'patrol' && Math.hypot(m.x - m.home.x, m.z - m.home.z) < 2.5 && R.time - m.hitT > 15) { m.state = 'dormant'; m.mode = ''; m.tracks.clear(); } return; }
    if (!q || !T) return;
    const d = Math.hypot(T.x - m.x, T.z - m.z);
    if (m.mode === 'tense') { // it rears up before it jumps
      m.vx = m.vz = 0; m.yaw = turnTo(m.yaw, yawOf(q.x - m.x, q.z - m.z), 6 * dt); if (m.mt > 0) return;
      m.mode = 'leap'; m.mt = 0.5; m.cd = 1.6 * tell(R, m); const l = d || 1; m.dir = { x: (q.x + q.vx * 0.15 - m.x) / l, z: (q.z + q.vz * 0.15 - m.z) / l }; R.ev('leap', m.x, m.y, m.z, { id: m.id }); return; }
    if (d < 3.6 && m.cd <= 0 && T.seen && !q.downed) { m.mode = 'tense'; m.mt = 0.32 * tell(R, m); R.ev('windup', m.x, m.y, m.z, { id: m.id, type: m.type }); return; }
    goTo(R, m, T.x, T.z, m.def.speed * (d < 4 && m.cd > 0 ? 0.35 : 1), dt);
  },
  walze(R, m, dt, q, T) {
    if (m.mode === 'crash') { m.vx = m.vz = 0; if (m.mt <= 0) { m.mode = ''; m.cd = 0.8; } return; }
    if (m.mode === 'charge') {
      if (q && !q.dead) { const a = yawOf(q.x - m.x, q.z - m.z); if (Math.abs(wrapA(a - m.yaw)) < 1) m.yaw = turnTo(m.yaw, a, 0.55 * dt); }
      const wet = R.w.waterDepth(m.x, m.z) > 0.2, sp = Math.min(13.5, 5 + (2.3 - m.mt) * 16) * (wet ? 0.5 : 1);
      m.dir = { x: Math.sin(m.yaw), z: Math.cos(m.yaw) }; m.vx = m.dir.x * sp; m.vz = m.dir.z * sp;
      const h = R.w.ray(m.x, m.y + 0.9, m.z, m.x + m.dir.x * (1 + sp * dt), m.y + 0.9, m.z + m.dir.z * (1 + sp * dt), MOVE, false);
      const up = R.w.h(m.x + m.dir.x * 1.2, m.z + m.dir.z * 1.2) - R.w.h(m.x, m.z);
      for (const r of R.raiders) {
        if (r.dead || r.gone || r.rollT > 0.05) continue;
        const dx = r.x - m.x, dz = r.z - m.z;
        if (Math.hypot(dx, dz) < 1.35) { R.hurtRaider(r, 58, m.id, 'walze'); r.vx = m.dir.x * 11 + (dx > 0 ? 3 : -3); r.vz = m.dir.z * 11; r.slowT = 0.8; R.ev('slam', r.x, r.y + 0.8, r.z, { id: r.id }); m.mode = ''; m.cd = 2.2; return; }
      }
      if (h.t < 1 || up > 1.3) {
        const bar = h.col ? R.barrels.find((b) => b.col === h.col) : null;
        if (bar) R.hurtBarrel(bar, 99, m.id);
        m.mode = 'crash'; m.mt = 4; m.open = 4; m.vx = m.vz = 0; m.hp -= 25; R.ev('slam', m.x + m.dir.x, m.y + 1, m.z + m.dir.z, { id: m.id, wall: true }); R.noise(m.x, m.z, 32, 'machine', m.id); return;
      }
      m.x += m.vx * dt; m.z += m.vz * dt; R.w.resolve(m, 0.7, m.y, 0.7, 2); m.y = damp(m.y, R.w.h(m.x, m.z), 14, dt);
      if (m.mt <= 0) { m.mode = ''; m.cd = 1.5; }
      return;
    }
    if (m.mode === 'rev') {
      m.vx = damp(m.vx, 0, 6, dt); m.vz = damp(m.vz, 0, 6, dt);
      if (T) m.yaw = turnTo(m.yaw, yawOf(T.x - m.x, T.z - m.z), 2.4 * dt);
      if (m.mt <= 0) { m.mode = 'charge'; m.mt = 2.3; R.ev('charge', m.x, m.y, m.z, { id: m.id }); }
      return;
    }
    if (calm(R, m, dt)) return;
    if (!q || !T) return;
    const d = Math.hypot(T.x - m.x, T.z - m.z);
    if (T.seen && m.cd <= 0 && d < 19 && d > 2) { m.mode = 'rev'; m.mt = 1.05 * tell(R, m); R.ev('windup', m.x, m.y, m.z, { id: m.id, type: m.type }); return; }
    if (d < 5 && T.seen) { const a = yawOf(m.x - T.x, m.z - T.z) + m.orbit * 0.5, f = R.w.nearestFree(T.x + Math.sin(a) * 9, T.z + Math.cos(a) * 9, 2); if (f) goTo(R, m, f.x, f.z, m.def.speed, dt); } else goTo(R, m, T.x, T.z, m.def.speed, dt);
  },
  posten(R, m, dt, q, T) {
    if (m.state === 'combat' && q && T) {
      m.yaw = turnTo(m.yaw, yawOf(T.x - m.x, T.z - m.z), m.def.turn * dt);
      const on = Math.abs(wrapA(yawOf(T.x - m.x, T.z - m.z) - m.yaw)) < 0.22;
      if (m.mode !== 'fire') { if (on && T.seen && m.cd <= 0) { m.mode = 'fire'; m.mt = 0; m.shots = 9; } return; }
      if (m.mt <= 0) { m.mt = 0.13; m.shots--; const c = Math.cos(m.yaw), s = Math.sin(m.yaw); shootAt(R, m, m.x + s * 0.9, m.y + 2.15, m.z + c * 0.9, m.x + s * 12, lerp(m.y + 2.15, q.y + q.height * 0.55, 12 / Math.max(3, Math.hypot(q.x - m.x, q.z - m.z))), m.z + c * 12, 10, 0.05, 40); if (m.shots <= 0) { m.mode = ''; m.cd = 1.1 * tell(R, m); } }
      return;
    }
    m.mode = 'scan';
    if (m.state === 'patrol') { m.alert = 0; m.yaw = turnTo(m.yaw, m.home.yaw + Math.sin(R.time * 0.42 + m.seed * 9) * 1.35, 0.9 * dt); }
    else { if (m.goal) m.yaw = turnTo(m.yaw, yawOf(m.goal.x - m.x, m.goal.z - m.z) + Math.sin(R.time * 1.4) * 0.4, 1.1 * dt); if (m.stT > 6) { m.state = 'patrol'; m.alert = 0; R.ev('calm', m.x, m.y, m.z, { id: m.id, type: m.type }); } }
  },
  brenner(R, m, dt, q, T) {
    if (m.mode === 'flame' && (m.state !== 'combat' || m.mt <= 0)) { m.mode = ''; m.cd = 1.4; }
    if (calm(R, m, dt)) return;
    if (!q || !T) return;
    const d = Math.hypot(T.x - m.x, T.z - m.z), a = yawOf(T.x - m.x, T.z - m.z), off = Math.abs(wrapA(a - m.yaw));
    if (m.mode === 'flame') {
      m.yaw = turnTo(m.yaw, a, 0.95 * dt); m.vx = damp(m.vx, Math.sin(m.yaw) * 1.6, 4, dt); m.vz = damp(m.vz, Math.cos(m.yaw) * 1.6, 4, dt); walk(R, m, dt);
      const reach = 7;
      for (const r of R.raiders) {
        if (r.dead || r.gone) continue;
        const dx = r.x - m.x, dz = r.z - m.z, l = Math.hypot(dx, dz);
        if (l < reach && Math.abs(wrapA(yawOf(dx, dz) - m.yaw)) < 0.42 && R.w.ray(m.x, m.y + 1.2, m.z, r.x, r.y + 0.9, r.z, SHOT).t >= 0.97) { R.hurtRaider(r, 30 * dt, m.id, 'flame', true); r.burnT = Math.max(r.burnT, 2.2); }
      }
      m.shots -= dt * 10;
      if (m.shots <= 0) { m.shots = 3; const l = R.rng.range(3, reach), k = m.yaw + R.rng.range(-0.3, 0.3), h = R.w.ray(m.x, m.y + 1, m.z, m.x + Math.sin(k) * l, m.y + 0.8, m.z + Math.cos(k) * l, SHOT); R.addFire(h.x, h.z, 1.1, 5, m.id); }
      return;
    }
    if (d < 6.2 && off < 0.35 && T.seen && m.cd <= 0) { m.mode = 'flame'; m.mt = 3; m.shots = 4; R.ev('flame', m.x, m.y, m.z, { id: m.id }); R.noise(m.x, m.z, 26, 'machine', m.id); return; }
    // flush out hiding places
    if (!T.seen && d < 5.5 && m.cd <= 0 && off < 0.35) { m.mode = 'flame'; m.mt = 1.6; m.shots = 1; R.ev('flame', m.x, m.y, m.z, { id: m.id }); return; }
    if (d > 4.2 || !T.seen) goTo(R, m, T.x, T.z, m.def.speed, dt); else { m.yaw = turnTo(m.yaw, a, m.def.turn * dt); m.vx = damp(m.vx, 0, 6, dt); m.vz = damp(m.vz, 0, 6, dt); }
  },
  steiger(R, m, dt, q, T) {
    const legs = m.parts.filter((p) => p.d.id.startsWith('knee') && p.broken).length, blind = m.parts[1].broken;
    const sp = m.def.speed * (legs ? 0.62 : 1);
    if (m.mode === 'stomp') {
      m.vx = m.vz = 0;
      if (m.mt <= 0) { m.mode = ''; m.cd2 = 3; R.ev('stomp', m.x, m.y, m.z, { r: 4.6 }); R.noise(m.x, m.z, 30, 'machine', m.id); for (const r of R.raiders) { const d = Math.hypot(r.x - m.x, r.z - m.z); if (!r.dead && !r.gone && d < 4.6 && r.rollT <= 0) { R.hurtRaider(r, 46, m.id, 'stomp'); r.vx += ((r.x - m.x) / (d || 1)) * 10; r.vz += ((r.z - m.z) / (d || 1)) * 10; r.slowT = 0.7; } } }
      return;
    }
    if (calm(R, m, dt)) return;
    if (!q || !T) return;
    const d = Math.hypot(T.x - m.x, T.z - m.z), a = yawOf(T.x - m.x, T.z - m.z);
    if (d < 4 && m.cd2 < 2) { m.mode = 'stomp'; m.mt = 0.8 * tell(R, m); R.ev('windup', m.x, m.y + 2, m.z, { id: m.id, type: m.type }); return; }
    if (m.mode === 'mortar') {
      if (m.mt <= 0) {
        m.mt = 0.35; m.shots--;
        const p = m.parts[2], e = blind ? 6 : 2.2, x = T.x + q.vx * (T.seen ? 0.7 : 0) + R.rng.range(-e, e), z = T.z + q.vz * (T.seen ? 0.7 : 0) + R.rng.range(-e, e);
        R.shells.push({ x, y: R.w.h(x, z), z, t: 0, dur: 1.7, r: 3.4, dmg: 55, owner: m.id, sx: p.x, sy: p.y + 0.5, sz: p.z });
        R.ev('mortar', p.x, p.y + 0.5, p.z, { id: m.id }); R.noise(m.x, m.z, 36, 'machine', m.id);
        if (m.shots <= 0) { m.mode = ''; m.open = 4.5; m.cd2 = R.rng.range(8, 11); m.cd = 1.8; R.ev('vent', p.x, p.y, p.z, { id: m.id }); }
      }
      return;
    }
    if (m.mode === 'guns') {
      m.yaw = turnTo(m.yaw, a, 0.8 * dt);
      if (m.mt <= 0) {
        m.mt = 0.085; m.shots--;
        const c = Math.cos(m.yaw), s = Math.sin(m.yaw), side = m.shots % 2 ? 0.75 : -0.75, x = m.x + side * c + 1.5 * s, z = m.z - side * s + 1.5 * c;
        const e = blind ? 0.3 : 0.055;
        shootAt(R, m, x, m.y + 2.7, z, m.aim.x, m.aim.y, m.aim.z, 12, e, 38);
        m.aim.x = damp(m.aim.x, q.x, 2.2, 0.085); m.aim.z = damp(m.aim.z, q.z, 2.2, 0.085);
        if (m.shots <= 0) { m.mode = ''; m.cd = R.rng.range(1.7, 2.5) * tell(R, m); }
      }
      return;
    }
    if (m.mode === 'aim') { m.yaw = turnTo(m.yaw, a, m.def.turn * dt); m.aim.x = damp(m.aim.x, q.x, 4, dt); m.aim.z = damp(m.aim.z, q.z, 4, dt); m.aim.y = q.y + q.height * 0.55; if (m.mt <= 0) { m.mode = 'guns'; m.shots = 14; } return; }
    if (m.cd2 <= 0 && d > 5 && d < 26 && (!T.seen || R.rng.chance(0.01) || q.crouch)) { m.mode = 'mortar'; m.mt = 0.5; m.shots = 4; m.vx = m.vz = 0; return; }
    if (m.cd <= 0 && T.seen && d < 19 && Math.abs(wrapA(a - m.yaw)) < 0.6) { m.mode = 'aim'; m.mt = 0.8 * tell(R, m); m.aim = { x: q.x, y: q.y + 1, z: q.z }; R.ev('windup', m.x, m.y + 2, m.z, { id: m.id, type: m.type }); return; }
    if (d > 9 || !T.seen) goTo(R, m, T.x, T.z, sp, dt); else { m.yaw = turnTo(m.yaw, a, m.def.turn * dt); const b = a + (Math.PI / 2) * m.orbit; m.vx = damp(m.vx, Math.sin(b) * sp * 0.5, 3, dt); m.vz = damp(m.vz, Math.cos(b) * sp * 0.5, 3, dt); if (walk(R, m, dt)) m.orbit *= -1; }
  },
  ober() {},
};

/** The Overman walks over everything, searches with one light, and punishes whoever it catches. */
function stepGiant(R: Raid, m: Machine, dt: number) {
  const G = R.map.giant;
  const g = R.w.h(m.x, m.z), t = R.time;
  m.y = damp(m.y, g + m.def.fly!, 0.8, dt);
  // who stands in the light?
  let best: Raider | null = null;
  for (const q of R.raiders) {
    if (q.dead || q.gone) continue;
    const l = Math.hypot(q.x - m.aim.x, q.z - m.aim.z), k = track(m, q.id);
    const safe = q.indoors >= 0 || (q.inBush && q.crouch && t - q.lastShot > 2);
    k.seen = !safe && l < (m.alert === 2 ? 6 : 4.8) && R.seesRaider(m.x, m.y, m.z, q);
    k.aw = clamp(k.aw + (k.seen ? 1.1 : -0.3) * dt, 0, 1.2);
    if (k.seen) { k.x = q.x; k.z = q.z; k.t = t; }
    if (k.aw >= 1 && (!best || q.id === m.target)) best = q;
  }
  if (best && m.alert < 2) { m.alert = 2; m.target = best.id; m.state = 'combat'; m.cd = 1.6; R.ev('horn', m.x, m.y, m.z, { id: m.id, who: best.id }); alarm(R, m, m.tracks.get(best.id)!, 45); }
  const T = m.tracks.get(m.target), q = R.raider(m.target);
  let sp = m.def.speed * (m.alert === 2 ? 0.55 : 1);
  if (m.alert === 2 && T && q) {
    const lost = q.dead || q.gone || t - T.t > 5;
    if (m.mode === 'beam') {
      sp = 0;
      // slower than a sprint, faster than a walk
      const d = Math.hypot(q.x - m.aim.x, q.z - m.aim.z), v = Math.min(d, 4.9 * dt);
      if (!lost || d > 0.5) { m.aim.x += ((q.x - m.aim.x) / (d || 1)) * v; m.aim.z += ((q.z - m.aim.z) / (d || 1)) * v; }
      const h = R.w.ray(m.x, m.y - 1, m.z, m.aim.x, R.w.h(m.aim.x, m.aim.z) + 0.1, m.aim.z, SHOT);
      m.dir = { x: h.x, z: h.z }; m.pitch = h.y;
      for (const r of R.raiders) if (!r.dead && !r.gone && r.indoors < 0 && Math.hypot(r.x - h.x, r.z - h.z) < 1.3) { R.hurtRaider(r, 65 * dt, m.id, 'beam', true); r.burnT = 1; }
      m.shots -= dt; if (m.shots <= 0) { m.shots = 0.3; R.addFire(h.x, h.z, 0.9, 5, m.id); R.noise(h.x, h.z, 26, 'machine', m.id); }
      if (m.mt <= 0) { m.mode = ''; m.open = 7; m.cd = 9; R.ev('vent', m.x, g + 2.6, m.z, { id: m.id, big: true }); }
    } else {
      m.aim.x = damp(m.aim.x, T.x, 1.7, dt); m.aim.z = damp(m.aim.z, T.z, 1.7, dt);
      if (m.cd <= 0 && T.seen) { m.mode = 'beam'; m.mt = 4.2; m.shots = 0; m.aim.x += R.rng.range(-3, 3); m.aim.z += R.rng.range(-3, 3); R.ev('beam', m.x, m.y, m.z, { id: m.id }); }
      if (lost) { m.alert = 1; m.state = 'search'; m.stT = 0; m.mode = ''; T.aw = 0.3; R.ev('lost', m.x, m.y, m.z, { id: m.id, type: m.type }); }
    }
    if (m.open > 0) sp *= 0.3;
    const a = yawOf(T.x - m.x, T.z - m.z), d = Math.hypot(T.x - m.x, T.z - m.z);
    m.yaw = turnTo(m.yaw, a, m.def.turn * dt);
    if (d < 11) sp *= 0.15;
    m.vx = damp(m.vx, Math.sin(m.yaw) * sp, 1, dt); m.vz = damp(m.vz, Math.cos(m.yaw) * sp, 1, dt);
  } else {
    const n = G[m.giantI], d = Math.hypot(n.x - m.x, n.z - m.z), sweep = t * 0.55 + m.seed * 9;
    if (d < 4) m.giantI = (m.giantI + (R.rng.chance(0.75) ? 1 : G.length - 1)) % G.length;
    m.yaw = turnTo(m.yaw, yawOf(n.x - m.x, n.z - m.z), m.def.turn * 0.6 * dt);
    m.vx = damp(m.vx, Math.sin(m.yaw) * sp, 1, dt); m.vz = damp(m.vz, Math.cos(m.yaw) * sp, 1, dt);
    const r = 9 + Math.sin(sweep * 0.63) * 5, a = m.yaw + Math.sin(sweep) * 1.2;
    m.aim.x = damp(m.aim.x, m.x + Math.sin(a) * r, 1.4, dt); m.aim.z = damp(m.aim.z, m.z + Math.cos(a) * r, 1.4, dt);
    if (m.alert === 1 && m.stT > 9) { m.alert = 0; m.state = 'patrol'; }
    // shots pull the light over
    if (m.state === 'look' && m.goal) { m.aim.x = damp(m.aim.x, clamp(m.goal.x, m.x - 26, m.x + 26), 1.6, dt); m.aim.z = damp(m.aim.z, clamp(m.goal.z, m.z - 26, m.z + 26), 1.6, dt); if (m.stT > 7) { m.state = 'patrol'; m.goal = null; m.alert = 0; } }
  }
  m.aim.y = R.w.h(m.aim.x, m.aim.z);
  m.x += m.vx * dt; m.z += m.vz * dt;
}
