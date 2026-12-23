import { audio } from '../audio/engine';
import { tr, trf } from '../core/i18n';
import { item } from '../data/items';
import { at, slotFor, syncShield, takeOff, wear, wearable, type Spot } from '../sim/gear';
import { clone, items, put } from '../sim/inv';
import type { Raid } from '../sim/raid';
import { IC, clear, h, svg } from './dom';
import { MEDS, boxName } from './hud';
import { itemInfo, slot } from './item';

/** Looting and rummaging while the world keeps moving. Stepping away closes the box. */
export class BagPanel {
  el = h('div.bagp.panel'); open = false; private sel: Spot | null = null; private key = ''; private boxed = false; used: string | null = null;
  constructor(private R: Raid, private toast: (t: string, cls?: string) => void, private onChange: (open: boolean) => void) {}
  show() { if (this.open) return this.hide(); this.open = true; this.sel = null; this.key = ''; this.boxed = !!this.R.player.openBox; this.el.classList.add('on'); audio.play('cloth', { vol: 0.5 }); this.onChange(true); this.update(); }
  hide() { if (!this.open) return; this.open = false; this.R.player.openBox = null; this.el.classList.remove('on'); this.onChange(false); }
  update() {
    const p = this.R.player, b = p.openBox; if (b && !this.open) { this.show(); return; } if (!this.open) return; if (this.boxed && !b) { this.boxed = false; this.hide(); return; } if (b) this.boxed = true; if (p.dead || p.downed) { this.hide(); return; }
    const k = p.kit, key = JSON.stringify([b?.items, b?.shown, k, this.sel, p.cur]); if (key === this.key) return; this.key = key;
    const old = this.el.querySelector('.own')?.scrollTop ?? 0; clear(this.el); const close = h('button.x', { onclick: () => this.hide(), 'aria-label': 'close' }, svg(IC.close));
    if (b) {
      const left = b.items.some((q, i) => q && i < b.shown), done = b.shown >= b.items.length, none = done && !b.items.some((q) => q);
      this.el.append(h('div.box', h('header', h('h3', boxName(b.type)), left ? h('button.btn.small', { onclick: () => this.all() }, tr(['Take all', 'Alles nehmen'])) : h('small', none ? tr(['Empty', 'Leer']) : done ? '' : tr(['Searching …', 'Durchsuche …']))), h('div.slots', b.items.map((q, i) => (i < b.shown ? slot(q, { cls: 'pop', tap: () => this.grab(i) }) : h('div.slot.unk' + (i === b.shown ? '.now' : '')))))));
    }
    const S = (s: Spot, ghost = '') => { const q = at(k, s); return slot(q, { ghost, sel: !!this.sel && JSON.stringify(this.sel) === JSON.stringify(s), cls: s.in.startsWith('w') ? 'wide' : s.in === 'pocket' ? 'pocket' : undefined, tap: () => this.tap(s) }); };
    const q = this.sel && at(k, this.sel);
    this.el.append(h('div.own.scroll', h('div.slots', S({ in: 'w0' }, tr(['Weapon', 'Waffe'])), S({ in: 'w1' }, tr(['Weapon', 'Waffe'])), S({ in: 'shield' }, tr(['Shield', 'Schild'])), S({ in: 'pack' }, tr(['Pack', 'Sack']))), h('div.slots', k.bag.map((_, i) => S({ in: 'bag', i })), k.pocket.map((_, i) => S({ in: 'pocket', i }, tr(['safe', 'sicher']))))),
      q ? h('div.pick', itemInfo(q), h('div.acts', this.acts(this.sel!).map(([t, f, c]) => h('button.btn.small' + (c ?? ''), { onclick: f }, t)))) : h('div.pick.idle', b ? tr(['Tap to take. Walking away closes it.', 'Antippen zum Nehmen. Weggehen schließt.']) : tr(['Tap an item to use, wear or drop it.', 'Gegenstand antippen: benutzen, anlegen, ablegen.'])), close);
    const own = this.el.querySelector('.own'); if (own) own.scrollTop = old;
  }
  private tap(s: Spot) { audio.play('ui'); const q = at(this.R.player.kit, s); if (!q) { this.sel = null; return; } if (this.sel && JSON.stringify(this.sel) === JSON.stringify(s)) { this.sel = null; return; } this.sel = s; }
  private grab(i: number) { const p = this.R.player, b = p.openBox; if (!b) return; const n = b.items[i], r = this.R.grab(p, b, i); if (r === 'ok') { audio.play('pick', { vol: 0.7 }); audio.buzz(8); if (n && !b.items.some((q) => q) && b.shown >= b.items.length) this.hide(); } else if (r === 'full') { audio.play('no', { vol: 0.6 }); this.toast(tr(['No room left', 'Kein Platz mehr']), 'bad'); } syncShield(p); }
  private all() { const b = this.R.player.openBox; if (!b) return; let full = false; for (let i = 0; i < b.shown; i++) if (b.items[i] && this.R.grab(this.R.player, b, i) === 'full') full = true; audio.play('pick', { vol: 0.8 }); if (full) this.toast(tr(['No room left', 'Kein Platz mehr']), 'bad'); syncShield(this.R.player); if (b.shown >= b.items.length && !b.items.some((q) => q)) this.hide(); }
  private acts(s: Spot): [string, () => void, string?][] {
    const p = this.R.player, k = p.kit, q = at(k, s)!, o: [string, () => void, string?][] = [], bag = s.in === 'bag' || s.in === 'pocket';
    if (bag && MEDS.includes(q.id)) o.push([tr(['Use', 'Benutzen']), () => { this.used = q.id; this.hide(); }, '.go']);
    if (bag && wearable(q)) o.push([slotFor(k, q, p.cur).in !== 'pack' && at(k, slotFor(k, q, p.cur)) ? tr(['Swap in', 'Tauschen']) : tr(['Wear', 'Anlegen']), () => { const sl = s.in === 'bag' ? k.bag : k.pocket, i = (s as { i: number }).i; sl[i] = null; for (const r of wear(k, q, p.cur)) { const l = put(k.bag, r); if (l) this.R.dropItem(p, { ...clone(r), n: l }); } p.act = null; p.swapT = 0.4; if (!p.weapon && k.weapons[1 - p.cur]) p.cur = (1 - p.cur) as 0 | 1; syncShield(p); audio.play('swap'); this.sel = null; }, '.go']);
    if (!bag && s.in !== 'pack') o.push([tr(['Take off', 'Ablegen']), () => { const c = clone(q); if (put(k.bag, c)) { audio.play('no'); this.toast(tr(['No room left', 'Kein Platz mehr']), 'bad'); return; } takeOff(k, s); p.act = null; if (!p.weapon && k.weapons[1 - p.cur]) p.cur = (1 - p.cur) as 0 | 1; syncShield(p); this.sel = null; }]);
    if (s.in === 'bag' && item(q.id).w === undefined && k.pocket.some((x) => !x)) o.push([tr(['Keep safe', 'Sichern']), () => { if (!put(k.pocket, q)) { k.bag[(s as { i: number }).i] = null; this.sel = null; audio.play('cloth', { vol: 0.6 }); } }]);
    if (s.in === 'pocket') o.push([tr(['To the bag', 'In die Tasche']), () => { if (!put(k.bag, q)) { k.pocket[(s as { i: number }).i] = null; this.sel = null; } }]);
    o.push([tr(['Drop', 'Fallen lassen']), () => { const d = takeOff(k, s); if (!d) { this.toast(tr(['Empty the pack first', 'Erst den Rucksack leeren']), 'bad'); return; } p.act = null; this.R.dropItem(p, d); if (!p.weapon && k.weapons[1 - p.cur]) p.cur = (1 - p.cur) as 0 | 1; syncShield(p); this.sel = null; }]);
    return o;
  }
}
void items; void trf;
