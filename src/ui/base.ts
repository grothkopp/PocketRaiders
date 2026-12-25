import { audio } from '../audio/engine';
import { setLang, tr, trf, type Lang, type Tx } from '../core/i18n';
import { canFullscreen, goFullscreen, isStandalone, screenState } from '../core/screen';
import { ITEMS, MAX_MODS, item, stackValue, type Cat, type Stack } from '../data/items';
import { MACHINES, MTYPES } from '../data/machines';
import { RECIPES, UPGRADES, WEAPON_UP, type UpId } from '../data/recipes';
import { WHO, type Quest } from '../meta/quests';
import { addMod, buy, canPay, claim, craft, dropMod, easeOf, goalN, hasGear, have, kitValue, openQuests, questDone, questN, sellPrice, shopList, store, stow, upWeapon, upgrade, wipe, type Save } from '../meta/save';
import { LETTERS } from '../data/letters';
import { CONDS, MAPS } from '../game/raidgame';
import { at, move, outfit, slotFor, takeOff, wear, wearable, type Spot } from '../sim/gear';
import { mk, put, sortSlots } from '../sim/inv';
import type { MapId } from '../sim/mapgen';
import type { CondId } from '../sim/raid';
import { IC, clear, h, svg } from './dom';
import { itemIcon } from './icon';
import { itemInfo, slot } from './item';
import homeImg from '../assets/home.webp';
import mapA from '../assets/map_restloch.webp';
import mapB from '../assets/map_ebbe.webp';
import mapC from '../assets/map_siedlung.webp';
import m1 from '../assets/m_melder.webp'; import m2 from '../assets/m_nieter.webp'; import m3 from '../assets/m_assel.webp'; import m4 from '../assets/m_walze.webp'; import m5 from '../assets/m_posten.webp'; import m6 from '../assets/m_brenner.webp'; import m7 from '../assets/m_steiger.webp'; import m8 from '../assets/m_ober.webp';

export const HOME = homeImg; export const MAPIMG: Record<MapId, string> = { restloch: mapA, ebbe: mapB, siedlung: mapC };
const PORTRAIT = { melder: m1, nieter: m2, assel: m3, walze: m4, posten: m5, brenner: m6, steiger: m7, ober: m8 };
type Level = 'up' | 'locker' | 'bench' | 'trade' | 'board' | 'archive' | 'office';
const LEVELS: { id: Level; name: Tx; m: string }[] = [
  { id: 'up', name: ['Surface', 'Oben'], m: '0' }, { id: 'locker', name: ['Locker', 'Spind'], m: '−40' }, { id: 'bench', name: ['Workbench', 'Werkbank'], m: '−60' }, { id: 'trade', name: ['Bogdan', 'Bogdan'], m: '−80' },
  { id: 'board', name: ['Jobs', 'Aufträge'], m: '−100' }, { id: 'archive', name: ['Archive', 'Archiv'], m: '−120' }, { id: 'office', name: ['Settings', 'Optionen'], m: '−140' },
];
type LSel = { side: 'kit'; s: Spot } | { side: 'stash'; i: number } | null;

/** Level 4. The shaft on the left is the menu: tapping a level sends the cage there. */
export class Base {
  el = h('div.base'); private page = h('div.page'); private shaft = h('nav.shaft'); private cage = h('i.cage'); private note = h('div.note'); lvl: Level = 'up'; private sel: LSel = null; private craftSel = 0; private benchTab: 'make' | 'guns' | 'home' = 'make'; private gun = 0; private shopSel: string | null = null; private sellSel = -1; private arch = 0; private help: 'm' | 'l' | 'h' = 'm'; private noteT = 0; private filt: 'all' | 'gear' | 'mat' = 'all'; private wipeAsk = false;
  constructor(private s: Save, private go: (map: MapId, cond: CondId, loan: boolean) => void, private onSet: () => void) { this.build(); }
  private save() { store(this.s); }
  say(t: string, bad = false) { this.note.textContent = t; this.note.className = 'note on' + (bad ? ' bad' : ''); clearTimeout(this.noteT); this.noteT = window.setTimeout(() => this.note.classList.remove('on'), 2400); }
  build() {
    clear(this.el); clear(this.shaft); this.shaft.append(h('i.rope'), this.cage);
    for (const l of LEVELS) { const n = l.id === 'board' ? openQuests(this.s).filter((q) => questDone(this.s, q)).length : 0; this.shaft.append(h('button.lv' + (l.id === this.lvl ? '.on' : ''), { 'data-l': l.id, onclick: () => this.to(l.id) }, h('span', tr(l.name)), h('small', l.m), n ? h('b.dot', n) : null)); }
    this.el.append(this.shaft, this.page, this.note); this.draw(); this.seat();
  }
  private seat() { const i = LEVELS.findIndex((l) => l.id === this.lvl); this.cage.style.transform = `translateY(${i * 100}%)`; this.shaft.querySelectorAll('.lv').forEach((e, j) => e.classList.toggle('on', j === i)); }
  to(l: Level) { if (l === this.lvl) return; this.lvl = l; this.sel = null; this.shopSel = null; this.sellSel = -1; this.wipeAsk = false; audio.play('ui2', { vol: 0.7 }); audio.play('door', { vol: 0.12, rate: 1.4 }); audio.buzz(10); this.seat(); this.page.classList.remove('in'); void this.page.offsetWidth; this.draw(); this.page.classList.add('in'); }
  private re() { this.save(); const sc = [...this.page.querySelectorAll('.scroll')].map((e) => [e.scrollTop, e.scrollLeft]); this.draw(); this.page.querySelectorAll('.scroll').forEach((e, i) => { if (sc[i]) [e.scrollTop, e.scrollLeft] = sc[i]; }); const n = openQuests(this.s).filter((q) => questDone(this.s, q)).length, b = this.shaft.querySelector('[data-l=board]'); b?.querySelector('.dot')?.remove(); if (n) b?.append(h('b.dot', n)); }
  private draw() { clear(this.page); this.page.className = 'page p-' + this.lvl + (this.page.classList.contains('in') ? ' in' : ''); this.page.style.setProperty('--bg', `url(${this.lvl === 'up' ? MAPIMG[this.s.map] : HOME})`); ({ up: () => this.pUp(), locker: () => this.pLocker(), bench: () => this.pBench(), trade: () => this.pTrade(), board: () => this.pBoard(), archive: () => this.pArchive(), office: () => this.pOffice() })[this.lvl](); }
  private marks() { return h('div.marks', svg(IC.coin), h('b', this.s.marks.toLocaleString('en').replace(/,/g, ' '))); }
  private head(t: Tx, ...x: any[]) { return h('header.hd', h('h2', tr(t)), ...x, this.marks()); }

