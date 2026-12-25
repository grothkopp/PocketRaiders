import type { Rng } from '../core/math';
import { item, type Stack } from './items';
import { mk } from '../sim/inv';
import type { LootType } from '../sim/mapgen';

type T = readonly (readonly [string, number])[];
const MAT: T = [['schrott', 9], ['draht', 6], ['stoff', 7], ['chemie', 5], ['blech', 3], ['getriebe', 3], ['elektronik', 2]];
const TECH: T = [['elektronik', 8], ['draht', 6], ['akku', 4], ['optik', 3], ['m_zelle', 3], ['zellpack', 3], ['getriebe', 4], ['blitz', 1.5], ['visier', 0.5], ['schluessel', 0.7]];
const MED: T = [['verband', 9], ['chemie', 5], ['stoff', 5], ['kasten', 2.2], ['spritze', 2], ['zellpack', 3]];
const VAL: T = [['zwerg', 5], ['kassette', 8], ['thermos', 7], ['uhr', 2.4], ['foto', 8], ['krug', 6], ['modell', 1.7], ['platte', 4], ['kuckuck', 0.8], ['orden', 0.5]];
const AMMO: T = [['m_leicht', 10], ['m_schwer', 6], ['m_schrot', 6], ['m_bolzen', 3], ['m_zelle', 1.5]];
const GUN: T = [['spatz', 4], ['ratsche', 6], ['besen', 5], ['kardan', 3.6], ['nagler', 2.4], ['langholz', 1.2], ['umspanner', 0.8], ['hammer', 0.4]];
const GEAR: T = [['schild1', 5], ['schild2', 1.6], ['schild3', 0.35], ['sack1', 4], ['sack2', 2], ['sack3', 0.4], ['griff', 2.4], ['daempfer', 1.2], ['visier', 1.3], ['trommel', 1.3]];
const BANG: T = [['splitter', 6], ['rauch', 5], ['koeder', 6], ['blitz', 3], ['mine', 2], ['schluessel', 0.8]];

const AMT: Record<string, [number, number]> = {
  schrott: [2, 5], draht: [2, 4], stoff: [2, 4], chemie: [1, 4], blech: [1, 3], getriebe: [1, 2], elektronik: [1, 2],
  m_leicht: [10, 26], m_schwer: [6, 16], m_schrot: [4, 9], m_bolzen: [2, 5], m_zelle: [12, 30], verband: [1, 2],
};
const TAB: Record<LootType, readonly (readonly [T, number])[]> = {
  kiste: [[MAT, 6], [AMMO, 3], [BANG, 1.6], [VAL, 1], [GUN, 0.7], [GEAR, 0.5]], spind: [[GEAR, 1.8], [GUN, 0.8], [VAL, 3], [AMMO, 3], [MED, 2], [MAT, 3]],
  schrank: [[VAL, 5], [MAT, 4], [MED, 1.5]], medi: [[MED, 1]], waffen: [[AMMO, 5], [GUN, 3], [GEAR, 2], [BANG, 2]],
  koffer: [[VAL, 5], [MED, 2], [MAT, 2], [AMMO, 1], [GUN, 0.35]], auto: [[MAT, 5], [MED, 1.4], [VAL, 1.5], [BANG, 0.8], [GUN, 0.6]],
  technik: [[TECH, 1]], rucksack: [[MAT, 1]], wrack: [[TECH, 2], [MAT, 2]],
};

