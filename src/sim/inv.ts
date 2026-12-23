import { item, type Stack } from '../data/items';

export type Slots = (Stack | null)[];
export const mk = (id: string, n = 1): Stack => {
  const d = item(id);
  return d.w ? { id, n: 1, mag: d.w.mag, lvl: 1, mods: [] } : { id, n };
};
export const clone = (s: Stack): Stack => ({ ...s, ...(s.mods ? { mods: [...s.mods] } : {}) });
const same = (a: Stack, b: Stack) => a.id === b.id && item(a.id).stack > 1;

/** Puts a stack into the slots. Returns how many pieces did not fit. */
export function put(sl: Slots, s: Stack): number {
  const max = item(s.id).stack;
  let left = s.n;
  if (max > 1) for (const q of sl) if (q && same(q, s) && q.n < max) { const k = Math.min(max - q.n, left); q.n += k; left -= k; if (!left) return 0; }
  for (let i = 0; i < sl.length && left > 0; i++) if (!sl[i]) { const k = Math.min(max, left); sl[i] = { ...clone(s), n: k }; left -= k; }
  return left;
}
export function fits(sl: Slots, s: Stack): boolean {
  const max = item(s.id).stack;
  let left = s.n;
  for (const q of sl) { if (!q) left -= max; else if (max > 1 && q.id === s.id) left -= max - q.n; if (left <= 0) return true; }
  return false;
}
export const count = (sl: Slots, id: string) => sl.reduce((a, s) => a + (s && s.id === id ? s.n : 0), 0);
/** Removes up to n pieces and returns how many were taken. Smallest stacks go first. */
export function take(sl: Slots, id: string, n: number): number {
  let got = 0;
  const order = sl.map((s, i) => ({ s, i })).filter((q) => q.s?.id === id).sort((a, b) => a.s!.n - b.s!.n);
  for (const { s, i } of order) {
    if (got >= n) break;
    const k = Math.min(s!.n, n - got);
    s!.n -= k; got += k;
    if (s!.n <= 0) sl[i] = null;
  }
  return got;
}
export const items = (sl: Slots): Stack[] => sl.filter((s): s is Stack => !!s);
export const empty = (n: number): Slots => Array.from({ length: n }, () => null);
/** Changes the number of slots; whatever no longer fits is returned. */
export function resize(sl: Slots, n: number): Stack[] {
  if (sl.length <= n) { while (sl.length < n) sl.push(null); return []; }
  const extra = items(sl.splice(n));
  return extra.map((s) => ({ ...s, n: put(sl, s) })).filter((s) => s.n > 0);
}
export function sortSlots(sl: Slots) {
  const order = ['waffe', 'munition', 'schild', 'rucksack', 'medizin', 'wurf', 'werkzeug', 'anbau', 'teil', 'material', 'wertsache'];
  const all = items(sl);
  const n = sl.length;
  for (let i = 0; i < n; i++) sl[i] = null;
  all.sort((a, b) => order.indexOf(item(a.id).cat) - order.indexOf(item(b.id).cat) || a.id.localeCompare(b.id) || (b.lvl ?? 0) - (a.lvl ?? 0));
  for (const s of all) put(sl, s);
}
