import { item, stackValue, type Stack } from '../data/items';
import { count, put, take, type Slots } from './inv';
import { BASE_SLOTS, fitBag, packSlots, type Kit, type Raider } from './raider';

/** Everything that can be done with a kit, both down below and in the middle of a raid. */
export type Spot = { in: 'w0' | 'w1' | 'shield' | 'pack' } | { in: 'bag' | 'pocket'; i: number };
export const at = (k: Kit, s: Spot): Stack | null => (s.in === 'w0' ? k.weapons[0] : s.in === 'w1' ? k.weapons[1] : s.in === 'shield' ? k.shield : s.in === 'pack' ? k.pack : (s.in === 'bag' ? k.bag : k.pocket)[(s as { i: number }).i] ?? null);
export function setAt(k: Kit, s: Spot, q: Stack | null) { if (s.in === 'w0') k.weapons[0] = q; else if (s.in === 'w1') k.weapons[1] = q; else if (s.in === 'shield') k.shield = q; else if (s.in === 'pack') k.pack = q; else (s.in === 'bag' ? k.bag : k.pocket)[(s as { i: number }).i] = q; }
export const wearable = (q: Stack) => { const d = item(q.id); return !!(d.w || d.shield || d.slots); };
/** Where this piece would be worn. A weapon takes the free hand first, then replaces the one in use. */
export function slotFor(k: Kit, q: Stack, cur: 0 | 1 = 0): Spot { const d = item(q.id); return { in: d.w ? (!k.weapons[0] ? 'w0' : !k.weapons[1] ? 'w1' : cur ? 'w1' : 'w0') : d.shield ? 'shield' : 'pack' } as Spot; }
/** Puts a piece on and hands back what it replaced, plus whatever a smaller pack can no longer hold. */
export function wear(k: Kit, q: Stack, cur: 0 | 1 = 0): Stack[] { const s = slotFor(k, q, cur), old = at(k, s); setAt(k, s, q); return [...(old ? [old] : []), ...(s.in === 'pack' ? fitBag(k) : [])]; }
/** The bag has to be empty enough before the pack can come off. */
export const canDropPack = (k: Kit) => k.bag.filter((q) => q).length <= BASE_SLOTS;
export function takeOff(k: Kit, s: Spot): Stack | null { const q = at(k, s); if (!q) return null; if (s.in === 'pack') { if (!canDropPack(k)) return null; setAt(k, s, null); fitBag(k); return q; } setAt(k, s, null); return q; }
export function syncShield(p: Raider) { const m = p.kit.shield ? item(p.kit.shield.id).shield! : 0; if (m !== p.shieldMax) { p.shield = Math.min(p.shield, m); p.shieldMax = m; } }
export function move(from: Slots, i: number, to: Slots): boolean { const q = from[i]; if (!q) return false; const l = put(to, q); if (l === q.n) return false; if (l) q.n = l; else from[i] = null; return true; }

/** Tops up ammunition and bandages from the locker. Returns true when something was moved. */
export function restock(k: Kit, stash: Slots): boolean {
  let any = false; const want: [string, number][] = [];
  for (const w of k.weapons) if (w) { const a = item(w.id).w!.ammo, full = item(a).stack; want.push([a, Math.max(full, Math.min(full * 2, item(w.id).w!.mag * 4))]); }
  want.push(['verband', 3]); if (k.shield) want.push(['zellpack', 2]); want.push(['koeder', 1], ['rauch', 1]);
  for (const [id, n] of want) { const miss = n - count(k.bag, id) - count(k.pocket, id); if (miss <= 0) continue; const got = take(stash, id, miss); if (!got) continue; const l = put(k.bag, { id, n: got }); if (l) put(stash, { id, n: l }); if (l < got) any = true; }
  return any;
}
/** Equips the best things lying in the locker into empty places. */
export function outfit(k: Kit, stash: Slots): boolean {
  let any = false; const best = (f: (q: Stack) => boolean) => { let b = -1; stash.forEach((q, i) => { if (q && f(q) && (b < 0 || stackValue(q) > stackValue(stash[b]!))) b = i; }); return b; };
  const ammo = (q: Stack) => count(stash, item(q.id).w!.ammo) + count(k.bag, item(q.id).w!.ammo) + count(k.pocket, item(q.id).w!.ammo) > 0;
  for (const s of ['w0', 'w1', 'shield', 'pack'] as const) { if (at(k, { in: s })) continue; let b = s === 'shield' ? best((q) => !!item(q.id).shield) : s === 'pack' ? best((q) => !!item(q.id).slots) : best((q) => !!item(q.id).w && ammo(q)); if (b < 0 && s === 'w0') b = best((q) => !!item(q.id).w); if (b < 0) continue; const q = stash[b]!; stash[b] = null; setAt(k, { in: s }, q); if (s === 'pack') fitBag(k); any = true; }
  return restock(k, stash) || any;
}
void packSlots;
