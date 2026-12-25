import { Rng, clamp } from '../core/math';
import type { Lang } from '../core/i18n';
import { ITEMS, MAX_MODS, item, stackValue, type Stack } from '../data/items';
import { loanerKit } from '../data/kits';
import { LETTERS } from '../data/letters';
import type { Ease } from '../data/ease';
import { MACHINES, type MType } from '../data/machines';
import { RECIPES, STASH_SLOTS, UPGRADES, WEAPON_UP, type Recipe, type UpId } from '../data/recipes';
import { clone, count, empty, items, mk, put, resize, take, type Slots } from '../sim/inv';
import type { MapId } from '../sim/mapgen';
import type { CondId, Raid } from '../sim/raid';
import { BASE_SLOTS, emptyKit, fitBag, packSlots, type Kit } from '../sim/raider';
import { QUESTS, type Quest } from './quests';

export interface Settings { lang: Lang; quality: 0 | 1 | 2 | -1; master: number; music: number; sfx: number; haptics: boolean; left: boolean; hints: boolean; /** fire by itself once the crosshair sits on an enemy */ auto: boolean; /** the original, merciless rules */ hard: boolean }
export interface Save {
  v: 1; marks: number; stash: Slots; kit: Kit; up: Record<UpId, number>; rep: number; raids: number; exits: number; streak: number; /** raids lost in a row */ fails: number; kills: Partial<Record<MType | 'raider', number>>; met: MType[]; /** letters found so far */ letters: string[];
  quests: Record<string, { n: number; done?: boolean; got?: boolean }>; seen: Record<string, boolean>; best: number; set: Settings; map: MapId; cond: CondId; inRaid: { kit: Kit } | null; shop: { day: number; sold: Record<string, number> };
}
export interface Report {
  how: 'lift' | 'hatch' | 'dead' | 'late'; by: string; where: string; time: number; got: Stack[]; lost: Stack[]; value: number; kills: Partial<Record<string, number>>; rep: number; opened: number; helped: number; quests: string[]; overflow: Stack[]; shots: number; /** what was worn came back down */ kept: boolean; /** marks for the work done, whatever the end */ pay: number; places: number;
}
const KEY = 'pocketraiders.v1';
export function fresh(lang: Lang = 'en'): Save {
  const s: Save = { v: 1, marks: 300, stash: empty(STASH_SLOTS[0]), kit: emptyKit(), up: { werkbank: 1, spind: 1, tasche: 1, kanari: 1 }, rep: 0, raids: 0, exits: 0, streak: 0, fails: 0, kills: {}, met: [], letters: [], quests: {}, seen: {}, best: 0, set: { lang, quality: -1, master: 0.9, music: 0.7, sfx: 1, haptics: true, left: false, hints: true, auto: true, hard: false }, map: 'restloch', cond: 'klar', inRaid: null, shop: { day: 0, sold: {} } };
  s.kit.weapons = [mk('ratsche'), null]; s.kit.shield = mk('schild1'); s.kit.pack = mk('sack1'); fitBag(s.kit); put(s.kit.bag, mk('m_leicht', 60)); put(s.kit.bag, mk('m_leicht', 40)); put(s.kit.bag, mk('verband', 3)); put(s.kit.bag, mk('zellpack', 2)); put(s.kit.bag, mk('koeder', 1));
  for (const [id, n] of [['spatz', 1], ['m_leicht', 60], ['verband', 4], ['rauch', 1], ['schrott', 12], ['stoff', 8], ['chemie', 5], ['draht', 5], ['blech', 2]] as const) put(s.stash, mk(id, n));
  return s;
}
const okStack = (q: any): q is Stack => !!q && typeof q.id === 'string' && !!ITEMS[q.id] && q.n > 0;
const cleanSlots = (a: any, n: number): Slots => { const o = empty(n); if (Array.isArray(a)) a.slice(0, Math.max(n, a.length)).forEach((q, i) => { if (okStack(q)) { if (i < n) o[i] = q; else put(o, q); } }); return o; };
function cleanKit(k: any, pocket: number): Kit { const o = emptyKit(); if (k) { o.weapons = [okStack(k.weapons?.[0]) ? k.weapons[0] : null, okStack(k.weapons?.[1]) ? k.weapons[1] : null]; o.shield = okStack(k.shield) ? k.shield : null; o.pack = okStack(k.pack) ? k.pack : null; o.bag = cleanSlots(k.bag, packSlots(o.pack)); o.pocket = cleanSlots(k.pocket, pocket); } return o; }
/** Reads a save defensively: anything unknown falls back to the default instead of breaking the game. */
export function parse(raw: string | null): Save | null {
  if (!raw) return null;
  try { const d = JSON.parse(raw); if (!d || d.v !== 1) return null; const f = fresh(), up = { ...f.up }; for (const k of Object.keys(up) as UpId[]) up[k] = clamp(Math.floor(d.up?.[k] ?? 1), 1, UPGRADES[k].max); const s: Save = { ...f, ...d, up, set: { ...f.set, ...d.set }, stash: cleanSlots(d.stash, STASH_SLOTS[up.spind - 1]), kit: cleanKit(d.kit, up.tasche), inRaid: null, quests: d.quests ?? {}, seen: d.seen ?? {}, kills: d.kills ?? {}, met: d.met ?? [], letters: Array.isArray(d.letters) ? d.letters.filter((q: unknown) => LETTERS.some((l) => l.id === q)) : [], shop: d.shop ?? f.shop }; if (!(s.marks >= 0)) s.marks = 0;
    // the phone rang, the tab was closed: whoever did not finish gets the gear back
    if (d.inRaid?.kit) s.kit = cleanKit(d.inRaid.kit, up.tasche); return s; } catch { return null; }
}
export const load = (): Save | null => { try { return parse(localStorage.getItem(KEY)); } catch { return null; } };
export const store = (s: Save) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };
export const wipe = () => { try { localStorage.removeItem(KEY); } catch { /* private mode */ } };

