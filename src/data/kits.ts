import type { Rng } from '../core/math';
import type { Temper } from '../sim/brain';
import { item, type Stack } from './items';
import { mk } from '../sim/inv';
import { simpleKit, type Kit } from '../sim/raider';
import { rollLoot } from './loot';

const AMMO_N: Record<string, number> = { m_leicht: 50, m_schwer: 34, m_schrot: 14, m_bolzen: 9, m_zelle: 70 };
/** What a bot raider brings along. */
export function AI_KITS(r: Rng, t: Temper, tier: number): Kit {
  const hard = t === 'jaeger' || t === 'camper' || t === 'profi';
  const w = r.weighted<string>(hard ? [['ratsche', 4], ['besen', t === 'camper' ? 5 : 2], ['kardan', 3 * tier], ['langholz', 0.9 * tier], ['nagler', 1], ['spatz', 2 - tier]] : [['spatz', 6], ['ratsche', 3], ['besen', 2], ['nagler', 1], ['kardan', 0.6 * tier]]);
  const ex: Stack[] = [mk('verband', r.int(1, 3))];
  if (r.chance(0.5)) ex.push(mk('zellpack', r.int(1, 2)));
  if (r.chance(hard ? 0.45 : 0.15)) ex.push(mk('splitter', r.int(1, 2)));
  if (r.chance(0.3)) ex.push(mk('rauch', 1));
  for (const s of rollLoot('koffer', 1, 1, r).slice(0, 2)) if (!item(s.id).w) ex.push(s);
  return simpleKit(w, AMMO_N[item(w).w!.ammo], ex, r.chance(hard ? 0.75 : 0.35) ? (r.chance(0.2 * tier) ? 'schild2' : 'schild1') : undefined, r.chance(0.3) ? 'sack2' : 'sack1');
}
/** Loaner kit for raiders who own nothing (left). Poor stuff on the hard shift, something decent otherwise. */
export function loanerKit(r: Rng, hard = false): Kit {
  if (!hard) { const w = r.pick(['ratsche', 'ratsche', 'besen']); return simpleKit(w, w === 'besen' ? 20 : 60, [mk('verband', 3), mk(r.pick(['rauch', 'koeder', 'splitter']), 1)], 'schild1', 'sack1'); }
  return simpleKit('spatz', 36, [mk('verband', 2), mk(r.pick(['rauch', 'koeder', 'zellpack']), 1)], undefined, 'sack1');
}
