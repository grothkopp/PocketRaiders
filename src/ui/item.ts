import { tr, trf } from '../core/i18n';
import { CAT_NAME, RAR_NAME, item, stackValue, weaponStats, type Stack } from '../data/items';
import { h } from './dom';
import { itemIcon } from './icon';

export interface SlotOpt { sel?: boolean; tap?: (e: Event) => void; ghost?: string; cls?: string; off?: boolean }
export function slot(q: Stack | null, o: SlotOpt = {}): HTMLElement {
  const e = h('button.slot' + (o.cls ? '.' + o.cls : ''), { onclick: o.tap, 'aria-label': q ? tr(item(q.id).name) : o.ghost ?? '' }); if (!q) { e.classList.add('empty'); if (o.ghost) e.append(h('em', o.ghost)); return e; }
  const d = item(q.id); e.classList.add('r' + d.rar); if (o.sel) e.classList.add('sel'); if (o.off) e.classList.add('off'); e.append(itemIcon(q.id)); if (q.n > 1) e.append(h('b', q.n)); if ((q.lvl ?? 1) > 1) e.append(h('u', '+' + (q.lvl! - 1))); if (q.mods?.length) e.append(h('s', q.mods.map(() => h('i')))); return e;
}
const n1 = (x: number) => String(Math.round(x * 10) / 10);
export function statLine(q: Stack): HTMLElement | null {
  const d = item(q.id); if (!d.w) return null; const s = weaponStats(q), it = (a: string, b: string, hot = false) => h('span' + (hot ? '.hot' : ''), h('i', a), b);
  return h('div.stats', it(tr(['Damage', 'Schaden']), s.pellets ? `${s.pellets}×${n1(s.dmg)}` : n1(s.dmg)), it(tr(['Shots/s', 'Schuss/s']), n1(s.rate)), it(tr(['Range', 'Reichweite']), Math.round(s.range) + ' m'), it(tr(['Magazine', 'Magazin']), String(s.mag)), it(tr(['Pierce', 'Durchschlag']), String(s.pen)), it(tr(['Heard at', 'Hörbar']), Math.round(s.noise) + ' m'));
}
export function itemInfo(q: Stack, extra?: Node | string | null): HTMLElement {
  const d = item(q.id); return h('div.info.r' + d.rar, h('h4', tr(d.name), q.n > 1 ? h('small', '×' + q.n) : null, (q.lvl ?? 1) > 1 ? h('small', trf(['Level {0}', 'Stufe {0}'], q.lvl!)) : null), h('p.meta', [tr(CAT_NAME[d.cat]), tr(RAR_NAME[d.rar]), trf(['{0} marks', '{0} Marken'], stackValue(q)), d.w ? tr(item(d.w.ammo).name) : null].filter(Boolean).join(' · ')), h('p', tr(d.desc)), statLine(q), q.mods?.length ? h('p.meta', q.mods.map((m) => tr(item(m).name)).join(', ')) : null, extra);
}