export const kitItems = (k: Kit): Stack[] => [k.weapons[0], k.weapons[1], k.shield, k.pack, ...k.bag, ...k.pocket].filter((s): s is Stack => !!s);
export const kitValue = (k: Kit) => kitItems(k).reduce((a, s) => a + stackValue(s), 0);
export const copyKit = (k: Kit): Kit => ({ weapons: [k.weapons[0] && clone(k.weapons[0]), k.weapons[1] && clone(k.weapons[1])], shield: k.shield && clone(k.shield), pack: k.pack && clone(k.pack), bag: k.bag.map((s) => s && clone(s)), pocket: k.pocket.map((s) => s && clone(s)) });
/** Materials may lie in the locker or still be in the bag. */
export const have = (s: Save, id: string) => count(s.stash, id) + count(s.kit.bag, id) + count(s.kit.pocket, id);
const pay = (s: Save, cost: Record<string, number>) => { for (const [id, n] of Object.entries(cost)) { let l = n - take(s.stash, id, n); if (l > 0) l -= take(s.kit.bag, id, l); if (l > 0) take(s.kit.pocket, id, l); } };
export const canPay = (s: Save, cost: Record<string, number>) => Object.entries(cost).every(([id, n]) => have(s, id) >= n);
/** Puts something away: locker first, then the bag. Returns what found no room. */
export function stow(s: Save, q: Stack): number { let l = put(s.stash, q); if (l) l = put(s.kit.bag, { ...q, n: l }); return l; }
const room = (s: Save, q: Stack) => { const a = s.stash.map((x) => x && { ...x }), b = s.kit.bag.map((x) => x && { ...x }), l = put(a, { ...q }); return l === 0 || put(b, { ...q, n: l }) === 0; };