  // ---- Surface ----------------------------------------------------------------
  private pUp() {
    const s = this.s, m = MAPS[s.map], gear = hasGear(s), k = s.kit;
    const maps = h('div.maps', (Object.keys(MAPS) as MapId[]).map((id) => h('button.mp' + (id === s.map ? '.on' : ''), { onclick: () => { s.map = id; audio.play('ui'); this.re(); }, style: `background-image:url(${MAPIMG[id]})` }, h('span', tr(MAPS[id].name)))));
    const conds = h('div.conds', (Object.keys(CONDS) as CondId[]).map((id) => h('button' + (id === s.cond ? '.on' : ''), { onclick: () => { s.cond = id; audio.play('ui'); this.re(); } }, tr(CONDS[id].name))));
    const kit = h('div.kitline', [k.weapons[0], k.weapons[1], k.shield, k.pack].map((q) => slot(q, { cls: 'mini', tap: () => this.to('locker') })), h('small', gear ? s.set.hard ? trf(['at stake: {0}', 'auf dem Spiel: {0}'], kitValue({ ...k, pocket: [] })) : tr(['What you wear comes back, whatever happens', 'Was du trägst, kommt in jedem Fall zurück']) : tr(['You own no weapon', 'Du hast keine Waffe'])));
    const poor = !gear, ammo = !gear || k.weapons.some((w) => w && (have({ ...s, stash: [] } as Save, item(w.id).w!.ammo) > 0 || w.mag! > 0));
    this.page.append(h('div.upper', h('div.title', h('h1', tr(m.name)), h('p', tr(m.text)), h('p.risk', '▲'.repeat(m.risk) + '△'.repeat(3 - m.risk), ' ', tr((['', ['Good place to start', 'Guter Anfang'], ['Rough', 'Rau'], ['Bring friends or luck', 'Bring Freunde mit oder Glück']] as any)[m.risk]))), this.marks()),
      h('div.lower', h('div.where', maps, h('div.cond', conds, h('small', tr(CONDS[s.cond].text)))), h('div.ready', kit, ammo ? null : h('small.bad', tr(['No ammunition packed', 'Keine Munition eingepackt'])),
        h('button.btn.up', { onclick: () => this.go(s.map, s.cond, poor) }, h('b', tr(['Go up', 'Hochfahren'])), h('small', poor ? tr(['with Hedwig’s loan kit', 'mit Hedwigs Leihgabe']) : easeOf(s) === 2 ? tr(['quiet shift', 'ruhige Schicht']) : '')), !poor ? h('button.link', { onclick: () => this.go(s.map, s.cond, true) }, tr(['Leave my gear here, take the loan kit', 'Meine Sachen hierlassen, Leihgabe nehmen'])) : null)));
  }

