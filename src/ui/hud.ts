import { audio } from '../audio/engine';
import { tr, trf, type Tx } from '../core/i18n';
import { TAU, clamp, clamp01, damp, lerp, smooth, wrapA, yawOf } from '../core/math';
import { onResize, screenState, unit } from '../core/screen';
import { item } from '../data/items';
import { EMOTES, LINES, type LineKey } from '../data/lines';
import { MACHINES } from '../data/machines';
import { placeName } from '../data/names';
import type { Input } from '../game/input';
import { count } from '../sim/inv';
import { Raid } from '../sim/raid';
import type { Raider } from '../sim/raider';
import type { Ev, Machine } from '../sim/types';
import type { GameView } from '../view/game3d';
import { IC, clear, h, svg } from './dom';
import { itemIcon } from './icon';

const INK = '#ece6d6', RED = '#d4452a', AMB = '#e0a63c', GRN = '#8fc7a0';
export const MEDS = ['verband', 'kasten', 'spritze', 'zellpack'], NADES = ['splitter', 'blitz', 'rauch', 'koeder', 'mine'];
const PROMPT: Record<string, Tx> = { loot: ['Search', 'Durchsuchen'], call: ['Call the lift', 'Förderkorb rufen'], go: ['Go down', 'Abfahren'], hatch: ['Open hatch', 'Luke öffnen'], hack: ['Switch off', 'Abschalten'], revive: ['Help up', 'Aufhelfen'], shake: ['Throw it off!', 'Abwerfen!'], up: ['Get up!', 'Aufstehen!'], letter: ['Read', 'Lesen'] };
const BOX: Record<string, Tx> = { kiste: ['Crate', 'Kiste'], spind: ['Locker', 'Spind'], schrank: ['Cupboard', 'Schrank'], medi: ['Medicine cabinet', 'Medizinschrank'], waffen: ['Weapon case', 'Waffenkiste'], koffer: ['Suitcase', 'Koffer'], auto: ['Boot', 'Kofferraum'], technik: ['Tech cabinet', 'Technikschrank'], rucksack: ['Backpack', 'Rucksack'], wrack: ['Wreck', 'Wrack'] };
export const boxName = (t: string) => tr(BOX[t]);
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export interface HudActs { interact(): void; heal(): void; throwTap(): void; openBag(): void; openMap(): void; pause(): void; emote(id: string): void }
/** What is on the screen during a raid. Kept thin on purpose: it only speaks up when something matters. */
export class Hud {
  el: HTMLElement; private cv: HTMLCanvasElement; private g: CanvasRenderingContext2D; private cmp: HTMLCanvasElement; private cg: CanvasRenderingContext2D;
  private b: Record<string, HTMLElement> = {}; private bubbles = new Map<number, { el: HTMLElement; t: number }>(); private top: HTMLElement; private toastEl: HTMLElement; private hintEl: HTMLElement; private vit: HTMLElement; private bars: HTMLElement[] = []; private hpN: HTMLElement; private bird: HTMLElement; private clock: HTMLElement; private wpn: HTMLElement; private emo: HTMLElement; private nadeMenu: HTMLElement;
  private key: Record<string, string> = {}; private hpS = 100; private hpT = 0; throwAim: { dx: number; dy: number } | null = null; nade = ''; pickNade: string | null = null; private hintT = 0; private toasts: { el: HTMLElement; t: number }[] = []; private pr = 1; marks: { x: number; z: number; name: string }[] = []; edge = true; private crouchOn = false; objective = '';