export function craft(s: Save, r: Recipe): 'ok' | 'cost' | 'level' | 'room' {
  if (s.up.werkbank < r.lvl) return 'level'; if (!canPay(s, r.cost)) return 'cost'; const q = mk(r.out, r.n); const t = JSON.stringify([s.stash, s.kit]); pay(s, r.cost); if (!room(s, q)) { const [a, b] = JSON.parse(t); s.stash = a; s.kit = b; return 'room'; } stow(s, q); return 'ok';
}
export function upgrade(s: Save, id: UpId): 'ok' | 'cost' | 'max' { const u = UPGRADES[id], l = s.up[id]; if (l >= u.max) return 'max'; if (s.marks < u.marks[l - 1] || !canPay(s, u.cost[l - 1])) return 'cost'; pay(s, u.cost[l - 1]); s.marks -= u.marks[l - 1]; s.up[id]++; if (id === 'spind') resize(s.stash, STASH_SLOTS[s.up.spind - 1]); if (id === 'tasche') resize(s.kit.pocket, s.up.tasche); return 'ok'; }
export function upWeapon(s: Save, w: Stack): 'ok' | 'cost' | 'max' | 'level' { const l = (w.lvl ?? 1) + 1; if (l > 3) return 'max'; if (s.up.werkbank < l) return 'level'; if (!canPay(s, WEAPON_UP[l as 2 | 3])) return 'cost'; pay(s, WEAPON_UP[l as 2 | 3]); w.lvl = l; return 'ok'; }
export function addMod(s: Save, w: Stack, id: string): boolean { w.mods ??= []; if (w.mods.length >= MAX_MODS || w.mods.includes(id)) return false; if (!take(s.stash, id, 1) && !take(s.kit.bag, id, 1)) return false; w.mods.push(id); return true; }
export function dropMod(s: Save, w: Stack, id: string): boolean { if (!w.mods?.includes(id) || stow(s, mk(id))) return false; w.mods = w.mods.filter((m) => m !== id); return true; }

export const sellPrice = (q: Stack) => Math.max(1, Math.round(stackValue(q) * (item(q.id).cat === 'wertsache' ? 1 : 0.45)));
/** Bogdan changes his shelf after every raid. */
export function shopList(s: Save): { id: string; n: number; price: number; left: number }[] {
  const r = new Rng(s.shop.day * 131 + 17), base: [string, number, number][] = [['m_leicht', 30, 6], ['m_schrot', 10, 4], ['m_schwer', 20, 4], ['verband', 1, 6], ['zellpack', 1, 4], ['sack1', 1, 1], ['spatz', 1, 1]];
  const pool: [string, number, number][] = [['schild1', 1, 2], ['ratsche', 1, 1], ['besen', 1, 1], ['kardan', 1, 1], ['nagler', 1, 1], ['schild2', 1, 1], ['sack2', 1, 1], ['griff', 1, 1], ['daempfer', 1, 1], ['visier', 1, 1], ['spritze', 1, 2], ['kasten', 1, 2], ['schluessel', 1, 1], ['splitter', 1, 3], ['blitz', 1, 2], ['rauch', 1, 3], ['koeder', 1, 3], ['mine', 1, 2], ['m_bolzen', 6, 3], ['m_zelle', 40, 3], ['akku', 1, 2], ['optik', 1, 2], ['elektronik', 2, 3], ['getriebe', 2, 3]];
  return [...base, ...r.shuffle(pool).slice(0, 8)].map(([id, n, k]) => ({ id, n, left: k - (s.shop.sold[id] ?? 0), price: Math.round(item(id).value * n * (item(id).cat === 'munition' || item(id).cat === 'medizin' ? 1.5 : 2.1)) }));
}
export function buy(s: Save, id: string): 'ok' | 'marks' | 'room' | 'none' { const e = shopList(s).find((q) => q.id === id); if (!e || e.left <= 0) return 'none'; if (s.marks < e.price) return 'marks'; const q = mk(id, e.n); if (!room(s, q)) return 'room'; stow(s, q); s.marks -= e.price; s.shop.sold[id] = (s.shop.sold[id] ?? 0) + 1; return 'ok'; }