  // ---- Locker -----------------------------------------------------------------
  private pLocker() {
    const s = this.s, k = s.kit, S = (sp: Spot, ghost = '') => slot(at(k, sp), { ghost, cls: sp.in === 'pocket' ? 'pocket' : undefined, sel: this.sel?.side === 'kit' && JSON.stringify(this.sel.s) === JSON.stringify(sp), tap: () => this.pick({ side: 'kit', s: sp }) });
    const cats: Record<string, Cat[] | null> = { all: null, gear: ['waffe', 'munition', 'schild', 'rucksack', 'medizin', 'wurf', 'anbau', 'werkzeug'], mat: ['material', 'teil', 'wertsache'] }, c = cats[this.filt], used = s.stash.filter((q) => q).length;
    const q = this.cur();
    this.page.append(this.head(['Locker', 'Spind'], h('button.btn.small', { onclick: () => { if (outfit(k, s.stash)) { audio.play('cloth'); this.say(tr(['Packed from the locker', 'Aus dem Spind gepackt'])); } else this.say(tr(['Nothing useful to add', 'Nichts Passendes mehr da']), true); this.sel = null; this.re(); } }, tr(['Pack for me', 'Für mich packen']))),
      h('div.two', h('section.kit', h('h5', tr(['On you', 'Am Körper'])), h('div.slots.worn', S({ in: 'w0' }, tr(['Weapon', 'Waffe'])), S({ in: 'w1' }, tr(['Weapon', 'Waffe'])), S({ in: 'shield' }, tr(['Shield', 'Schild'])), S({ in: 'pack' }, tr(['Pack', 'Sack'])), k.pocket.map((_, i) => S({ in: 'pocket', i }, tr(['safe', 'sicher'])))), h('div.scroll', h('div.slots', k.bag.map((_, i) => S({ in: 'bag', i }))))),
        h('section.stash', h('h5', trf(['In the locker {0}/{1}', 'Im Spind {0}/{1}'], used, s.stash.length), h('span.tabs', (['all', 'gear', 'mat'] as const).map((f) => h('button' + (this.filt === f ? '.on' : ''), { onclick: () => { this.filt = f; audio.play('ui'); this.re(); } }, tr(({ all: ['All', 'Alles'], gear: ['Gear', 'Gerät'], mat: ['Goods', 'Ware'] } as Record<string, Tx>)[f]))), h('button', { onclick: () => { sortSlots(s.stash); this.sel = null; audio.play('cloth'); this.re(); } }, tr(['Sort', 'Ordnen'])))), h('div.scroll', h('div.slots', s.stash.map((x, i) => (c && (!x || !c.includes(item(x.id).cat)) ? null : slot(x, { sel: this.sel?.side === 'stash' && this.sel.i === i, tap: () => this.pick({ side: 'stash', i }) }))))))),
      q ? h('div.foot', itemInfo(q), h('div.acts', this.lockActs(q))) : h('div.foot.idle', tr(['Tap something, tap it again to move it across.', 'Einmal antippen für Details, noch einmal zum Umpacken.'])));
  }
  private cur(): Stack | null { return !this.sel ? null : this.sel.side === 'kit' ? at(this.s.kit, this.sel.s) : this.s.stash[this.sel.i]; }
  private pick(n: NonNullable<LSel>) { const same = JSON.stringify(n) === JSON.stringify(this.sel); audio.play('ui'); if (same && this.cur()) { this.across(); return; } this.sel = n; if (!this.cur()) this.sel = null; this.re(); }
  private full() { audio.play('no', { vol: 0.6 }); this.say(tr(['No room left', 'Kein Platz mehr']), true); }
  /** Moves the selected piece to the other side: worn if it can be worn and the place is free, packed otherwise. */
  private across() {
    const s = this.s, k = s.kit, q = this.cur(); if (!q || !this.sel) return;
    if (this.sel.side === 'stash') { const i = this.sel.i; if (wearable(q) && !at(k, slotFor(k, q))) { s.stash[i] = null; wear(k, q); } else if (!move(s.stash, i, k.bag)) return this.full(); }
    else { const sp = this.sel.s; if (sp.in === 'pack' && !k.bag.every((x) => !x)) for (let i = 0; i < k.bag.length; i++) if (k.bag[i] && k.bag.filter((x) => x).length > 6) move(k.bag, i, s.stash); if (put(s.stash.map((x) => x && { ...x }), { ...q })) return this.full(); const o = takeOff(k, sp); if (!o) return this.full(); put(s.stash, o); }
    audio.play('pick', { vol: 0.6 }); this.sel = null; this.re();
  }
  private lockActs(q: Stack) {
    const s = this.s, k = s.kit, stash = this.sel!.side === 'stash', B = (t: Tx, f: () => void, c = '') => h('button.btn.small' + c, { onclick: f }, tr(t)), o: HTMLElement[] = [];
    if (wearable(q) && (stash || (this.sel as any).s.in === 'bag') && at(k, slotFor(k, q))) o.push(B(['Swap in', 'Tauschen'], () => { const sl = stash ? s.stash : k.bag, i = stash ? (this.sel as any).i : (this.sel as any).s.i; sl[i] = null; for (const r of wear(k, q)) { const l = put(sl, r); if (l) stow(s, { ...r, n: l }); } audio.play('swap'); this.sel = null; this.re(); }));
    o.push(B(stash ? (wearable(q) && !at(k, slotFor(k, q)) ? ['Wear', 'Anlegen'] : ['Pack', 'Einpacken']) : ['To the locker', 'In den Spind'], () => this.across(), '.go'));
    if (!stash && (this.sel as any).s.in === 'bag' && !item(q.id).w) o.push(B(['Keep safe', 'Sichern'], () => { if (move(k.bag, (this.sel as any).s.i, k.pocket)) { audio.play('cloth'); this.sel = null; this.re(); } else this.full(); }));
    if (stash) o.push(B([`Sell ${sellPrice(q)}`, `Verkaufen ${sellPrice(q)}`], () => { s.stash[(this.sel as any).i] = null; s.marks += sellPrice(q); audio.play('coin'); this.sel = null; this.re(); }));
    return o;
  }

