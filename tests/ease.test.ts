import { describe, expect, it } from 'vitest';
import { EASE, type Ease } from '../src/data/ease';
import { item } from '../src/data/items';
import { rollLoot } from '../src/data/loot';
import { Rng } from '../src/core/math';
import { copyKit, depart, easeOf, fresh, settle } from '../src/meta/save';
import { count, mk, put } from '../src/sim/inv';
import { Raid } from '../src/sim/raid';
import { IDLE, type Cmd } from '../src/sim/raider';
import { playClumsy } from '../tools/play';

const raid = (ease: Ease, seed = 4) => { const s = fresh(), R = new Raid({ map: 'restloch', cond: 'klar', seed, kit: depart(s, false), rep: 0, canary: 1, ease }); R.machines.length = 0; for (const q of R.raiders) if (!q.isPlayer) q.gone = true; return { s, R, p: R.player }; };
const run = (R: Raid, sec: number, cmd: Partial<Cmd> | ((t: number) => Partial<Cmd>) = {}) => { for (let i = 0; i < sec * 30 && !R.end; i++) R.step(1 / 30, { ...IDLE, ...(typeof cmd === 'function' ? cmd(i / 30) : cmd) }); };
/** Puts a pillbug next to the player and waits until it hangs on. */
const latched = (ease: Ease) => { const { R, p } = raid(ease), m = R.addMachine('assel', p.x + 2, p.z, 2); for (let i = 0; i < 300 && !p.latched; i++) R.step(1 / 30, IDLE); expect(p.latched).toBe(m); return { R, p, m }; };

describe('a pillbug on the back', () => {
  it.each([0, 1, 2] as Ease[])('comes off with the button, even without breath (ease %i)', (e) => {
    const { R, p, m } = latched(e); p.stam = 0; expect(R.prompt(p)?.kind).toBe('shake'); R.step(1 / 30, { ...IDLE, interact: true });
    expect(p.latched).toBeNull(); expect(m.mode).toBe('flip'); expect(m.open).toBeGreaterThan(2); expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeGreaterThan(0.8);
  });
  it('comes off with a roll or by shaking the stick', () => {
    const a = latched(0); a.p.stam = 0; a.R.step(1 / 30, { ...IDLE, roll: true }); expect(a.p.latched).toBeNull();
    const b = latched(0); run(b.R, 1, (t) => ({ mx: Math.floor(t * 6) % 2 ? 1 : -1 })); expect(b.p.latched).toBeNull();
  });
  it('lets go by itself outside of the hard shift, and does not kill', () => { const { R, p } = latched(1); let t = 0; while (p.latched && t < 10) { run(R, 0.1); t += 0.1; } expect(t).toBeLessThan(EASE[1].hold + 0.3); expect(p.hp + p.shield).toBeGreaterThan(70); });
});
describe('second chances', () => {
  it('health returns after a calm moment, but not on the hard shift', () => { for (const e of [0, 1] as Ease[]) { const { R, p } = raid(e); p.hp = 40; p.lastHurt = R.time; run(R, 5); expect(p.hp).toBe(40); run(R, 6); if (e) expect(p.hp).toBeGreaterThan(55); else expect(p.hp).toBe(40); } });
  it('one blow never takes a healthy player down', () => { const { R, p } = raid(1); p.shield = 0; p.hp = 30; R.hurtRaider(p, 500, 0, 'boom'); expect(p.downed).toBe(false); expect(p.hp).toBeGreaterThan(0); });
  it('gets up alone once', () => {
    const { R, p } = raid(1); const drop = () => { p.shield = 0; p.hp = 5; p.guard = -1; R.hurtRaider(p, 60, 0, 'boom'); expect(p.downed).toBe(true); };
    drop(); expect(R.prompt(p)?.kind).toBe('up'); R.step(1 / 30, { ...IDLE, interact: true }); run(R, 2.2); expect(p.downed).toBe(false); expect(p.hp).toBeGreaterThan(50); drop(); expect(R.prompt(p)).toBeNull();
  });
});
describe('coming home without luck', () => {
  it('keeps what was worn, loses what was found, pays for the work', () => {
    const { s, R, p } = raid(1), worn = copyKit(s.kit), marks = s.marks; p.kit.weapons[1] = mk('kardan'); put(p.kit.bag, mk('uhr')); p.looted = 5; p.kills.nieter = 1; R.end = { how: 'dead', by: '@walze', where: '' };
    const r = settle(s, R, false, { visited: new Set(['a']), shots: 0, carried: 0 }); expect(s.kit.weapons.map((w) => w?.id ?? null)).toEqual(worn.weapons.map((w) => w?.id ?? null)); expect(s.kit.shield?.id).toBe('schild1'); expect(count(s.kit.bag, 'm_leicht')).toBeGreaterThan(40); expect(count(s.kit.bag, 'uhr')).toBe(0);
    expect(r.lost.map((q) => q.id)).toEqual(expect.arrayContaining(['kardan', 'uhr'])); expect(r.pay).toBe(30 + 55 + 8); expect(s.marks).toBe(marks + r.pay);
  });
  it('makes the next raid quieter after two losses, and hard only on request', () => { const s = fresh(); expect(easeOf(s)).toBe(2); s.exits = 5; expect(easeOf(s)).toBe(1); s.fails = 2; expect(easeOf(s)).toBe(2); s.set.hard = true; expect(easeOf(s)).toBe(0); });
});
it('finished weapons turn up, always with rounds', () => {
  const r = new Rng(3); let guns = 0; for (let i = 0; i < 200; i++) { const l = rollLoot('waffen', 1, 1, r), g = l.find((q) => item(q.id).w); expect(g).toBeTruthy(); expect(l.some((q) => q.id === item(g!.id).w!.ammo)).toBe(true); } for (let i = 0; i < 1000; i++) if (rollLoot('kiste', 1, 1, r).some((q) => item(q.id).w)) guns++; expect(guns).toBeGreaterThan(60); expect(guns).toBeLessThan(260);
  for (let s = 1; s < 8; s++) { const { R, p } = raid(1, s); expect(R.boxes.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 45 && b.items.some((q) => q && item(q.id).w))).toBe(true); }
});
it('somebody clumsy comes home more often than not', () => { let home = 0; for (let s = 1; s <= 6; s++) if (playClumsy('restloch', s, { ease: 1 }).R.end?.how === 'lift') home++; expect(home).toBeGreaterThanOrEqual(4); }, 60000);