// ---- Quests ------------------------------------------------------------------
export const openQuests = (s: Save): Quest[] => QUESTS.filter((q) => !s.quests[q.id]?.got && (q.after ?? []).every((a) => s.quests[a]?.got));
export const questN = (s: Save, q: Quest) => (q.goal.k === 'bring' ? Math.min(q.goal.n, have(s, q.goal.id)) : Math.min(goalN(q), s.quests[q.id]?.n ?? 0));
export const goalN = (q: Quest) => (q.goal.k === 'visit' ? 1 : q.goal.k === 'worth' ? 1 : q.goal.n);
export const questDone = (s: Save, q: Quest) => questN(s, q) >= goalN(q);
export function claim(s: Save, q: Quest): 'ok' | 'room' | 'no' { if (!questDone(s, q) || s.quests[q.id]?.got) return 'no'; const its = (q.items ?? []).map(([id, n]) => ({ ...mk(id), n })); const free = s.stash.filter((x) => !x).length + s.kit.bag.filter((x) => !x).length; if (free < its.reduce((a, i) => a + Math.ceil(i.n / item(i.id).stack), 0)) return 'room'; if (q.goal.k === 'bring') pay(s, { [q.goal.id]: q.goal.n }); for (const i of its) stow(s, i); s.marks += q.marks; s.quests[q.id] = { n: goalN(q), done: true, got: true }; return 'ok'; }