  // ---- Workbench --------------------------------------------------------------
  private cost(c: Record<string, number>, marks = 0) { return h('div.cost', marks ? h('span' + (this.s.marks < marks ? '.miss' : ''), svg(IC.coin), h('b', marks)) : null, Object.entries(c).map(([id, n]) => { const v = have(this.s, id); return h('span' + (v < n ? '.miss' : ''), { title: tr(item(id).name) }, itemIcon(id), h('b', `${Math.min(v, 999)}/${n}`), h('small', tr(item(id).name))); })); }
  private pBench() {
    const s = this.s, T = (id: 'make' | 'guns' | 'home', t: Tx) => h('button' + (this.benchTab === id ? '.on' : ''), { onclick: () => { this.benchTab = id; audio.play('ui'); this.re(); } }, tr(t));
    this.page.append(this.head(['Workbench', 'Werkbank'], h('span.tabs', T('make', ['Make', 'Bauen']), T('guns', ['Weapons', 'Waffen']), T('home', ['Level 4', 'Sohle 4']))));
    if (this.benchTab === 'make') {
      const r = RECIPES[this.craftSel], ok = canPay(s, r.cost), lv = s.up.werkbank >= r.lvl;
      this.page.append(h('div.two', h('section.wide', h('div.scroll', h('div.slots', RECIPES.map((x, i) => slot({ ...mk(x.out), n: x.n }, { sel: i === this.craftSel, off: s.up.werkbank < x.lvl || !canPay(s, x.cost), cls: s.up.werkbank < x.lvl ? 'locked' : undefined, tap: () => { this.craftSel = i; audio.play('ui'); this.re(); } }))))),
        h('section.detail', h('div.scroll', itemInfo({ ...mk(r.out), n: r.n }), this.cost(r.cost)), lv ? h('button.btn.go' + (ok ? '' : '.off'), { onclick: () => { const q = craft(s, r); if (q === 'ok') { audio.play('stamp'); audio.buzz(14); this.say(trf(['{0} made', '{0} gebaut'], tr(item(r.out).name))); } else { audio.play('no'); this.say(q === 'room' ? tr(['No room left', 'Kein Platz mehr']) : tr(['Not enough material', 'Material reicht nicht']), true); } this.re(); } }, tr(['Make it', 'Bauen'])) : h('p.bad', trf(['Needs workbench tier {0}', 'Braucht Werkbank Stufe {0}'], r.lvl)))));
    } else if (this.benchTab === 'guns') {
      const L: Stack[] = [...s.kit.weapons, ...s.kit.bag, ...s.stash].filter((q): q is Stack => !!q && !!item(q.id).w); if (!L.length) { this.page.append(h('p.none', tr(['No weapons in the house. The bench can make you a Sparrow.', 'Keine Waffe im Haus. Die Werkbank kann dir einen Spatz bauen.']))); return; }
      this.gun = Math.min(this.gun, L.length - 1); const w = L[this.gun], nl = (w.lvl ?? 1) + 1, mods = Object.values(ITEMS).filter((d) => d.cat === 'anbau'), ns = WEAPON_UP[nl as 2 | 3];
      this.page.append(h('div.two', h('section.narrow', h('div.scroll', h('div.slots', L.map((q, i) => slot(q, { sel: i === this.gun, cls: 'wide', tap: () => { this.gun = i; audio.play('ui'); this.re(); } }))))),
        h('section.detail', h('div.scroll', itemInfo(w), h('h5', trf(['Attachments {0}/{1}', 'Anbauteile {0}/{1}'], w.mods?.length ?? 0, MAX_MODS)), h('div.mods', mods.map((d) => { const on = w.mods?.includes(d.id), n = have(s, d.id); return h('button.mod' + (on ? '.on' : n ? '' : '.off'), { onclick: () => { if (on ? dropMod(s, w, d.id) : addMod(s, w, d.id)) audio.play('loaded'); else { audio.play('no'); this.say(on ? tr(['No room left', 'Kein Platz mehr']) : n ? tr(['Both places are taken', 'Beide Plätze sind belegt']) : trf(['You have no {0}', '{0} fehlt dir'], tr(d.name)), true); } if (w.mag! > item(w.id).w!.mag * 1.4) w.mag = item(w.id).w!.mag; this.re(); } }, itemIcon(d.id), h('span', tr(d.name)), h('small', on ? tr(['mounted', 'montiert']) : '×' + n)); })), ns ? h('h5', trf(['Improve to level {0}', 'Auf Stufe {0} verbessern'], nl)) : h('h5', tr(['As good as it gets', 'Besser wird sie nicht'])), ns ? this.cost(ns) : null),
          ns ? h('button.btn.go' + (canPay(s, ns) && s.up.werkbank >= nl ? '' : '.off'), { onclick: () => { const q = upWeapon(s, w); if (q === 'ok') { audio.play('stamp'); this.say(tr(['Done. Feels different already.', 'Fertig. Liegt gleich besser in der Hand.'])); } else { audio.play('no'); this.say(q === 'level' ? trf(['Needs workbench tier {0}', 'Braucht Werkbank Stufe {0}'], nl) : tr(['Not enough material', 'Material reicht nicht']), true); } this.re(); } }, tr(['Improve', 'Verbessern'])) : null)));
    } else {
      this.page.append(h('div.scroll.ups', (Object.keys(UPGRADES) as UpId[]).map((id) => { const u = UPGRADES[id], l = s.up[id], max = l >= u.max, ok = !max && s.marks >= u.marks[l - 1] && canPay(s, u.cost[l - 1]); return h('section.upg', h('h3', tr(u.name), h('small', Array.from({ length: u.max }, (_, i) => (i < l ? '■' : '□')).join(''))), h('p', tr(u.desc[l - 1])), max ? h('p.meta', tr(['Fully built', 'Voll ausgebaut'])) : [h('p.nx', '→ ', tr(u.desc[l])), this.cost(u.cost[l - 1], u.marks[l - 1]), h('button.btn.small.go' + (ok ? '' : '.off'), { onclick: () => { const q = upgrade(s, id); if (q === 'ok') { audio.play('stamp'); audio.play('healed', { delay: 0.1 }); this.say(trf(['{0} built', '{0} ausgebaut'], tr(u.name))); } else { audio.play('no'); this.say(tr(['Not enough material or marks', 'Material oder Marken reichen nicht']), true); } this.re(); } }, tr(['Build', 'Ausbauen']))]); })));
    }
  }

