import { describe, expect, it } from 'vitest';
import { ITEMS, item } from '../src/data/items';
import { RECIPES } from '../src/data/recipes';
import { QUESTS } from '../src/meta/quests';
import { addMod, buy, canPay, claim, copyKit, craft, depart, dropMod, fresh, have, openQuests, parse, questDone, settle, shopList, stow, upWeapon, upgrade } from '../src/meta/save';
import { outfit, takeOff, wear } from '../src/sim/gear';
import { count, mk, put } from '../src/sim/inv';
import { Raid } from '../src/sim/raid';

const raid = (s: ReturnType<typeof fresh>, loan = false) => new Raid({ map: 'restloch', cond: 'klar', seed: 5, kit: depart(s, loan), rep: 0, canary: 1, raiders: 0 });
const trail = () => ({ visited: new Set<string>(), shots: 0, carried: 0 });

describe('save game', () => {
  it('survives a round trip', () => { const s = fresh(); s.marks = 77; expect(parse(JSON.stringify(s))).toEqual(s); });
  it('throws away nonsense instead of crashing', () => { for (const t of ['', 'null', '{', '{"v":9}', '[]']) expect(parse(t)).toBeNull(); const s = parse('{"v":1,"stash":[{"id":"gone","n":1},{"id":"schrott","n":3}],"marks":-4,"kit":{"weapons":[{"id":"x","n":1}]}}')!; expect(s.marks).toBe(0); expect(count(s.stash, 'schrott')).toBe(3); expect(s.kit.weapons).toEqual([null, null]); });
  it('returns the gear when the browser was closed during a raid', () => { const s = fresh(), before = copyKit(s.kit); const k = depart(s, false); k.weapons[0] = null; s.kit = k; expect(parse(JSON.stringify(s))!.kit).toEqual(before); });
});
describe('level 4', () => {
  it('only knows items that exist', () => { for (const r of RECIPES) for (const id of [r.out, ...Object.keys(r.cost)]) expect(ITEMS[id], id).toBeTruthy(); for (const q of QUESTS) { for (const [id] of q.items ?? []) expect(ITEMS[id], id).toBeTruthy(); for (const a of q.after ?? []) expect(QUESTS.some((o) => o.id === a)).toBe(true); if (q.goal.k === 'bring') expect(ITEMS[q.goal.id]).toBeTruthy(); } });
  it('crafts from locker and bag together', () => { const s = fresh(), r = RECIPES.find((q) => q.out === 'verband')!; s.stash.fill(null); s.kit.bag.fill(null); put(s.stash, mk('stoff', 2)); expect(craft(s, r)).toBe('cost'); put(s.kit.bag, mk('stoff', 1)); expect(craft(s, r)).toBe('ok'); expect(have(s, 'stoff')).toBe(0); expect(have(s, 'verband')).toBe(2); });
  it('charges nothing when there is no room', () => { const s = fresh(), r = RECIPES.find((q) => q.out === 'spatz')!; for (const a of [s.stash, s.kit.bag]) for (let i = 0; i < a.length; i++) a[i] = mk('schrott', 20); s.stash[0] = mk('blech', 5); const b = JSON.stringify([s.stash, s.kit]); expect(craft(s, r)).toBe('room'); expect(JSON.stringify([s.stash, s.kit])).toBe(b); });
  it('builds upgrades, attachments and weapon levels', () => { const s = fresh(); s.marks = 9999; for (let i = 0; i < 3; i++) for (const id of ['schrott', 'blech', 'getriebe', 'stoff', 'draht']) stow(s, mk(id, item(id).stack)); expect(upgrade(s, 'spind')).toBe('ok'); expect(s.stash.length).toBe(64); expect(upgrade(s, 'tasche')).toBe('ok'); expect(s.kit.pocket.length).toBe(2); expect(upgrade(s, 'werkbank')).toBe('ok'); const w = s.kit.weapons[0]!; expect(upWeapon(s, w)).toBe('ok'); expect(w.lvl).toBe(2); stow(s, mk('griff')); expect(addMod(s, w, 'griff')).toBe(true); expect(addMod(s, w, 'griff')).toBe(false); expect(dropMod(s, w, 'griff')).toBe(true); expect(have(s, 'griff')).toBe(1); });
  it('sells only what is on the shelf', () => { const s = fresh(); s.marks = 1e5; const e = shopList(s)[0]; for (let i = 0; i < e.left; i++) expect(buy(s, e.id)).toBe('ok'); expect(buy(s, e.id)).toBe('none'); });
  it('dresses and undresses without losing anything', () => { const s = fresh(), all = () => [...s.stash, ...s.kit.bag, ...s.kit.weapons, s.kit.shield, s.kit.pack, ...s.kit.pocket].reduce((a, q) => a + (q ? q.n : 0), 0), n = all(); outfit(s.kit, s.stash); expect(all()).toBe(n); expect(s.kit.weapons[1]?.id).toBe('spatz'); const w = takeOff(s.kit, { in: 'w0' })!; for (const o of wear(s.kit, w)) stow(s, o); expect(all()).toBe(n); });
});
describe('after a raid', () => {
  it('keeps loot and stores material when the lift is reached', () => { const s = fresh(), R = raid(s); put(R.player.kit.bag, mk('uhr')); put(R.player.kit.bag, mk('blech', 4)); R.end = { how: 'lift', by: '', where: 'Schacht Anna' }; const b = count(s.stash, 'blech'), r = settle(s, R, false, trail()); expect(r.got.map((q) => q.id).sort()).toEqual(['blech', 'uhr']); expect(count(s.stash, 'blech')).toBe(b + 4); expect(count(s.stash, 'uhr')).toBe(1); expect(s.kit.weapons[0]?.id).toBe('ratsche'); expect(questDone(s, QUESTS[0])).toBe(true); });
  it('loses everything but the inside pocket when dead', () => { const s = fresh(); s.kit.pocket[0] = mk('uhr'); const R = raid(s); R.end = { how: 'dead', by: '@walze', where: '' }; const r = settle(s, R, false, trail()); expect(s.kit.weapons).toEqual([null, null]); expect(s.kit.bag.every((q) => !q)).toBe(true); expect(s.kit.pocket[0]?.id).toBe('uhr'); expect(r.lost.length).toBeGreaterThan(3); });
  it('keeps the own gear at home with a loan kit', () => { const s = fresh(), before = copyKit(s.kit), R = raid(s, true); R.end = { how: 'dead', by: 'Jupp', where: '' }; const r = settle(s, R, true, trail()); expect(s.kit).toEqual(before); expect(r.lost).toEqual([]); });
  it('pays for a finished job once and opens the next', () => { const s = fresh(), R = raid(s); R.end = { how: 'lift', by: '', where: '' }; settle(s, R, false, trail()); const m = s.marks; expect(claim(s, QUESTS[0])).toBe('ok'); expect(s.marks).toBe(m + QUESTS[0].marks); expect(claim(s, QUESTS[0])).toBe('no'); expect(openQuests(s).some((q) => q.id === 'q3')).toBe(true); });
  it('has a job for every machine part it asks for', () => { expect(canPay(fresh(), { t_steiger: 1 })).toBe(false); });
});