// ---- Raid in, raid out -------------------------------------------------------
/** Hard only on request. The first three returns are quiet shifts, and so is the next one after two losses in a row. */
export const easeOf = (s: Save): Ease => (s.set.hard ? 0 : s.exits < 3 || s.fails >= 2 ? 2 : 1);
/** Marks for a destroyed machine. */
export const wage = (t: string) => (MACHINES[t as MType] ? 10 + MACHINES[t as MType].value * 15 : 0);
/** After a lost raid Hedwig's people bring back what was worn, with a few rounds and bandages on top. */
function recovered(k: Kit, pocket: Slots): Kit {
  const o: Kit = { ...emptyKit(), weapons: copyKit(k).weapons, shield: k.shield && clone(k.shield), pack: k.pack && clone(k.pack), pocket }; fitBag(o);
  for (const w of o.weapons) if (w) { const d = item(w.id).w!; w.mag = Math.max(w.mag ?? 0, d.mag); put(o.bag, mk(d.ammo, Math.max(d.mag * 2, 6))); }
  put(o.bag, mk('verband', 2)); return o;
}
export const hasGear = (s: Save) => !!(s.kit.weapons[0] || s.kit.weapons[1]);
/** Gear for the way up. Whoever has no weapon at all gets Hedwig's loan kit. */
export function depart(s: Save, loan: boolean): Kit {
  s.inRaid = { kit: copyKit(s.kit) }; if (!loan) return copyKit(s.kit);
  const k = loanerKit(new Rng(s.raids + 3), s.set.hard); k.pocket = s.kit.pocket.map((q) => q && clone(q)); return k;
}
export interface Trail { visited: Set<string>; shots: number; carried: number }
/** Two letters per raid at most, so that the story takes a while. */
export const lettersFor = (s: Save, map: MapId, r: Rng) => r.shuffle(LETTERS.filter((l) => l.map === map && !s.letters.includes(l.id)).map((l) => l.id)).slice(0, 2);
export const knowsAll = (s: Save) => LETTERS.every((l) => s.letters.includes(l.id));
export function settle(s: Save, R: Raid, loan: boolean, trail: Trail): Report {
  const p = R.player, e = R.end!, k = p.kit, safe = e.how === 'lift' || e.how === 'hatch', before = s.inRaid?.kit ?? s.kit;
  s.inRaid = null; s.raids++; s.shop = { day: s.shop.day + 1, sold: {} }; const rp: Report = { how: e.how, by: e.by, where: e.where, time: R.time, got: [], lost: [], value: 0, kills: { ...p.kills }, rep: 0, opened: p.looted, helped: p.helped, quests: [], overflow: [], shots: trail.shots, kept: false, pay: 0, places: trail.visited.size };
  const sum = (l: Stack[]) => { const m = new Map<string, number>(); for (const q of l) m.set(q.id, (m.get(q.id) ?? 0) + q.n); return m; };
  const start = loan ? items(before.pocket) : kitItems(before);
  if (safe) {
    const a = sum(start), b = kitItems(k); for (const [id, n] of sum(b)) { const d = n - (a.get(id) ?? 0); if (d > 0) rp.got.push(item(id).w ? { ...mk(id), n: 1 } : { id, n: d }); } rp.got.sort((x, y) => stackValue(y) - stackValue(x)); rp.value = rp.got.reduce((q, x) => q + stackValue(x), 0);
    // material goes straight into the locker, the fighting kit stays on
    s.kit = loan ? before : k; if (loan) { for (const q of kitItems({ ...k, pocket: [] })) { const l = stow(s, q); if (l) rp.overflow.push({ ...q, n: l }); } s.kit.pocket = k.pocket; } else for (let i = 0; i < k.bag.length; i++) { const q = k.bag[i]; if (q && ['material', 'teil', 'wertsache'].includes(item(q.id).cat)) { const l = put(s.stash, q); k.bag[i] = l ? { ...q, n: l } : null; } }
    s.exits++; s.streak++; s.fails = 0; s.best = Math.max(s.best, rp.value);
  } else if (R.o.ease && !loan) {
    s.streak = 0; s.fails++; rp.kept = true; s.kit = recovered(before, k.pocket); const own = kitItems(before).map((q) => q.id); rp.lost = [...k.weapons.filter((q): q is Stack => !!q && !own.includes(q.id)), ...items(k.bag)];
  } else {
    s.streak = 0; s.fails++; s.kit = loan ? before : { ...emptyKit(), pocket: k.pocket }; if (loan) s.kit.pocket = k.pocket; else fitBag(s.kit); if (!loan) rp.lost = kitItems({ ...before, pocket: [] });
  }
  while (s.kit.pocket.length < s.up.tasche) s.kit.pocket.push(null); if (s.kit.bag.length < BASE_SLOTS) fitBag(s.kit);
  for (const [t, n] of Object.entries(p.kills)) s.kills[t as MType] = (s.kills[t as MType] ?? 0) + n; rp.rep = p.helped * 9 + (safe ? 1 : 0) - p.murders * 14; s.rep = clamp(s.rep + rp.rep, -100, 100);
  rp.pay = Math.min(15, p.looted) * 6 + Object.entries(p.kills).reduce((a, [t, n]) => a + wage(t) * n, 0) + rp.places * 8 + p.helped * 40 + (safe ? 60 : 0); if (e.by !== '@quit') s.marks += rp.pay; else rp.pay = 0;
  // quests
  for (const q of openQuests(s)) { const st = (s.quests[q.id] ??= { n: 0 }), g = q.goal, was = questDone(s, q); if (g.k === 'exit' && safe && (!g.map || g.map === R.o.map) && (!g.cond || g.cond === R.o.cond)) st.n++; if (g.k === 'open') st.n += p.looted; if (g.k === 'kill') st.n += g.t === 'any' ? Object.values(p.kills).reduce((a, b) => a + b, 0) : p.kills[g.t] ?? 0; if (g.k === 'visit' && safe && g.map === R.o.map && trail.visited.has(g.place)) st.n = 1; if (g.k === 'quiet' && safe && trail.shots === 0) st.n++; if (g.k === 'help') st.n += p.helped; if (g.k === 'worth' && safe && rp.value >= g.n) st.n = 1; if (questDone(s, q) && (!was || g.k === 'bring')) rp.quests.push(q.id); }
  return rp;
}
