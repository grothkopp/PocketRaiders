import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { AI_KITS } from '../src/data/kits';
import { LETTERS } from '../src/data/letters';
import { fresh, knowsAll, lettersFor, parse } from '../src/meta/save';
import type { MapId } from '../src/sim/mapgen';
import { Raid } from '../src/sim/raid';
import type { Cmd } from '../src/sim/raider';

const still: Cmd = { mx: 0, mz: 0, sprint: false, crouch: false, aim: 0, fire: false };
/** A raid without anybody else, so that only the place itself acts. */
const alone = (map: MapId, seed: number, more: Partial<ConstructorParameters<typeof Raid>[0]> = {}) => { const R = new Raid({ map, cond: 'klar', seed, kit: AI_KITS(new Rng(seed), 'profi', 1), rep: 0, canary: 1, ...more }); R.machines.length = 0; for (const q of R.raiders) if (!q.isPlayer) q.gone = true; return R; };
const run = (R: Raid, sec: number, cmd: Cmd = still) => { const seen: any[] = []; for (let i = 0; i < sec * 20; i++) { R.step(1 / 20, cmd); seen.push(...R.events); R.events.length = 0; } return seen; };

describe('the big event of a map', () => {
  it('warns, runs and ends', () => {
    for (const map of ['restloch', 'siedlung'] as const) {
      const R = alone(map, 4); R.time = R.scene.at - 12; const ph = run(R, R.scene.len + 20).filter((e) => e.t === 'scene').map((e) => e.phase);
      expect(ph).toEqual(['soon', 'on', 'off']); expect(R.scene.k).toBe(0);
    }
  });
  it('makes deep water cold but never deadly', () => {
    const R = alone('ebbe', 4), p = R.player; R.w.tide = -3.3; let deep: [number, number] | null = null; for (let x = -80; x <= 80 && !deep; x += 4) for (let z = -80; z <= 80; z += 4) if (R.w.waterDepth(x, z) > 1.5 && R.w.walkable(x, z, 3)) { deep = [x, z]; break; }
    [p.x, p.z] = deep!; p.y = R.w.h(p.x, p.z); const hp = p.hp, ev = run(R, 60); expect(ev.filter((e) => e.t === 'cold').length).toBe(1); expect(p.hp).toBeLessThan(hp - 20); expect(p.hp).toBeGreaterThan(10);
  });
  it('brings the sea back and leaves the lifts reachable', () => {
    const R = alone('ebbe', 4), dry = R.w.tide; R.time = R.scene.at - 1; run(R, 110);
    expect(R.w.tide).toBeGreaterThan(dry + 3); let wet = 0; for (let x = -90; x <= 90; x += 6) for (let z = -90; z <= 90; z += 6) if (R.w.waterDepth(x, z) > 0.1) wet++;
    expect(wet).toBeGreaterThan(60); const open = R.exits.filter((e) => !e.spot.hatch && e.state !== 'closed'); expect(open.length).toBeGreaterThan(1); for (const e of open) expect(R.w.waterDepth(e.spot.x, e.spot.z)).toBeLessThan(0.9);
  });
});
it('crows go up for someone walking, not for someone sneaking', () => {
  for (const crouch of [true, false]) {
    const R = alone('restloch', 7), f = R.flocks[0], p = R.player; R.flocks = [f]; const a = R.w.nearestFree(f.x + 5.5, f.z, 0.5)!; p.x = a.x; p.z = a.z; p.y = R.w.h(a.x, a.z);
    const up = run(R, 0.5, { ...still, mx: 0, mz: 1, crouch }).some((e) => e.t === 'crows'); expect(up).toBe(!crouch);
  }
});
describe('letters', () => {
  it('exist in both languages and lie on every map', () => {
    for (const l of LETTERS) { expect(l.text[0].length).toBeGreaterThan(40); expect(l.text[1].length).toBeGreaterThan(40); }
    for (const map of ['restloch', 'ebbe', 'siedlung'] as const) for (let s = 1; s < 6; s++) { const ids = lettersFor(fresh(), map, new Rng(s)); expect(ids.length).toBe(2); expect(alone(map, s, { letters: ids }).letters.length).toBe(2); }
  });
  it('can be picked up and are never handed out twice', () => {
    const R = alone('restloch', 5, { letters: ['r1', 'r2'] }), l = R.letters[0], p = R.player; p.x = l.x; p.z = l.z + 0.6; p.y = l.y; p.yaw = Math.PI;
    run(R, 0.1); expect(R.prompt(p)?.kind).toBe('letter'); R.startInteract(p); const got = run(R, 1).find((e) => e.t === 'letter'); expect(got?.letter).toBe(l.id); expect(R.letters.length).toBe(1);
    const s = fresh(); s.letters = ['r1', 'r2', 'r3']; expect(lettersFor(s, 'restloch', new Rng(1))).toEqual(['r4']); expect(parse(JSON.stringify({ ...s, letters: ['r1', 'nope'] }))!.letters).toEqual(['r1']);
    s.letters = LETTERS.map((q) => q.id); expect(knowsAll(s)).toBe(true);
  });
  it('teach the one sentence that stops the Overman', () => {
    for (const knows of [false, true]) {
      const R = new Raid({ map: 'siedlung', cond: 'klar', seed: 3, kit: AI_KITS(new Rng(3), 'profi', 1), rep: 0, canary: 1, knows }), m = R.addGiant(); R.machines = [m]; for (const q of R.raiders) if (!q.isPlayer) q.gone = true;
      const p = R.player; m.aim = { x: p.x, z: p.z } as typeof m.aim; R.step(1 / 30, { ...still, emote: 'schicht' }); expect(m.dead).toBe(knows);
    }
  });
});