  constructor(private V: GameView, private R: Raid, private inp: Input, private acts: HudActs) {
    const btn = (id: string, ic: string, cls = '', lab?: string) => { const e = h('button.hb.' + id + (cls ? '.' + cls : ''), { 'aria-label': lab ?? id }, svg(ic)); this.b[id] = e; return e; };
    this.cv = h('canvas.hudcv') as HTMLCanvasElement; this.g = this.cv.getContext('2d')!; this.cmp = h('canvas.compass') as HTMLCanvasElement; this.cg = this.cmp.getContext('2d')!;
    this.clock = h('div.clock'); this.toastEl = h('div.toasts'); this.hintEl = h('div.hint'); this.hpN = h('b'); this.bird = h('div.bird', svg(IC.bird));
    this.vit = h('div.vit', this.bird, h('div.vbars', (this.bars = [h('i.sh'), h('i.hp'), h('i.st')]).map((q, i) => h('div.vb.v' + i, i === 1 ? h('i.gh') : null, q))), this.hpN);
    this.wpn = h('button.wpn', { 'aria-label': 'swap weapon' }); this.emo = h('div.emo', EMOTES.map((e) => h('button' + (e.id === 'schicht' ? '.last' : ''), { onpointerdown: (v: Event) => { v.stopPropagation(); v.preventDefault(); acts.emote(e.id); this.emo.classList.remove('open'); } }, tr(e.label)))); this.nadeMenu = h('div.nades');
    const ia = btn('interact', IC.hand); ia.append(h('span'));
    const heal = btn('heal', IC.heal), thr = btn('throw', IC.bang); for (const q of [heal, thr]) q.append(h('span'));
    this.el = h('div.hud', this.cv, h('div.top', this.cmp, this.clock), this.toastEl, this.hintEl, this.vit, this.wpn, ia, heal, thr, btn('roll', IC.roll), btn('crouch', IC.crouch), btn('reload', IC.reload), btn('bagb', IC.bag, 'sm'), btn('talk', IC.talk, 'sm'), btn('lamp', IC.lamp, 'sm'), btn('pause', IC.pause, 'sm'), this.emo, this.nadeMenu);
    this.top = this.el;
    const I = inp; I.button({ id: 'interact', el: ia, down: () => acts.interact() }); I.button({ id: 'heal', el: heal, down: () => acts.heal() });
    I.button({ id: 'roll', el: this.b.roll, down: () => I.once.add('Space') }); I.button({ id: 'crouch', el: this.b.crouch, down: () => { I.crouch = !I.crouch; } }); I.button({ id: 'reload', el: this.b.reload, down: () => I.once.add('KeyR') }); I.button({ id: 'swap', el: this.wpn, down: () => I.once.add('KeyQ') });
    I.button({ id: 'bagb', el: this.b.bagb, up: () => acts.openBag() }); I.button({ id: 'pause', el: this.b.pause, up: () => acts.pause() }); I.button({ id: 'lamp', el: this.b.lamp, down: () => I.once.add('KeyF') }); I.button({ id: 'talk', el: this.b.talk, down: () => this.emo.classList.toggle('open') });
    I.button({ id: 'map', el: this.cmp, up: () => acts.openMap() });
    let held = 0; I.button({ id: 'throw', el: thr, down: () => { held = window.setTimeout(() => { if (!this.throwAim) this.openNades(); }, 380); }, drag: (dx, dy, end, moved) => { if (moved) clearTimeout(held); if (!moved) return; this.throwAim = { dx, dy }; if (end) { this.pickNade = this.nade; } }, up: () => { clearTimeout(held); if (this.nadeMenu.classList.contains('open')) return; if (!this.throwAim) acts.throwTap(); } });
    onResize(() => this.size()); this.size(); void this.top;
  }
  private openNades() { const k = this.R.player.kit; clear(this.nadeMenu); for (const id of NADES) { const n = count(k.bag, id) + count(k.pocket, id); if (n) this.nadeMenu.append(h('button', { onpointerdown: (e: Event) => { e.stopPropagation(); e.preventDefault(); this.nade = id; this.nadeMenu.classList.remove('open'); this.key.nade = ''; } }, itemIcon(id), h('span', n))); } this.nadeMenu.classList.add('open'); }
  size() { this.pr = Math.min(2, devicePixelRatio || 1); const { w, h: H } = screenState; this.cv.width = w * this.pr; this.cv.height = H * this.pr; const u = unit(); this.cmp.width = Math.min(430 * u, w * 0.48) * this.pr; this.cmp.height = 48 * u * this.pr; this.cmp.style.width = this.cmp.width / this.pr + 'px'; this.cmp.style.height = this.cmp.height / this.pr + 'px'; }
  toast(text: string, cls = '') { const e = h('div' + (cls ? '.' + cls : ''), text); this.toastEl.append(e); this.toasts.push({ el: e, t: 0 }); if (this.toasts.length > 3) this.toasts.shift()!.el.remove(); }
  hint(text: string, sec = 7) { this.hintEl.textContent = text; this.hintEl.classList.add('on'); this.hintT = sec; }
  /** A found letter: stays long enough to read, a tap puts it away. */
  letter(who: string, text: string, count: string) { this.sheet?.remove(); const e = h('div.brief', h('small', who, h('b', count)), h('p', text)); e.addEventListener('pointerdown', (v) => { v.stopPropagation(); v.preventDefault(); e.remove(); this.sheet = null; }); this.el.append(e); this.sheet = e; this.sheetT = Math.max(9, text.length / 13); }
  private sheet: HTMLElement | null = null; private sheetT = 0;
  get hinting() { return this.hintT > 0; }
  private set(k: string, v: string, f: (v: string) => void) { if (this.key[k] !== v) { this.key[k] = v; f(v); } }

