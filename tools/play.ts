import { Rng } from '../src/core/math';
import { AI_KITS } from '../src/data/kits';
import { Brain, type Temper } from '../src/sim/brain';
import { Raid, type CondId } from '../src/sim/raid';
import type { MapId } from '../src/sim/mapgen';

/** Plays a whole raid with a computer raider in the player's seat. */
export function play(map: MapId, seed: number, temper: Temper, cond: CondId = 'klar', easy = false) {
  const rng = new Rng(seed), R = new Raid({ map, cond, seed, kit: AI_KITS(rng, temper, 1), rep: 0, canary: 1, easy });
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