  // ---- Bogdan -----------------------------------------------------------------
  private pTrade() {
    const s = this.s, L = shopList(s), e = L.find((q) => q.id === this.shopSel), junk = s.stash.map((q, i) => ({ q, i })).filter((x) => x.q && item(x.q.id).cat === 'wertsache'), sum = junk.reduce((a, x) => a + sellPrice(x.q!), 0), sq = this.sellSel >= 0 ? s.stash[this.sellSel] : null;
    const lines: Tx[] = [['Everything here fell off a lift. Slowly.', 'Das ist alles vom Förderkorb gefallen. Ganz langsam.'], ['I give fair prices. Fair to me.', 'Ich mache faire Preise. Fair für mich.'], ['Gnomes? Always. Do not ask who buys them.', 'Zwerge? Immer. Frag nicht, wer die kauft.'], ['You came back. I had already sold your bed.', 'Du bist wieder da. Dein Bett hatte ich schon verkauft.']];
    this.page.append(this.head(['Bogdan', 'Bogdan'], h('q', tr(lines[s.shop.day % lines.length]))),
      h('div.two', h('section.shop', h('h5', tr(['On the shelf', 'Im Regal'])), h('div.scroll', h('div.goods', L.map((q) => h('button.good' + (q.left <= 0 ? '.out' : s.marks < q.price ? '.poor' : '') + (q.id === this.shopSel ? '.sel' : '') + '.r' + item(q.id).rar, { onclick: () => { this.shopSel = q.id; this.sellSel = -1; audio.play('ui'); this.re(); } }, itemIcon(q.id), h('span', tr(item(q.id).name), q.n > 1 ? ` ×${q.n}` : ''), h('b', q.left > 0 ? q.price : tr(['gone', 'weg']))))))),
        h('section.sell', h('h5', tr(['Your locker', 'Dein Spind']), junk.length ? h('button.btn.small', { onclick: () => { for (const x of junk) s.stash[x.i] = null; s.marks += sum; audio.play('coin'); audio.play('coin', { delay: 0.12, rate: 1.1 }); this.say(trf(['Sold for {0} marks', 'Für {0} Marken verkauft'], sum)); this.sellSel = -1; this.re(); } }, trf(['Sell all valuables {0}', 'Alle Wertsachen {0}'], sum)) : null), h('div.scroll', h('div.slots', s.stash.map((q, i) => (q ? slot(q, { sel: i === this.sellSel, tap: () => { this.sellSel = i; this.shopSel = null; audio.play('ui'); this.re(); } }) : null)))))),
      e ? h('div.foot', itemInfo({ ...mk(e.id), n: e.n }), h('div.acts', h('button.btn.go' + (e.left > 0 && s.marks >= e.price ? '' : '.off'), { onclick: () => { const r = buy(s, e.id); if (r === 'ok') audio.play('coin'); else { audio.play('no'); this.say(tr(r === 'marks' ? ['Not enough marks', 'Zu wenig Marken'] : r === 'room' ? ['No room left', 'Kein Platz mehr'] : ['Sold out until your next raid', 'Bis zum nächsten Einsatz ausverkauft']), true); } this.re(); } }, trf(['Buy for {0}', 'Kaufen für {0}'], e.price))))
        : sq ? h('div.foot', itemInfo(sq), h('div.acts', sq.n > 1 ? h('button.btn', { onclick: () => { const n = Math.floor(sq.n / 2), v = sellPrice({ ...sq, n }); sq.n -= n; s.marks += v; audio.play('coin'); this.re(); } }, tr(['Sell half', 'Hälfte'])) : null, h('button.btn.go', { onclick: () => { s.stash[this.sellSel] = null; s.marks += sellPrice(sq); this.sellSel = -1; audio.play('coin'); this.re(); } }, trf(['Sell for {0}', 'Verkaufen für {0}'], sellPrice(sq))))) : h('div.foot.idle', tr(['The shelf changes after every raid.', 'Das Regal wechselt nach jedem Einsatz.'])));
  }

