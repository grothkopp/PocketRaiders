import { clamp01, lerp, smooth } from '../core/math';
import type { MapId } from './mapgen';
import type { Raid } from './raid';

/** The one thing per map that happens to everybody at once. */
export interface Scene { kind: 'digger' | 'tide' | 'power'; state: 'wait' | 'soon' | 'on' | 'done'; at: number; len: number; t: number; /** strength, 0 to 1 */ k: number; pulse: number }
/** Crows on the ground. They fly up when somebody comes too close, and everybody can see where. */
export interface Flock { x: number; y: number; z: number; n: number; seed: number; up: boolean; t: number; fx: number; fz: number }
export interface Found { id: string; x: number; y: number; z: number; yaw: number }

const KIND: Record<MapId, Scene['kind']> = { restloch: 'digger', ebbe: 'tide', siedlung: 'power' };
/** The square with the loudspeaker. */
export const SPEAKER = { x: -30, z: -18.4 };
const DRY = -7.2, FLOOD = -3.3;

export function setup(R: Raid, letters: string[]) {
  const D = R.duration, r = R.rng, k = KIND[R.o.map];
  R.scene = { kind: k, state: 'wait', at: D * (k === 'tide' ? r.range(0.4, 0.52) : r.range(0.17, 0.33)), len: k === 'tide' ? 1e9 : k === 'digger' ? 75 : 80, t: 0, k: 0, pulse: 0 };
  R.w.tide = DRY;
  for (let i = 0; i < 60 && R.flocks.length < 8; i++) {
    const x = r.range(-88, 88), z = r.range(-88, 88), f = R.w.nearestFree(x, z, 1);
    if (!f || R.inside(f.x, f.z) >= 0 || R.w.waterDepth(f.x, f.z) > 0 || Math.hypot(f.x - R.player.x, f.z - R.player.z) < 18 || R.flocks.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < 30)) continue;
    R.flocks.push({ x: f.x, z: f.z, y: R.w.h(f.x, f.z), n: r.int(6, 11), seed: r.int(1, 1e6), up: false, t: 0, fx: 0, fz: 1 });
  }
  // letters lie near things worth searching, never next to each other
  const spots = r.shuffle(R.map.loot.map((l) => ({ x: l.x, z: l.z })));
  for (const id of letters) {
    for (const s of spots) {
      const a = r.range(0, 6.28), f = R.w.nearestFree(s.x + Math.sin(a) * 2.6, s.z + Math.cos(a) * 2.6, 1);
      if (!f || Math.hypot(f.x - s.x, f.z - s.z) < 2 || Math.hypot(f.x - R.player.x, f.z - R.player.z) < 25 || R.letters.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < 40) || R.boxes.some((b) => Math.hypot(b.x - f.x, b.z - f.z) < 1.9)) continue;
      R.letters.push({ id, x: f.x, z: f.z, y: R.w.h(f.x, f.z), yaw: r.range(-0.6, 0.6) }); break;
    }
  }
}

export function stepHappenings(R: Raid, dt: number) {
  const s = R.scene, t = R.time;
  if (s.state === 'wait' && t > s.at - 9) { s.state = 'soon'; R.ev('scene', 0, 0, 0, { kind: s.kind, phase: 'soon' }); }
  if (s.state === 'soon' && t > s.at) { s.state = 'on'; R.ev('scene', 0, 0, 0, { kind: s.kind, phase: 'on' }); }
  if (s.state === 'on') {
    s.t += dt; s.k = s.kind === 'tide' ? smooth(0, 95, s.t) : Math.min(1, s.t / 5) * clamp01((s.len - s.t) / 5);
    if (s.kind === 'tide') {
      R.w.tide = lerp(DRY, FLOOD, s.k); s.pulse -= dt;
      if (s.k < 1 && s.pulse <= 0) { s.pulse = 6; R.w.flood(); for (const e of R.exits) if (R.w.waterDepth(e.spot.x, e.spot.z) > 0.8) e.closeAt = Math.min(e.closeAt, R.time); }
    }
    if (s.kind === 'power') { s.pulse -= dt; if (s.pulse <= 0) { s.pulse = 9; for (const m of R.machines) { if (m.dead || m.alert === 2 || m.type === 'ober' || m.type === 'posten' || m.type === 'assel') continue; if (Math.hypot(m.x - SPEAKER.x, m.z - SPEAKER.z) > 14) R.lure(m, SPEAKER.x, SPEAKER.z); } } }
    if (s.t > s.len) { s.state = 'done'; s.k = 0; R.ev('scene', 0, 0, 0, { kind: s.kind, phase: 'off' }); }
  }
  for (const f of R.flocks) {
    f.t += dt;
    if (f.up) { if (f.t > 70 && R.raiders.every((q) => q.dead || q.gone || Math.hypot(q.x - f.x, q.z - f.z) > 30)) { f.up = false; f.t = 0; } continue; }
    for (const q of R.raiders) {
      if (q.dead || q.gone) continue; const d = Math.hypot(q.x - f.x, q.z - f.z);
      if (d < (q.speed < 0.3 ? 2 : q.crouch ? 3 : q.sprinting ? 11 : 7.5) || (d < 26 && t - q.lastShot < 0.2)) { scare(R, f, q.x, q.z, q.id); break; }
    }
    if (!f.up) for (const m of R.machines) if (!m.dead && m.state !== 'dormant' && m.type !== 'melder' && Math.hypot(m.x - f.x, m.z - f.z) < 6 + m.def.r) { scare(R, f, m.x, m.z, m.id); break; }
  }
}
function scare(R: Raid, f: Flock, x: number, z: number, by: number) {
  const d = Math.hypot(f.x - x, f.z - z) || 1; f.up = true; f.t = 0; f.fx = (f.x - x) / d; f.fz = (f.z - z) / d;
  R.ev('crows', f.x, f.y, f.z, { by }); if (R.raider(by)) R.noise(f.x, f.z, 27, 'crows', by);
}
/** Under the noise of the excavator nobody hears footsteps. */
export const drowned = (R: Raid, kind: string) => (R.scene.kind === 'digger' && kind !== 'boom' && kind !== 'bell' && kind !== 'lure' ? 1 - 0.75 * R.scene.k : 1);
/** The lamps of the estate reach everyone who is not under a roof. */
export const floodlit = (R: Raid) => (R.scene.kind === 'power' ? R.scene.k * 0.75 : 0);