export function rollItem(tab: T, tier: number, rng: Rng): Stack {
  // Higher tiers make rare entries more likely
  const id = rng.weighted(tab.map(([i, w]) => [i, w * Math.pow(1.55, (tier - 1) * item(i).rar)] as const));
  const a = AMT[id];
  const s = mk(id, a ? rng.int(a[0], a[1]) : 1);
  if (item(id).w) {
    s.mag = rng.int(Math.ceil(item(id).w!.mag / 2), item(id).w!.mag);
    if (rng.chance(0.08 * tier)) s.lvl = 2;
    if (rng.chance(0.06 * tier)) s.mods = [rng.pick(['griff', 'visier', 'daempfer', 'trommel'])];
  }
  return s;
}
/** A finished weapon with some rounds that fit it. */
export function armed(tier: number, rng: Rng): Stack[] { const g = rollItem(GUN, tier, rng); return [rounds(g, rng), g]; }
const rounds = (g: Stack, rng: Rng) => { const w = item(g.id).w!, a = AMT[w.ammo]; return mk(w.ammo, Math.max(rng.int(a[0], a[1]), Math.min(w.mag, a[1]))); };
export function rollLoot(type: LootType, tier: number, rich: number, rng: Rng): Stack[] {
  const n = Math.max(1, Math.round((type === 'waffen' ? 2.6 : 2.2) + rng.range(-1, 1.2) + (tier - 1) * 0.5 + (rich - 1) * 1.5));
  const out: Stack[] = [];
  for (let i = 0; i < n; i++) out.push(rollItem(rng.weighted(TAB[type]), tier + (rich > 1.2 ? 0.6 : 0), rng));
  // a weapon case holds a weapon, and no weapon lies about without rounds
  if (type === 'waffen' && !out.some((s) => item(s.id).w)) out.push(rollItem(GUN, tier, rng));
  const g = out.find((s) => item(s.id).w); if (g && !out.some((s) => s.id === item(g.id).w!.ammo)) out.unshift(rounds(g, rng));
  return out;
}

const D = (rng: Rng, l: [string, number, number, number][]) => l.filter((q) => rng.chance(q[1])).map((q) => mk(q[0], rng.int(q[2], q[3])));
export function machineLoot(type: string, rng: Rng): Stack[] {
  switch (type) {
    case 'melder': return D(rng, [['t_melder', 0.8, 1, 1], ['draht', 0.8, 1, 3], ['optik', 0.25, 1, 1], ['elektronik', 0.4, 1, 1]]);
    case 'nieter': return D(rng, [['t_nieter', 0.85, 1, 1], ['m_leicht', 0.7, 10, 22], ['blech', 0.8, 1, 2], ['akku', 0.4, 1, 1], ['elektronik', 0.5, 1, 2], ['ratsche', 0.12, 1, 1]]);
    case 'assel': return D(rng, [['t_assel', 0.6, 1, 1], ['schrott', 0.8, 1, 4], ['getriebe', 0.3, 1, 1]]);
    case 'walze': return D(rng, [['t_walze', 0.95, 1, 1], ['blech', 1, 2, 4], ['getriebe', 1, 1, 3], ['akku', 0.4, 1, 1], ['besen', 0.18, 1, 1]]);
    case 'posten': return D(rng, [['t_posten', 0.9, 1, 1], ['m_leicht', 0.9, 14, 30], ['m_schwer', 0.4, 6, 12], ['elektronik', 0.8, 1, 2], ['ratsche', 0.2, 1, 1]]);
    case 'brenner': return D(rng, [['t_brenner', 0.95, 1, 1], ['chemie', 1, 3, 6], ['blech', 1, 2, 4], ['spritze', 0.3, 1, 1], ['kardan', 0.2, 1, 1]]);
    case 'steiger': return D(rng, [['t_steiger', 1, 1, 1], ['blech', 1, 4, 7], ['akku', 1, 1, 3], ['m_schwer', 1, 14, 30], ['elektronik', 1, 2, 5], ['schild2', 0.35, 1, 1], ['kardan', 0.45, 1, 1], ['langholz', 0.3, 1, 1]]);
    case 'ober': return D(rng, [['t_ober', 1, 1, 1], ['t_steiger', 1, 2, 3], ['akku', 1, 4, 5], ['hammer', 0.6, 1, 1], ['schild3', 0.6, 1, 1], ['orden', 0.7, 1, 1], ['m_schwer', 1, 30, 40]]);
  }
  return [];
}