  // ---- Jobs -------------------------------------------------------------------
  private goal(q: Quest) { const g = q.goal; return g.k === 'bring' ? trf(['Bring {0} × {1}', 'Bring {0} × {1}'], g.n, tr(item(g.id).name)) : g.k === 'kill' ? trf(['Destroy {0} × {1}', 'Zerstöre {0} × {1}'], g.n, g.t === 'any' ? tr(['machine', 'Maschine']) : tr(MACHINES[g.t].name)) : g.k === 'exit' ? trf(g.cond === 'nacht' ? ['Return from {0} night raids', 'Kehre aus {0} Nachteinsätzen zurück'] : ['Return alive', 'Komm lebend zurück'], g.n) : g.k === 'open' ? trf(['Open {0} containers', 'Öffne {0} Behälter'], g.n) : g.k === 'visit' ? trf(['Visit {0} on {1} and return', 'Besuche {0} auf der Karte {1} und kehre zurück'], g.place, tr(MAPS[g.map].name)) : g.k === 'quiet' ? tr(['Return without firing a shot', 'Kehre ohne einen Schuss zurück']) : g.k === 'help' ? trf(['Help {0} raiders', 'Hilf {0} Raidern'], g.n) : trf(['Bring home loot worth {0}', 'Bring Beute im Wert von {0} heim'], (g as any).n); }
  private pBoard() {
    const s = this.s, Q = openQuests(s), done = Object.values(s.quests).filter((q) => q.got).length;
    this.page.append(this.head(['Jobs', 'Aufträge'], h('small', trf(['{0} done', '{0} erledigt'], done))), h('div.scroll.notes', Q.length ? Q.map((q) => { const w = WHO[q.who], n = questN(s, q), g = goalN(q), ok = questDone(s, q); return h('article.job.' + q.who + (ok ? '.ok' : ''), h('header', h('h3', tr(q.name)), h('small', tr(w.name))), h('p', tr(q.text)), h('p.goal', this.goal(q), g > 1 ? h('b', `${n}/${g}`) : null), h('div.pay', svg(IC.coin), h('b', q.marks), (q.items ?? []).map(([id, k]) => h('span', itemIcon(id), k > 1 ? '×' + k : ''))), ok ? h('button.btn.go', { onclick: () => { const r = claim(s, q); if (r === 'ok') { audio.play('stamp'); audio.play('coin', { delay: 0.15 }); audio.buzz([20, 40, 20]); this.say(trf(['{0} says thanks', '{0} sagt danke'], tr(w.name))); } else { audio.play('no'); this.say(tr(['Make room in the locker first', 'Schaff erst Platz im Spind']), true); } this.re(); } }, tr(['Hand in', 'Abgeben'])) : null); }) : h('p.none', tr(['The board is empty. Nobody knows what to do with that.', 'Das Brett ist leer. Damit kann hier keiner umgehen.']))));
  }

