import { expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { AI_KITS } from '../src/data/kits';
import { Raid } from '../src/sim/raid';

const raid = (seed: number, easy = false) => new Raid({ map: 'restloch', cond: 'klar', seed, kit: AI_KITS(new Rng(seed), 'profi', 1), rep: 0, canary: 1, easy });

it('reloads an empty magazine while the fire stick stays down', () => {
  const R = raid(3), p = R.player; R.machines.length = 0; for (const q of R.raiders) if (!q.isPlayer) q.gone = true;
  p.weapon!.mag = 1; let full = false;
  for (let i = 0; i < 30 * 8 && !full; i++) { R.step(1 / 30, { mx: 0, mz: 0, sprint: false, crouch: false, aim: 0, fire: true }); R.events.length = 0; full = p.weapon!.mag! > 2; }
  expect(full).toBe(true);
});
it('starts away from machines, lifts and other raiders', () => {
  for (let s = 1; s <= 12; s++) {
    const R = raid(s), p = R.player, d = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z);
    expect(Math.min(...R.machines.map(d))).toBeGreaterThan(18); expect(Math.min(...R.exits.map((e) => d(e.spot)))).toBeGreaterThan(30);
    expect(Math.min(...R.raiders.filter((q) => !q.isPlayer).map(d))).toBeGreaterThan(40);
  }
});