  event(e: Ev) {
    const p = this.R.player;
    if (e.t === 'say') { const r = this.R.raider(e.id); if (!r || (!this.V.visible(e.id) && Math.hypot(r.x - p.x, r.z - p.z) > 14)) return; let b = this.bubbles.get(e.id); if (!b) { b = { el: h('div.bub'), t: 0 }; this.el.append(b.el); this.bubbles.set(e.id, b); } b.t = 0; b.el.textContent = tr(LINES[e.key as LineKey][e.n]); b.el.classList.toggle('me', e.id === p.id); }
  }

  update(dt: number) {
    const R = this.R, p = R.player, k = p.kit, I = this.inp, touch = screenState.touch && !I.mouse.seen;
    this.set('touch', String(touch) + I.leftHanded, () => { this.el.classList.toggle('desk', !touch); this.el.classList.toggle('lefty', I.leftHanded); });
    // vitals
    if (p.hp < this.hpS) this.hpT = 0.5; this.hpT -= dt; if (this.hpT < 0) this.hpS = damp(this.hpS, p.hp, 5, dt); if (p.hp > this.hpS) this.hpS = p.hp;
    const hp = p.downed ? (p.bleed / 22) * 100 : p.hp; this.bars[0].style.width = (p.shieldMax ? (p.shield / p.shieldMax) * 100 : 0) + '%'; this.bars[1].style.width = hp + '%'; (this.bars[1].previousSibling as HTMLElement).style.width = (p.downed ? 0 : this.hpS) + '%'; this.bars[2].style.width = p.stam + '%';
    this.set('hpn', String(Math.ceil(hp)), (v) => (this.hpN.textContent = v)); this.set('vcls', [p.shieldMax ? 'hs' : '', p.hp < 35 ? 'low' : '', p.downed ? 'down' : '', p.stam < 24 ? 'tired' : '', p.stam > 98 ? 'full' : ''].join(' '), (v) => (this.vit.className = 'vit ' + v)); this.bars[0].parentElement!.style.width = p.shieldMax ? (p.shieldMax / 105) * 100 + '%' : '0';
    this.set('bird', String(this.V.canarySilent), (v) => this.bird.classList.toggle('mute', v === 'true'));
    // weapon
    const w = p.weapon, s = p.stats, o = k.weapons[1 - p.cur], am = s ? count(k.bag, s.ammo) + count(k.pocket, s.ammo) : 0;
    this.set('wpn', (w ? w.id + w.mods?.join() : '-') + (o?.id ?? '-') + (s ? w!.mag + '/' + am : ''), () => { clear(this.wpn); if (o) this.wpn.append(h('div.w2', itemIcon(o.id))); this.wpn.append(h('div.w1', w ? itemIcon(w.id) : null), h('div.am' + (w && w.mag! <= Math.ceil(s!.mag * 0.25) ? '.lo' : ''), h('b', w ? w.mag! : '–'), h('span', w ? am : ''))); });
    this.b.reload.classList.toggle('need', !!w && !!s && w.mag! <= s.mag * 0.3 && am > 0); this.b.reload.classList.toggle('off', !w || !s || w.mag! >= s.mag || am <= 0);
    if (!this.nade || !(count(k.bag, this.nade) + count(k.pocket, this.nade))) this.nade = NADES.find((q) => count(k.bag, q) + count(k.pocket, q)) ?? '';
    const nn = this.nade ? count(k.bag, this.nade) + count(k.pocket, this.nade) : 0; this.set('nade', this.nade + nn, () => { const e = this.b.throw; e.classList.toggle('gone', !nn); if (nn) { e.replaceChildren(itemIcon(this.nade), h('span', nn)); } });
    const med = bestMed(p), mn = med ? count(k.bag, med) + count(k.pocket, med) : 0; this.set('med', (med ?? '') + mn, () => { const e = this.b.heal; e.classList.toggle('gone', !mn); if (mn) e.replaceChildren(itemIcon(med!), h('span', mn)); }); this.b.heal.classList.toggle('need', !!med && (p.downed || p.hp < 45)); 
    if (this.crouchOn !== I.crouch) { this.crouchOn = I.crouch; this.b.crouch.classList.toggle('act', I.crouch); }
    this.b.lamp.classList.toggle('act', p.light);
    // context button
    const pr = p.act || p.openBox ? null : R.prompt(p), pk = pr ? pr.kind + (pr.blocked ?? '') + (pr.kind === 'loot' ? pr.ref.type : '') : ''; this.set('prompt', pk, () => { const e = this.b.interact; e.classList.toggle('gone', !pr); e.classList.toggle('no', !!pr?.blocked); e.classList.toggle('sos', pr?.kind === 'shake' || pr?.kind === 'up'); if (pr) (e.lastChild as HTMLElement).textContent = pr.blocked ? tr(['Needs a hatch key', 'Notschlüssel fehlt']) : pr.kind === 'loot' ? boxName(pr.ref.type) : tr(PROMPT[pr.kind]); });
    const near = R.raiders.some((r) => r !== p && !r.dead && !r.gone && this.V.visible(r.id) && Math.hypot(r.x - p.x, r.z - p.z) < 17); const big = !!R.o.knows && R.machines.some((m) => m.type === 'ober' && !m.dead && Math.hypot(m.x - p.x, m.z - p.z) < 46); this.set('big', String(big), (v) => this.emo.classList.toggle('knows', v === 'true')); if (this.sheet) { this.sheetT -= dt; if (this.sheetT < 0) { this.sheet.remove(); this.sheet = null; } } this.b.talk.classList.toggle('gone', !near && !big); if (!near && !big) this.emo.classList.remove('open');
    this.b.roll.classList.toggle('need', !!p.latched); this.el.classList.toggle('caught', !!p.latched);
    // clock
    const left = R.duration - R.time, called = R.exits.find((e) => (e.state === 'called' || e.state === 'open') && Math.hypot(e.spot.x - p.x, e.spot.z - p.z) < 60); this.set('clock', called ? (called.state === 'called' ? 'c' + Math.ceil(R.E.call - called.t) : 'o' + Math.ceil(Raid.OPEN - called.t)) : mmss(left), (v) => { this.clock.textContent = called ? (called.state === 'called' ? trf(['Lift in {0} s', 'Korb in {0} s'], v.slice(1)) : trf(['Lift leaves in {0} s', 'Korb fährt in {0} s'], v.slice(1))) : v; }); this.clock.className = 'clock' + (called ? ' lift' : left < 120 ? ' late' : '');
    if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0) this.hintEl.classList.remove('on'); }
    for (const t of [...this.toasts]) { t.t += dt; if (t.t > 4.2) t.el.classList.add('bye'); if (t.t > 4.8) { t.el.remove(); this.toasts.splice(this.toasts.indexOf(t), 1); } }
    // speech
    const q = { x: 0, y: 0, z: 0 }; for (const [id, b] of this.bubbles) { b.t += dt; const r = R.raider(id); if (!r || r.dead || b.t > 3.4) { b.el.remove(); this.bubbles.delete(id); continue; } this.V.stage.project(r.x, r.y + r.height + 0.45, r.z, q); b.el.style.transform = `translate(-50%,-100%) translate(${clamp(q.x, 90, screenState.w - 90)}px,${clamp(q.y, 62, screenState.h - 60)}px)`; b.el.style.opacity = String(clamp01((3.4 - b.t) * 3)); }
    this.draw(dt); this.compass();
  }

  // ---- Drawn overlay ---------------------------------------------------------
  private draw(dt: number) {
    const g = this.g, R = this.R, p = R.player, V = this.V, I = this.inp, u = unit(), S = V.stage; g.setTransform(this.pr, 0, 0, this.pr, 0, 0); g.clearRect(0, 0, screenState.w, screenState.h); if (V.intro > 0.6) return;
    const P = { x: 0, y: 0, z: 0 }, C = { x: 0, y: 0, z: 0 }; S.project(p.x, p.y + 1, p.z, C); g.lineCap = 'round';
    const arc = (x: number, y: number, r: number, a: number, w: number, col: string, lw: number, al = 1) => { g.globalAlpha = al; g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, a - w, a + w); g.stroke(); };
    const scr = (yaw: number) => Math.atan2(Math.cos(yaw) * 0.72, Math.sin(yaw));
    // who is about to notice the player
    const aware = (e: Raider | Machine, aw: number, hot: boolean, hgt: number) => { if (aw < 0.08 && !hot) return; const vis = V.visible(e.id), col = hot ? RED : aw > 0.55 ? AMB : INK; if (vis) { S.project(e.x, e.y + hgt, e.z, P); if (P.x > 10 && P.x < screenState.w - 10 && P.y > 10) { const s = 6 * u; g.globalAlpha = hot ? 0.95 : 0.35 + aw * 0.6; g.strokeStyle = col; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(P.x - s, P.y - s * 1.5); g.lineTo(P.x, P.y - s * 0.4); g.lineTo(P.x + s, P.y - s * 1.5); g.stroke(); if (!hot) { g.fillStyle = col; g.beginPath(); g.arc(P.x, P.y - s * 2.1, 1.6 * u, 0, TAU); g.fill(); } } } if (Math.hypot(e.x - p.x, e.z - p.z) < 40) arc(C.x, C.y, 60 * u, scr(yawOf(e.x - p.x, e.z - p.z)), 0.08 + clamp01(aw) * 0.2, col, (hot ? 2.6 : 2) * u, hot ? 0.55 : 0.2 + aw * 0.5); };
    for (const m of R.machines) { if (m.dead || m.off) continue; const t = m.tracks.get(p.id), hot = m.alert === 2 && m.target === p.id; if (t || hot) aware(m, t?.aw ?? 0, hot, m.type === 'steiger' ? 4.6 : m.type === 'ober' ? 3 : m.type === 'melder' || m.type === 'nieter' ? 0.9 : 2.6); }
    // names: only what one could really recognise
    g.textAlign = 'center'; g.font = `600 ${11 * u}px "Barlow Condensed"`;
    for (const r of R.raiders) { if (r === p || r.dead || r.gone || !V.visible(r.id)) continue; const d = Math.hypot(r.x - p.x, r.z - p.z), b = R.brains.get(r.id); if (d > 15) continue; const fr = b?.isFriend(p.id), foe = b?.wasHostileTo(p.id); S.project(r.x, r.y + r.height + 0.28, r.z, P); g.globalAlpha = clamp01((15 - d) / 3) * 0.75; g.fillStyle = fr ? GRN : foe ? RED : INK; if (!this.bubbles.has(r.id)) g.fillText(r.name, P.x, P.y); if (r.downed) { g.globalAlpha = 0.9; arc(P.x, P.y - 16 * u, 6 * u, -Math.PI / 2 + (r.bleed / 14) * Math.PI, (r.bleed / 14) * Math.PI, AMB, 2 * u, 0.9); } }
    // reticle on whatever the shot will hit
    if (p.aiming && p.stats) { const a = p.aimPt, sp = p.stats.spread * (1 + p.bloom) * (1 - p.focus * 0.55); if (a) { S.project(a.x, a.y, a.z, P); const s = (6 + sp * 1.4) * u, c = a.weak ? AMB : INK; g.globalAlpha = 0.95; g.strokeStyle = c; g.lineWidth = 1.7 * u; for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { g.beginPath(); g.moveTo(P.x + x * s, P.y + y * s); g.lineTo(P.x + x * (s + 5 * u), P.y + y * (s + 5 * u)); g.stroke(); } if (a.weak) { g.beginPath(); g.arc(P.x, P.y, 2 * u, 0, TAU); g.fillStyle = c; g.fill(); } }
      else { const L = p.stats.range * 0.8, w = R.w.ray(p.x, p.y + 1.3, p.z, p.x + Math.sin(p.yaw) * L, p.y + 1.3, p.z + Math.cos(p.yaw) * L, 4, false); S.project(w.x, w.y, w.z, P); g.globalAlpha = 0.5; g.strokeStyle = INK; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(P.x, P.y, (3 + sp) * u, 0, TAU); g.stroke(); }
      const m0 = 26 * u, dx = P.x - C.x, dy = P.y - C.y, d = Math.hypot(dx, dy) || 1; if (d > m0 * 2) { const q = g.createLinearGradient(C.x, C.y, P.x, P.y); q.addColorStop(0, 'rgba(236,230,214,0)'); q.addColorStop(1, 'rgba(236,230,214,.30)'); g.globalAlpha = 1; g.strokeStyle = q; g.lineWidth = 1 * u; g.setLineDash([5 * u, 6 * u]); g.beginPath(); g.moveTo(C.x + (dx / d) * m0, C.y + (dy / d) * m0); g.lineTo(P.x - (dx / d) * 12, P.y - (dy / d) * 12); g.stroke(); g.setLineDash([]); } }
    for (const q of V.hits) { const a = p.aimPt; if (a) S.project(a.x, a.y, a.z, P); else { P.x = C.x + Math.sin(p.yaw) * 90 * u; P.y = C.y + Math.cos(p.yaw) * 70 * u; } const s = (q.kill ? 13 : 8) * u * (1 + q.t), al = 1 - q.t / 0.35; g.globalAlpha = al; g.strokeStyle = q.kill ? RED : q.weak ? AMB : q.ping ? '#8b9094' : '#fff'; g.lineWidth = (q.kill ? 3 : 2) * u; for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.moveTo(P.x + x * s * 0.5, P.y + y * s * 0.5); g.lineTo(P.x + x * s, P.y + y * s); g.stroke(); } }
    for (const q of V.hurtFrom) if (q.yaw !== null) arc(C.x, C.y, 84 * u, scr(q.yaw), 0.3, RED, 6 * u, clamp01(1.2 - q.t) * 0.9);
    // a pillbug on the back: say what to do right where the eyes are, and where one is about to jump from
    if (p.latched) { const s = 1 + Math.sin(V.time * 14) * 0.05, y = C.y - 66 * u; arc(C.x, C.y, 44 * u, 0, Math.PI, RED, 4 * u, 0.55 + Math.sin(V.time * 14) * 0.35); g.globalAlpha = 1; g.textAlign = 'center'; g.font = `800 ${24 * u * s}px "Big Shoulders Stencil Display","Barlow Condensed"`; g.lineWidth = 5 * u; g.strokeStyle = '#12110fd9'; const t = tr(['THROW IT OFF!', 'WIRF SIE AB!']); g.strokeText(t, C.x, y); g.fillStyle = '#ffd9a0'; g.fillText(t, C.x, y); g.font = `600 ${13 * u}px "Barlow Condensed"`; g.lineWidth = 3.5 * u; const t2 = screenState.touch ? tr(['Big button, roll, or shake the left stick', 'Großer Knopf, Rolle oder linken Daumen rütteln']) : tr(['E, Space, or change direction quickly', 'E, Leertaste oder schnell die Richtung wechseln']); g.strokeText(t2, C.x, y + 17 * u); g.fillStyle = INK; g.fillText(t2, C.x, y + 17 * u); }
    for (const m of R.machines) if (m.type === 'assel' && !m.dead && (m.mode === 'tense' || m.mode === 'wake') && V.visible(m.id)) { S.project(m.x, m.y + 1.15, m.z, P); g.globalAlpha = 0.95; g.textAlign = 'center'; g.font = `800 ${24 * u}px "Barlow Condensed"`; g.lineWidth = 4 * u; g.strokeStyle = '#12110fd9'; g.strokeText('!', P.x, P.y); g.fillStyle = RED; g.fillText('!', P.x, P.y); }
    // progress of whatever the hands are doing
    if (p.act) arc(C.x, C.y, 30 * u, -Math.PI / 2 + (p.act.t / p.act.dur) * Math.PI, (p.act.t / p.act.dur) * Math.PI, INK, 3 * u, 0.9);
    // throwing arc
    if (this.throwAim && this.nade) { const t = throwTarget(p, this.throwAim.dx, this.throwAim.dy); const y0 = p.y + 1.5, y1 = R.w.h(t.x, t.z); g.globalAlpha = 0.85; g.strokeStyle = INK; g.lineWidth = 2 * u; g.setLineDash([4 * u, 6 * u]); g.beginPath(); for (let i = 0; i <= 14; i++) { const k = i / 14; S.project(lerp(p.x, t.x, k), lerp(y0, y1, k) + Math.sin(k * Math.PI) * 2.2, lerp(p.z, t.z, k), P); if (i) g.lineTo(P.x, P.y); else g.moveTo(P.x, P.y); } g.stroke(); g.setLineDash([]); S.project(t.x, y1 + 0.1, t.z, P); const r = ({ splitter: 5, blitz: 6, rauch: 4.6, koeder: 1.2, mine: 1 } as Record<string, number>)[this.nade]; S.project(t.x + r, y1 + 0.1, t.z, C); const rx = Math.abs(C.x - P.x); g.globalAlpha = 0.6; g.beginPath(); g.ellipse(P.x, P.y, rx, rx * 0.72, 0, 0, TAU); g.stroke(); }
    // sticks
    if (screenState.touch) {
      const rad = 52 * u, L = I.L, r = I.R; if (L.on) { g.globalAlpha = 0.28; g.strokeStyle = INK; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(L.x, L.y, rad, 0, TAU); g.stroke(); if (L.k > 1) { g.globalAlpha = L.hot ? 0.8 : 0.35; g.strokeStyle = L.hot ? AMB : INK; g.beginPath(); g.arc(L.x, L.y, rad * 1.28, 0, TAU); g.stroke(); } g.globalAlpha = 0.35; g.fillStyle = INK; g.beginPath(); g.arc(L.x + L.dx, L.y + L.dy, 20 * u, 0, TAU); g.fill(); }
      const lx = I.leftHanded ? 130 * u + screenState.sl : screenState.w - 130 * u - screenState.sr, X = r.on ? r.x : lx, Y = r.on ? r.y : screenState.h - 112 * u; g.globalAlpha = r.on ? 0.35 : 0.16; g.strokeStyle = INK; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(X, Y, rad * 0.8, 0, TAU); g.stroke(); if (r.on) { g.globalAlpha = r.hot ? 0.9 : 0.3; g.strokeStyle = r.hot ? RED : INK; g.lineWidth = (r.hot ? 3 : 1.5) * u; g.beginPath(); g.arc(X, Y, rad * 1.16, 0, TAU); g.stroke(); g.globalAlpha = 0.4; g.fillStyle = r.hot ? RED : INK; g.beginPath(); g.arc(X + r.dx, Y + r.dy, 20 * u, 0, TAU); g.fill(); } else { g.globalAlpha = 0.22; g.beginPath(); g.moveTo(X - 8 * u, Y); g.lineTo(X + 8 * u, Y); g.moveTo(X, Y - 8 * u); g.lineTo(X, Y + 8 * u); g.stroke(); }
    }
    g.globalAlpha = 1; void dt;
  }

  // ---- Compass ----------------------------------------------------------------
  /** The camera never turns, so north stays in the middle: left on the band is left on the ground. South sits at both ends. */
  private compass() {
    const g = this.cg, W = this.cmp.width / this.pr, H = this.cmp.height / this.pr, u = unit(), R = this.R, p = R.player, V = this.V; g.setTransform(this.pr, 0, 0, this.pr, 0, 0); g.clearRect(0, 0, W, H);
    const X = (dx: number, dz: number) => W / 2 + (wrapA(Math.atan2(dx, -dz)) / Math.PI) * (W / 2 - 8 * u), base = 21 * u, fade = (x: number) => clamp01(Math.min(x, W - x) / (26 * u) + 0.25); g.textAlign = 'center'; g.lineCap = 'butt';
    for (let i = -12; i <= 12; i++) { const x = W / 2 + (i / 12) * (W / 2 - 8 * u), big = i % 6 === 0; g.globalAlpha = fade(x) * (big ? 0.75 : 0.32); g.fillStyle = INK; g.fillRect(x - 0.5, base - (big ? 6 : 3) * u, 1, (big ? 6 : 3) * u); }
    g.font = `600 ${10.5 * u}px "Barlow Condensed"`; for (const [i, t] of [[-6, 'W'], [0, 'N'], [6, tr(['E', 'O'])], [12, 'S'], [-12, 'S']] as const) { const x = W / 2 + (i / 12) * (W / 2 - 8 * u); g.globalAlpha = fade(x) * 0.8; g.fillText(t, x, base - 8 * u); }
    // what one hears, as swellings of the line
    for (const q of V.heard) { const x = X(q.x - p.x, q.z - p.z), a = clamp01(1.5 - q.t) * clamp01(0.25 + q.k), w = (7 + q.k * 26) * u; const col = q.kind === 'machine' ? RED : q.kind === 'shot' || q.kind === 'boom' ? AMB : q.kind === 'bell' ? GRN : INK; const hh = (3 + q.k * 7) * u * (1 - q.t * 0.4); g.globalAlpha = a * 0.9; g.fillStyle = col; g.beginPath(); g.moveTo(x - w, base + 1); g.quadraticCurveTo(x - w * 0.25, base + 1, x, base + 1 + hh); g.quadraticCurveTo(x + w * 0.25, base + 1, x + w, base + 1); g.fill(); }
    g.globalAlpha = 0.45; g.fillStyle = INK; g.fillRect(8 * u, base, W - 16 * u, 1);
    const px = X(Math.sin(p.yaw), Math.cos(p.yaw)); g.globalAlpha = 0.95; g.beginPath(); g.moveTo(px, base - 1); g.lineTo(px - 3.5 * u, base - 6 * u); g.lineTo(px + 3.5 * u, base - 6 * u); g.fill();
    // lifts
    let best: typeof R.exits[0] | null = null, bd = 1e9; for (const e of R.exits) if (!e.spot.hatch && e.state !== 'closed') { const d = Math.hypot(e.spot.x - p.x, e.spot.z - p.z); if (e.state === 'called' || e.state === 'open') { best = e; bd = 0; } else if (d < bd) { bd = d; best = e; } }
    const key = count(p.kit.bag, 'schluessel') + count(p.kit.pocket, 'schluessel') > 0;
    for (const e of R.exits) { if (e.spot.hatch && !key) continue; const s = e.spot, x = X(s.x - p.x, s.z - p.z), y = base + 9 * u, c = e.state === 'closed' ? '#6b6a64' : e.state === 'open' ? GRN : e.state === 'called' ? AMB : INK; g.globalAlpha = fade(x) * (e.state === 'closed' ? 0.4 : e === best ? 1 : 0.6); g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 1.4 * u; g.beginPath(); if (s.hatch) g.rect(x - 3 * u, y - 3 * u, 6 * u, 6 * u); else { g.moveTo(x - 4 * u, y + 4 * u); g.lineTo(x, y - 5 * u); g.lineTo(x + 4 * u, y + 4 * u); } g.stroke(); if (e.state === 'closed') { g.beginPath(); g.moveTo(x - 5 * u, y + 5 * u); g.lineTo(x + 5 * u, y - 5 * u); g.stroke(); } if (e === best) g.fillText(Math.round(Math.hypot(s.x - p.x, s.z - p.z)) + ' m', x, y + 13 * u); }
    for (const m of this.marks) { const d = Math.hypot(m.x - p.x, m.z - p.z); if (d < 9) continue; const x = X(m.x - p.x, m.z - p.z); g.globalAlpha = fade(x) * 0.85; g.fillStyle = '#d9b45a'; g.beginPath(); g.arc(x, base + 9 * u, 3 * u, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
  }
}
export function bestMed(p: Raider): string | null {
  const k = p.kit, n = (id: string) => count(k.bag, id) + count(k.pocket, id); if (p.downed) return n('spritze') ? 'spritze' : null;
  const lost = p.maxHp - p.hp, sh = p.shieldMax - p.shield; if (n('zellpack') && sh > 18 && lost < 45) return 'zellpack'; if (lost > 55 && n('kasten')) return 'kasten'; if (n('verband')) return 'verband'; if (n('kasten')) return 'kasten'; if (n('spritze')) return 'spritze'; return n('zellpack') && p.shieldMax ? 'zellpack' : null;
}
export function throwTarget(p: Raider, dx: number, dy: number) { const u = unit(), d = Math.hypot(dx, dy) || 1, r = clamp((d - 10 * u) / (92 * u), 0.05, 1) * 16; return { x: p.x + (dx / d) * r, z: p.z + (dy / d) * r }; }
void audio; void item; void MACHINES; void placeName; void smooth;