  // ---- Archive ----------------------------------------------------------------
  private pArchive() {
    const s = this.s, t = MTYPES[this.arch], known = s.met.includes(t), d = MACHINES[t], H = (a: Tx, b: Tx) => h('div.hp', h('h4', tr(a)), h('p', tr(b)));
    const T = (on: 'm' | 'l' | 'h', l: Tx) => h('button' + (this.help === on ? '.on' : ''), { onclick: () => { this.help = on; audio.play('ui'); this.re(); } }, tr(l));
    this.page.append(this.head(['Archive', 'Archiv'], h('span.tabs', T('m', ['Machines', 'Maschinen']), T('l', ['Letters', 'Briefe']), T('h', ['Handbook', 'Handbuch']))));
    if (this.help === 'l') this.page.append(h('div.scroll.letters',
      h('p.end', s.letters.length === LETTERS.length ? tr(['Hedwig has pinned them up in the lamp room in the right order. Nele reads them standing up. Since then there has been a second cup on her table.', 'Hedwig hat sie in der Lampenstube in der richtigen Reihenfolge aufgehängt. Nele liest sie im Stehen. Seitdem steht auf ihrem Tisch eine zweite Tasse.']) : trf(['{0} of {1} found. They hang on posts up there. What you have read stays read, even if you do not come back.', '{0} von {1} gefunden. Sie hängen da oben an Pfosten. Was du gelesen hast, bleibt gelesen, auch wenn du nicht zurückkommst.'], s.letters.length, LETTERS.length)),
      LETTERS.map((l) => s.letters.includes(l.id) ? h('article', h('small', tr(l.who)), h('p', tr(l.text))) : h('article.unk', h('small', trf(['Somewhere: {0}', 'Irgendwo: {0}'], tr(MAPS[l.map].name)))))));
    else if (this.help === 'h') this.page.append(h('div.scroll.hand',
      H(['Coming home', 'Heimkommen'], ['Lifts show as triangles on the compass. Call one at its panel, survive the bell, get in and wait for the doors, or start it yourself. Two of them stop running before the raid ends. Hatches are silent but need a key.', 'Förderkörbe sind die Dreiecke im Kompass. Am Schaltkasten rufen, die Glocke überstehen, einsteigen und auf die Türen warten oder selbst abfahren. Zwei davon fahren nicht bis zum Schluss. Luken sind leise, brauchen aber einen Schlüssel.']),
      H(['Standing still', 'Stehen bleiben'], ['Stop for a moment when nothing is after you, and look up. You see much further that way than while walking.', 'Bleib kurz stehen, wenn nichts hinter dir her ist, und heb den Blick. So siehst du viel weiter als im Gehen.']),
      H(['Crows', 'Krähen'], ['They sit until somebody comes. If they go up over there, somebody is over there. If they go up in front of you, that somebody is you. Sneaking past does not bother them.', 'Sie sitzen, bis jemand kommt. Fliegen sie da drüben auf, ist da drüben jemand. Fliegen sie vor dir auf, bist du dieser Jemand. Schleichen stört sie nicht.']),
      H(['When the place wakes up', 'Wenn der Ort aufwacht'], ['Once per raid something big happens: the excavator runs and swallows every sound, the sea comes back over the mud, or the estate gets its power back. You get a few seconds of warning.', 'Einmal pro Einsatz passiert etwas Großes: Der Bagger läuft und schluckt jedes Geräusch, das Meer kommt zurück aufs Watt, oder die Siedlung hat wieder Strom. Ein paar Sekunden vorher merkst du es.']),
      s.set.hard ? null : H(['What you lose', 'Was du verlierst'], ['If you do not make it, Hedwig’s people carry you down. Weapons, shield and pack you went up with come back. What was in the bag and what you found stays up there, except for the inside pocket. You are paid for the shift either way.', 'Wenn du es nicht schaffst, tragen Hedwigs Leute dich runter. Waffen, Schild und Rucksack, mit denen du hoch bist, kommen mit. Was in der Tasche war und was du gefunden hast, bleibt oben, bis auf die Innentasche. Lohn für die Schicht gibt es trotzdem.']),
      s.set.hard ? null : H(['Taking a beating', 'Einstecken'], ['Six calm seconds and your health starts to come back. If you go down, the big button gets you up again, once per raid, twice on a quiet shift.', 'Nach sechs ruhigen Sekunden kommt dein Leben langsam zurück. Gehst du zu Boden, bringt dich der große Knopf wieder hoch, einmal pro Einsatz, in ruhigen Schichten zweimal.']),
      H(['Pillbugs', 'Asseln'], ['They rear up before they jump. If one hangs on to you, press the big red button, roll, or shake the left stick. It lands on its back, and the belly is soft.', 'Sie bäumen sich auf, bevor sie springen. Hängt eine an dir, drück den großen roten Knopf, roll dich ab oder rüttle am linken Daumen. Sie landet auf dem Rücken, und der Bauch ist weich.']),
      !s.set.hard ? null : H(['What you lose', 'Was du verlierst'], ['Die up there and everything on you stays there, except what is in your inside pocket. Hedwig always lends you a poor kit.', 'Wer oben stirbt, lässt alles dort, bis auf den Inhalt der Innentasche. Eine schlechte Ausrüstung leiht dir Hedwig immer.']),
      H(['Being seen', 'Gesehen werden'], ['Crouch, stay in shadow, use bushes. Lamps, running and shooting give you away. The arc around you fills as someone gets suspicious: white, amber, red.', 'Duck dich, bleib im Schatten, nutze Büsche. Lampe, Rennen und Schüsse verraten dich. Der Bogen um dich füllt sich, wenn jemand Verdacht schöpft: weiß, gelb, rot.']),
      H(['Being heard', 'Gehört werden'], ['Everything makes noise with a real range. Sneaking carries 4 metres, running over 20, a Longwood more than 60. The compass swells where you hear something.', 'Jedes Geräusch hat eine echte Reichweite. Schleichen trägt wenige Meter, Rennen über 20, ein Langholz mehr als 60. Der Kompass schwillt an, wo du etwas hörst.']),
      H(['Machines', 'Maschinen'], ['Plates stop bullets. Look for the amber crosshair. Lure Rollers into walls, circle behind Sentries and Burners, break a Riveter’s jets. Running away is a plan too.', 'Platten halten Kugeln auf. Achte auf das gelbe Fadenkreuz. Lock Walzen gegen Wände, geh Posten und Brennern in den Rücken, zerstör dem Nieter die Düsen. Weglaufen ist auch ein Plan.']),
      H(['Other raiders', 'Andere Raider'], ['Some shoot, some hide, some help. Lower your gun, use the speech button, and see. People remember: help raises your reputation, murder ruins it.', 'Manche schießen, manche verstecken sich, manche helfen. Waffe runter, Sprechtaste, abwarten. Es spricht sich herum: Hilfe hebt deinen Ruf, Mord ruiniert ihn.']),
      H(['The canary', 'Der Kanarienvogel'], ['It sings while the air is clean. When it stops, a machine is close, even if you see none.', 'Er singt, solange die Luft rein ist. Wenn er aufhört, ist eine Maschine in der Nähe, auch wenn du keine siehst.'])));
    else this.page.append(h('div.arch', h('div.strip.scroll', MTYPES.map((m, i) => h('button' + (i === this.arch ? '.on' : '') + (s.met.includes(m) ? '' : '.unk'), { onclick: () => { this.arch = i; audio.play('ui'); this.re(); } }, h('img', { src: PORTRAIT[m], alt: '' })))), h('div.big' + (known ? '' : '.unk'), h('img', { src: PORTRAIT[t], alt: '' })), h('div.txt.scroll', h('h3', known ? tr(d.name) : tr(['Not seen yet', 'Noch nicht gesehen'])), known ? [h('p', tr(d.what)), h('h5', tr(['Weak spot', 'Schwachstelle'])), h('p', tr(d.weakness)), h('h5', tr(['Advice', 'Rat'])), h('p', tr(d.tip)), h('p.meta', trf(['Destroyed: {0}', 'Zerstört: {0}'], s.kills[t] ?? 0))] : h('p', tr(['Paschulke has only heard it through the ceiling. Go and look at one. From a distance.', 'Paschulke hat sie bisher nur durch die Decke gehört. Sieh dir eine an. Von weitem.'])))));
  }

