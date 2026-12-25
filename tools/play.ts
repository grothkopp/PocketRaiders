import { Rng } from '../src/core/math';
import type { Ease } from '../src/data/ease';
import { AI_KITS } from '../src/data/kits';
import { Brain, type Temper } from '../src/sim/brain';
import { item } from '../src/data/items';
import { copyKit, fresh } from '../src/meta/save';
import { IDLE, type Cmd } from '../src/sim/raider';
import { Raid, type CondId, type RaidOpts } from '../src/sim/raid';
import type { MapId } from '../src/sim/mapgen';

/** Plays a whole raid with a computer raider in the player's seat. */
export function play(map: MapId, seed: number, temper: Temper, cond: CondId = 'klar', ease: Ease = 0) {
  const rng = new Rng(seed), R = new Raid({ map, cond, seed, kit: AI_KITS(rng, temper, 1), rep: 0, canary: 1, ease });
  const b = new Brain(R.player, temper, rng), ev: Record<string, number> = {}, by: Record<string, number> = {};
  const dt = 1 / 30, t0 = performance.now();
  let worst = 0;
  while (!R.end && R.time < 800) {
    const t = performance.now();
    R.step(dt, b.think(R, dt));
    worst = Math.max(worst, performance.now() - t);
    for (const e of R.events) {
      ev[e.t] = (ev[e.t] ?? 0) + 1;
      if (e.t === 'death') { const s = R.ent(e.by); const k = s ? (s.kind === 'machine' ? s.type : 'raider') : e.how; by[k] = (by[k] ?? 0) + 1; }
      if (e.t === 'gone') by.escaped = (by.escaped ?? 0) + 1;
      if (e.t === 'mdeath') by['x_' + e.type] = (by['x_' + e.type] ?? 0) + 1;
    }
    R.events.length = 0;
    for (const q of [...R.raiders, ...R.machines]) if (!Number.isFinite(q.x + q.y + q.z + q.hp + q.yaw)) throw new Error('NaN in ' + q.kind + ' ' + ('type' in q ? q.type : q.name));
  }
  return { R, ev, by, ms: (performance.now() - t0) / (R.time / dt), worst };
}

/**
 * Somebody on a phone, on the bus: reacts late, aims loosely, never rolls out of the way.
 * When a pillbug hangs on, the big button on the screen is pressed after a good second.
 */
export function playClumsy(map: MapId, seed: number, more: Partial<RaidOpts> = {}, late = 0.35, watch?: (R: Raid, b: Brain) => void) {
  const rng = new Rng(seed), R = new Raid({ map, cond: 'klar', seed, kit: copyKit(fresh().kit), rep: 0, canary: 1, ...more }), p = R.player;
  const b = new Brain(p, 'opportunist', rng), dt = 1 / 30, q: Cmd[] = [], n = Math.round(late / dt);
  let held = 0, latched = 0, kills = 0, guns = 0, downs = 0;
  while (!R.end && R.time < 800) {
    q.push(b.think(R, dt)); const old = q.length > n ? q.shift()! : IDLE, c = { ...(b.mode === 'fight' || b.mode === 'flee' ? old : q[q.length - 1] ?? old) }; // walking about is easy, reacting is not
    c.roll = false; if (c.aim !== null) { c.aim += Math.sin(R.time * 1.7) * 0.1 + Math.sin(R.time * 4.1) * 0.05; if (c.fire) { c.mx *= 0.5; c.mz *= 0.5; } }
    held = p.latched ? held + dt : 0; if (p.latched) latched += dt; if (held > 1.2) { c.interact = true; held = 0.8; }
    if (p.downed) c.interact = true;
    R.step(dt, c); watch?.(R, b);
    for (const e of R.events) { if (e.t === 'mdeath' && e.by === p.id) kills++; if (e.t === 'down' && e.id === p.id) downs++; if (e.t === 'reveal' && e.item && item(e.item).w) guns++; }
    R.events.length = 0;
  }
  return { R, latched, kills, guns, downs };
}