  // ---- Settings ---------------------------------------------------------------
  private pOffice() {
    const s = this.s, o = s.set, ch = () => { this.onSet(); this.save(); };
    const seg = <T,>(v: T, L: [T, string][], f: (v: T) => void) => h('span.tabs', L.map(([k, t]) => h('button' + (k === v ? '.on' : ''), { onclick: () => { f(k); audio.play('ui'); ch(); this.build(); } }, t)));
    const vol = (k: 'master' | 'music' | 'sfx') => h('input.tap', { type: 'range', min: 0, max: 100, value: Math.round(o[k] * 100), oninput: (e: Event) => { o[k] = +(e.target as HTMLInputElement).value / 100; ch(); }, onchange: () => audio.play('pick') }), yn: [boolean, string][] = [[true, tr(['On', 'An'])], [false, tr(['Off', 'Aus'])]];
    const row = (l: Tx, c: Node) => h('div.row', h('label', tr(l)), c);
    this.page.append(this.head(['Settings', 'Optionen']), h('div.scroll.opts',
      row(['Language', 'Sprache'], seg<Lang>(o.lang, [['en', 'English'], ['de', 'Deutsch']], (v) => { o.lang = v; setLang(v); document.documentElement.lang = v; })),
      row(['Shift', 'Schicht'], seg(o.hard, [[false, tr(['Normal', 'Normal'])], [true, tr(['Hard', 'Hart'])]], (v) => { o.hard = v; })), h('p.meta', o.hard ? tr(['No second chance, everything you wear is at stake', 'Keine zweite Chance, alles was du trägst steht auf dem Spiel']) : tr(['Health returns, gear comes home', 'Leben kommt zurück, Ausrüstung bleibt dir'])),
      row(['Auto fire', 'Selbst schießen'], seg(o.auto, yn, (v) => { o.auto = v; })),
      row(['Graphics', 'Grafik'], seg(o.quality, [[-1, 'Auto'], [0, tr(['Low', 'Niedrig'])], [1, tr(['Medium', 'Mittel'])], [2, tr(['High', 'Hoch'])]], (v) => { o.quality = v as any; })),
      row(['Volume', 'Lautstärke'], vol('master')), row(['Music', 'Musik'], vol('music')), row(['Sounds', 'Geräusche'], vol('sfx')),
      row(['Vibration', 'Vibration'], seg(o.haptics, yn, (v) => { o.haptics = v; })), row(['Sticks', 'Daumen'], seg(o.left, [[false, tr(['Fire right', 'Rechts schießen'])], [true, tr(['Fire left', 'Links schießen'])]], (v) => { o.left = v; })), row(['Hints', 'Hinweise'], seg(o.hints, yn, (v) => { o.hints = v; if (v) for (const k of Object.keys(s.seen)) if (k.startsWith('t_')) delete s.seen[k]; })),
      !isStandalone() && screenState.touch ? row(['Fullscreen', 'Vollbild'], canFullscreen() ? h('button.btn.small', { onclick: () => goFullscreen() }, tr(['Switch on', 'Einschalten'])) : h('small', tr(['On an iPhone: Share, then “Add to Home Screen”. It opens without browser bars from there.', 'Auf dem iPhone: Teilen, dann „Zum Home-Bildschirm“. Von dort öffnet es ohne Browserleisten.']))) : null,
      row(['Progress', 'Spielstand'], this.wipeAsk ? h('span', h('button.btn.small.bad', { onclick: () => { wipe(); location.reload(); } }, tr(['Yes, delete everything', 'Ja, alles löschen'])), ' ', h('button.btn.small', { onclick: () => { this.wipeAsk = false; this.re(); } }, tr(['Keep it', 'Behalten']))) : h('button.btn.small', { onclick: () => { this.wipeAsk = true; this.re(); } }, tr(['Start over', 'Neu anfangen']))),
      h('p.meta', trf(['{0} raids, {1} returned, best haul {2}', '{0} Einsätze, {1} Mal zurück, beste Beute {2}'], s.raids, s.exits, s.best)), h('p.meta', tr(['All models, sounds and music were made in code for this game. Fonts: Barlow Condensed and Big Shoulders Stencil, SIL Open Font License. Engine: three.js, MIT.', 'Alle Modelle, Geräusche und die Musik sind für dieses Spiel im Code entstanden. Schriften: Barlow Condensed und Big Shoulders Stencil, SIL Open Font License. Engine: three.js, MIT.']))));
  }
}
void stackValue;
