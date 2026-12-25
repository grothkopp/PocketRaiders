import { audio } from '../audio/engine';
import { tr, trf, type Tx } from '../core/i18n';
import { Rng, clamp, wrapA, yawOf } from '../core/math';
import { goFullscreen, onResize, screenState } from '../core/screen';
import { item } from '../data/items';
import { LETTERS, letter } from '../data/letters';
import { MACHINES, type MType } from '../data/machines';
import { placeName } from '../data/names';
import { quest } from '../meta/quests';
import { depart, easeOf, knowsAll, lettersFor, openQuests, store, wage, type Save, type Trail } from '../meta/save';
import { count } from '../sim/inv';
import { Raid, type CondId } from '../sim/raid';
import type { MapId } from '../sim/mapgen';
import { IDLE, type Cmd } from '../sim/raider';
import type { Ev } from '../sim/types';
import { BagPanel } from '../ui/bagpanel';
import { h } from '../ui/dom';
import { Hud, NADES, bestMed, throwTarget } from '../ui/hud';
import { drawLive, drawSheet } from '../ui/mapview';
import { GameView } from '../view/game3d';
import type { Stage } from '../view/stage';
import { Input } from './input';

export interface Outcome { R: Raid; loan: boolean; trail: Trail }
/** One raid from the first frame of loading to the last fade. */
export class RaidGame {
  R: Raid; V: GameView; hud!: Hud; bag!: BagPanel; inp: Input; el = h('div.raid'); trail: Trail = { visited: new Set(), shots: 0, carried: 0 };
  private raf = 0; private last = 0; private paused = false; private over = 0; private fade = h('div.fade'); private place = h('div.place'); private mapEl = h('div.mapo.panel'); private mapCv = h('canvas') as HTMLCanvasElement; private sheet: HTMLCanvasElement | null = null; private mapOn = false; private light = false; private lightSent = false;
  /** the first pillbugs get a slow moment, so that there is time to read */ private gasp = 0; private lockT = 0;
  private tapT = 0; private tapYaw = 0; private tapGo = false; private pend: Partial<Cmd> = {}; private seenPlace = ''; private tips = new Set<string>(); private tipCd = 5; private slow = 1; private acc = 0; private done = false; private warned = 0; private unvis: () => void; time = 0;

  constructor(private S: Stage, private save: Save, private map: MapId, private cond: CondId, private loan: boolean, seed: number, private finish: (o: Outcome) => void, private pauseMenu: (g: RaidGame) => void) {
    this.R = new Raid({ map, cond, seed, kit: depart(save, loan), rep: save.rep, canary: save.up.kanari, ease: easeOf(save), letters: lettersFor(save, map, new Rng(seed + 5)), knows: knowsAll(save) }); store(save);
    this.V = new GameView(S); this.inp = new Input(this.el); this.inp.leftHanded = save.set.left;
    const f = () => { if (document.hidden) this.pause(); }; document.addEventListener('visibilitychange', f); this.unvis = () => document.removeEventListener('visibilitychange', f);
  }
  *load(): Generator<number> { for (const k of this.V.load(this.R)) yield k; this.sheet = drawSheet(this.R.map); yield 0.98; }

  start() {
    const R = this.R, p = R.player;
    this.hud = new Hud(this.V, R, this.inp, { interact: () => { this.pend.interact = true; }, heal: () => this.heal(), throwTap: () => this.throwTap(), openBag: () => this.bag.show(), openMap: () => this.toggleMap(), pause: () => this.pause(), emote: (id) => { this.pend.emote = id; } });
    this.bag = new BagPanel(R, (t, c) => this.hud.toast(t, c), (o) => { this.S.shift = o ? screenState.w * 0.24 : 0; this.hud.el.classList.toggle('bagging', o); });
    this.mapEl.append(this.mapCv, h('div.legend', h('p', h('i.tri'), tr(['Lift. Call it, wait out the bell, get in.', 'Förderkorb. Rufen, die Glocke abwarten, einsteigen.'])), h('p', h('i.sq'), tr(['Hatch. Silent, but needs a key.', 'Luke. Leise, braucht aber einen Schlüssel.'])), h('p.dim', tr(['The raid goes on while you read.', 'Der Einsatz läuft weiter, während du liest.'])), h('button.btn', { onclick: () => this.toggleMap() }, tr(['Close', 'Schließen']))));
    this.el.append(this.hud.el, this.bag.el, this.mapEl, this.place, this.fade); this.V.onEvent = (e) => this.event(e);
    for (const q of openQuests(this.save)) if (q.goal.k === 'visit' && q.goal.map === this.map) { const g = q.goal, o = R.map.pois.find((x) => x.name === g.place); if (o) this.hud.marks.push({ x: o.x, z: o.z, name: o.name }); }
    this.light = this.cond === 'nacht'; this.inp.enabled = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); audio.setMusic('mus_menu', 0, 2);
    this.showPlace(tr(MAPS[this.map].name), tr(CONDS[this.cond].name)); void p;
  }
  dispose() { cancelAnimationFrame(this.raf); this.unvis(); this.inp.dispose(); this.V.dispose(); this.el.remove(); audio.muffle(0); audio.stopLoops(); for (const m of ['mus_dark', 'mus_fight', 'mus_lift'] as const) audio.setMusic(m, 0); this.S.shift = 0; this.S.cine = null; }
  pause() { if (this.paused || this.over > 0 || this.done || !this.hud) return; this.paused = true; this.inp.reset(); this.inp.enabled = false; audio.suspend(true); this.pauseMenu(this); }
  resume() { this.paused = false; this.inp.enabled = true; this.inp.leftHanded = this.save.set.left; this.last = performance.now(); audio.suspend(false); goFullscreen(); }
  giveUp() { this.resume(); this.R.end = { how: 'dead', by: '@quit', where: '' }; this.over = 2.2; }
  private toggleMap() { this.mapOn = !this.mapOn; this.mapEl.classList.toggle('on', this.mapOn); this.hud.el.classList.toggle('mapping', this.mapOn); audio.play('cloth', { vol: 0.5 }); if (this.mapOn && this.bag.open) this.bag.hide(); }
  private showPlace(a: string, b = '') { this.place.replaceChildren(h('b', a), b ? h('span', b) : ''); this.place.classList.remove('on'); void this.place.offsetWidth; this.place.classList.add('on'); }
  private heal() { const p = this.R.player; if (p.act?.kind === 'use') return; const m = bestMed(p); if (m) this.pend.use = m; }
  /** Without aiming, a throw goes at the nearest visible threat or straight ahead. */
  private throwTap() { const p = this.R.player, id = this.hud.nade; if (!id) return; const t = this.target(17, Math.PI); this.pend.throwAt = id === 'mine' || id === 'rauch' && !t ? { id, x: p.x + Math.sin(p.yaw) * 1.5, z: p.z + Math.cos(p.yaw) * 1.5 } : t ? { id, x: t.x, z: t.z } : { id, x: p.x + Math.sin(p.yaw) * 9, z: p.z + Math.cos(p.yaw) * 9 }; }
  private target(range: number, cone: number) {
    const R = this.R, p = R.player; let best: { x: number; z: number } | null = null, bs = 1e9;
    for (const e of [...R.machines.filter((m) => !m.dead && !m.off && m.type !== 'ober'), ...R.raiders.filter((r) => r !== p && !r.dead && !r.gone && !r.downed && !R.brains.get(r.id)?.isFriend(p.id))]) { if (!this.V.visible(e.id)) continue; const d = Math.hypot(e.x - p.x, e.z - p.z), a = Math.abs(wrapA(yawOf(e.x - p.x, e.z - p.z) - p.yaw)); if (d > range || a > cone) continue; const hot = e.kind === 'machine' ? e.alert === 2 : R.brains.get(e.id)?.wasHostileTo(p.id); if (e.kind === 'raider' && !hot && a > 0.5) continue; const s = d * (1 + a * 0.6) * (hot ? 0.6 : 1); if (s < bs) { bs = s; best = e; } }
    return best;
  }

  // ---- Frame -----------------------------------------------------------------
  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick); if (this.paused) { this.last = now; return; } const raw = (now - this.last) / 1000; if (raw < 0.0125) return; this.last = now; this.frame(clamp(raw, 0.001, 0.1));
  };
  frame(real: number) {
    const R = this.R, p = R.player, I = this.inp; let dt = real * this.slow; this.time += real; if (this.done) return;
    if (this.gasp > 0) { this.gasp -= real; dt *= 0.35; }
    this.acc = 0; const sp = { x: 0, y: 0, z: 0 }; this.S.project(p.x, p.y + 1, p.z, sp); const { tap, once } = I.poll(sp.x, sp.y); const cmd = this.command(tap, once, dt);
    if (this.V.intro > 1.2) { Object.assign(cmd, { mx: 0, mz: 0, fire: false, aim: null, roll: false }); }
    const n = Math.max(1, Math.ceil(dt / 0.0334)); dt /= n;
    if (!R.end || this.over < 1.4) for (let i = 0; i < n; i++) { if (R.end && (R.end.how === 'lift' || R.end.how === 'hatch')) break; R.step(dt, i ? { ...cmd, roll: false, reload: false, swap: false, interact: false, use: null, throwAt: null, emote: null, light: undefined } : cmd); }
    this.V.frame(real * this.slow); this.hud.el.classList.toggle('intro', this.V.intro > 0.5); this.hud.el.classList.toggle('gazing', this.V.gaze > 0.35); this.hud.update(real); this.bag.update();
    if (this.bag.used) { this.pend.use = this.bag.used; this.bag.used = null; }
    if (this.mapOn && this.sheet) drawLive(this.mapCv, this.sheet, R, this.hud.marks, this.time);
    this.watch(real);
    if (R.end) this.ending(real);
  }
  private command(tap: boolean, once: Set<string>, dt: number): Cmd {
    const I = this.inp, p = this.R.player, c: Cmd = { ...IDLE, mx: I.mx, mz: I.mz, sprint: I.sprint, crouch: I.crouch, aim: I.aim, fire: I.fire, ...this.pend }; this.pend = {};
    if (I.mx || I.mz) this.tips.add('moved'); if (I.sprint && I.crouch) { I.crouch = false; c.crouch = false; }
    if (tap && p.stats) { const t = this.target(p.stats.range * 1.05, 1.15); this.tapYaw = t ? yawOf(t.x - p.x, t.z - p.z) : p.yaw; this.tapT = 0.34; this.tapGo = true; }
    if (this.tapT > 0) { this.tapT -= dt; if (c.aim === null) { c.aim = this.tapYaw; c.fire = this.tapGo && this.tapT < 0.26; } else this.tapT = 0; if (p.cool > 0 && this.tapT < 0.24) this.tapGo = false; }
    // the thumb aims, the finger is quick: fire as soon as the crosshair sits on somebody who means harm
    const a = p.aimPt?.ent, foe = !!a && (a.kind === 'machine' ? a.alert === 2 || a.mode === 'flip' || (a.hurtBy === p.id && this.R.time - a.hitT < 4) : !a.downed && !!this.R.brains.get(a.id)?.wasHostileTo(p.id)); this.lockT = this.save.set.auto && I.R.on && c.aim !== null && foe && !p.act ? this.lockT + dt : 0; if (this.lockT > 0.16) c.fire = true;
    const K = (k: string) => once.has(k); if (K('Space')) c.roll = true; if (K('KeyR')) c.reload = true; if (K('KeyQ') || (K('Digit1') && p.cur === 1) || (K('Digit2') && p.cur === 0)) c.swap = true; if (K('KeyE')) c.interact = true; if (K('KeyH')) this.heal(); if (K('KeyC') || K('ControlLeft')) I.crouch = !I.crouch;
    if (K('KeyF')) this.light = !this.light; if (this.light !== this.lightSent || p.light !== this.light) { c.light = this.light; this.lightSent = this.light; }
    if (K('KeyI') || K('Tab')) this.bag.show(); if (K('KeyM')) this.toggleMap(); if (K('Escape')) { if (this.bag.open) this.bag.hide(); else if (this.mapOn) this.toggleMap(); else this.pause(); }
    if (K('KeyT')) this.pend.emote = 'frieden'; if (K('KeyZ') || K('KeyY')) this.pend.emote = 'komm'; if (K('KeyX')) { const l = NADES.filter((q) => count(p.kit.bag, q) + count(p.kit.pocket, q)); if (l.length) this.hud.nade = l[(l.indexOf(this.hud.nade) + 1) % l.length]; }
    if (K('KeyG') && this.hud.nade) { const s = { x: 0, y: 0, z: 0 }; this.S.project(p.x, p.y + 1, p.z, s); const t = I.mouse.seen ? throwTarget(p, (I.mouse.x - s.x) * 0.45, ((I.mouse.y - s.y) / 0.72) * 0.45) : null; if (t) c.throwAt = { id: this.hud.nade, ...t }; else this.throwTap(); }
    if (this.hud.pickNade && this.hud.throwAim) { const t = throwTarget(p, this.hud.throwAim.dx, this.hud.throwAim.dy); if (Math.hypot(this.hud.throwAim.dx, this.hud.throwAim.dy) > 14) c.throwAt = { id: this.hud.pickNade, ...t }; this.hud.pickNade = null; this.hud.throwAim = null; }
    return c;
  }
  private ending(dt: number) {
    const e = this.R.end!, won = e.how === 'lift' || e.how === 'hatch', T = won ? 2.4 : 3.6; this.over += dt; if (!won) this.slow = this.over < 2.4 ? 0.32 : 0.6; if (this.over < 0.1 && won) audio.setMusic('mus_lift', 0.8, 0.6);
    this.inp.enabled = false; this.hud.el.classList.add('gone'); if (this.bag.open) this.bag.hide(); this.fade.style.opacity = String(clamp((this.over - (won ? 0.5 : 1.9)) / (won ? 1.4 : 1.5), 0, 1));
    if (this.over >= T) { this.done = true; this.finish({ R: this.R, loan: this.loan, trail: this.trail }); }
  }

  // ---- What deserves a word ---------------------------------------------------
  private event(e: Ev) {
    const p = this.R.player, H = this.hud, me = e.id === p.id; H.event(e);
    switch (e.t) {
      case 'shot': if (me) this.trail.shots++; break;
      case 'mdeath': if (e.by === p.id) H.toast(trf(['{0} down, +{1} marks', '{0} erledigt, +{1} Marken'], tr(MACHINES[e.type as MType].name), wage(e.type)), 'good'); break;
      case 'latch': if (me) { const n = (this.save.seen.bug1 ? 1 : 0) + (this.save.seen.bug2 ? 1 : 0); if (n < 2) { this.gasp = 1.3; this.save.seen['bug' + (n + 1)] = true; } } break;
      case 'shake': if (me) { H.toast(tr(['Off! Now shoot the belly', 'Abgeworfen! Jetzt auf den Bauch']), 'good'); audio.buzz(30); } break;
      case 'hacked': if (me) H.toast(tr(['Sentry switched off', 'Posten abgeschaltet']), 'good'); break;
      case 'death': case 'down': { const r = this.R.raider(e.id); if (r && !me && e.by === p.id && e.t === 'death') H.toast(trf(['{0} is dead', '{0} ist tot'], r.name)); if (me && e.t === 'down') this.tip('down', p.ups > 0 ? ['You are down, not dead. Press the big button to get up.', 'Du liegst am Boden, aber du lebst. Drück den großen Knopf und steh auf.'] : bestMed(p) ? ['You are down. Adrenaline gets you up once.', 'Du liegst am Boden. Adrenalin bringt dich einmal hoch.'] : ['You are down. Crawl to cover, someone may help.', 'Du liegst am Boden. Kriech in Deckung, vielleicht hilft jemand.'], true); break; }
      case 'revived': if (me && !e.by) H.toast(tr(p.ups > 0 ? ['Back on your feet', 'Wieder auf den Beinen'] : ['Back on your feet. That was the last time today.', 'Wieder auf den Beinen. Noch einmal klappt das heute nicht.']), 'good'); if (me && e.by) { const r = this.R.raider(e.by); if (r) H.toast(trf(['{0} helped you up', '{0} hat dir aufgeholfen'], r.name), 'good'); } break;
      case 'closed': if (!e.hatch) H.toast(trf(['{0} has stopped running', '{0} fährt nicht mehr'], placeName(e.name)), 'bad'); break;
      case 'called': if (!me && Math.hypot(e.x - p.x, e.z - p.z) < 70) H.toast(tr(['Someone called a lift nearby', 'Jemand hat in der Nähe einen Korb gerufen'])); break;
      case 'letter': if (me) { const l = letter(e.letter); if (!this.save.letters.includes(l.id)) this.save.letters.push(l.id); store(this.save); this.R.o.knows = knowsAll(this.save); H.letter(tr(l.who), tr(l.text), `${this.save.letters.length}/${LETTERS.length}`); if (this.R.o.knows) this.tip('schicht', ['You have read them all. You know what to say to the big one now. Stand in its light.', 'Du hast alle gelesen. Du weißt jetzt, was man dem Großen sagt. Stell dich in sein Licht.'], true); } break;
      case 'scene': { const S = SCENES[e.kind as keyof typeof SCENES], t = S[e.phase as keyof typeof S]; if (t) H.toast(tr(t)); break; }
      case 'cold': if (me) H.toast(tr(['The water is ice cold. Get out.', 'Das Wasser ist eiskalt. Raus da.']), 'bad'); break;
      case 'released': H.toast(tr(['It sets down its lamp. The shift is over.', 'Er stellt die Lampe ab. Feierabend.']), 'good'); break;
      case 'giant': H.toast(tr(['Something very big is walking up here', 'Etwas sehr Großes läuft hier oben'])); break;
      case 'clock': H.toast(e.left >= 120 ? trf(['{0} minutes until the last lift', 'Noch {0} Minuten bis zum letzten Korb'], Math.round(e.left / 60)) : trf(['{0} seconds until the last lift', 'Noch {0} Sekunden bis zum letzten Korb'], e.left), e.left <= 120 ? 'bad' : ''); break;
      case 'break': { const n = MACHINES[e.type as MType].parts.find((q) => q.id === e.part)?.name; if (e.by === p.id && n) H.toast(trf(['{0} broken', '{0} zerstört'], tr(n)), 'good'); break; }
      case 'reveal': if (me && e.item && (item(e.item).rar >= 3 || item(e.item).w)) H.toast(tr(item(e.item).name), 'rare'); break;
    }
  }
  private tip(id: string, t: Tx, now = false) { if (this.tips.has(id) || !this.save.set.hints) return false; if (this.save.seen['t_' + id] && !now) { this.tips.add(id); return false; } this.tips.add(id); this.save.seen['t_' + id] = true; this.hud.hint(tr(t), now ? 6 : 7.5); this.tipCd = 14; return true; }
  private watch(dt: number) {
    const R = this.R, p = R.player, V = this.V; if (V.intro > 0.3 || R.end) return;
    for (const m of R.machines) if (V.visible(m.id) && !this.save.met.includes(m.type) && Math.hypot(m.x - p.x, m.z - p.z) < 30) { this.save.met.push(m.type); this.hud.toast(trf(['New in the archive: {0}', 'Neu im Archiv: {0}'], tr(MACHINES[m.type].name))); }
    const o = R.map.pois.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.r); if (o && o.name !== this.seenPlace) { this.seenPlace = o.name; if (!this.trail.visited.has(o.name)) { this.trail.visited.add(o.name); V.fresh = true; if (!V.busy) this.showPlace(placeName(o.name)); this.hud.marks = this.hud.marks.filter((q) => q.name !== o.name); } }
    this.tipCd -= dt; if (this.tipCd > 0 || this.hud.hinting || V.gaze > 0) return; const T = screenState.touch && !this.inp.mouse.seen, near = R.machines.filter((m) => !m.dead && V.visible(m.id)), t = R.time;
    if (near.some((m) => m.alert === 1) && this.tip('alert', ['An arc around you shows who is getting suspicious. Break the line of sight.', 'Ein Bogen um dich zeigt, wer Verdacht schöpft. Unterbrich die Sichtlinie.'])) return;
    if (near.some((m) => m.alert === 2) && this.tip('weak', ['Plates make bullets bounce off. Wait for the amber crosshair, that is the weak spot.', 'An Panzerplatten prallt alles ab. Warte auf das gelbe Fadenkreuz, das ist die Schwachstelle.'])) return;
    if (V.busy) return;
    if (!this.tips.has('moved') && this.tip('move', T ? ['Left thumb walks. Push past the ring to run.', 'Linker Daumen läuft. Über den Ring hinaus: rennen.'] : ['WASD walks, Shift runs, the mouse aims.', 'WASD läuft, Umschalt rennt, die Maus zielt.'])) return;
    if (t > 9 && this.tip('aim', T ? this.save.set.auto ? ['Right thumb aims. On an enemy it fires by itself. Push outward to force a shot.', 'Rechter Daumen zielt. Auf Gegner schießt du von selbst. Nach außen drücken schießt immer.'] : ['Right thumb aims. Push it outward to fire, or tap for a quick shot.', 'Rechter Daumen zielt. Nach außen drücken schießt, Antippen gibt einen Schnellschuss.'] : ['Right button aims, left button fires. Space rolls, C crouches.', 'Rechte Taste zielt, linke schießt. Leertaste rollt, C duckt.'])) return;
    if (R.o.ease && p.hp < 70 && this.tip('breath', ['Out of the fight, your health comes back after a few seconds.', 'Außerhalb des Kampfes kommt dein Leben nach ein paar Sekunden zurück.'])) return;
    if (R.prompt(p)?.kind === 'loot' && this.tip('loot', ['Searching makes a little noise and takes both hands.', 'Durchsuchen macht etwas Lärm und braucht beide Hände.'])) return;
    if (V.canarySilent && this.tip('bird', ['Your canary has stopped singing. There is a machine nearby.', 'Dein Kanarienvogel singt nicht mehr. In der Nähe ist eine Maschine.'])) return;
    if (p.inBush && !p.crouch && this.tip('bush', ['Crouch in a bush and nobody sees you until you shoot.', 'Duck dich im Busch, dann sieht dich niemand, bis du schießt.'])) return;
    if (R.raiders.some((r) => r !== p && !r.dead && V.visible(r.id) && Math.hypot(r.x - p.x, r.z - p.z) < 16) && this.tip('talk', ['Not every raider wants to shoot. The speech button says you come in peace.', 'Nicht jeder Raider will schießen. Die Sprechtaste sagt, dass du nichts Böses willst.'])) return;
    if (V.heard.some((q) => q.kind === 'step') && this.tip('ear', ['The compass swells where a sound comes from. Red is a machine, white is footsteps.', 'Der Kompass schwillt an, wo etwas zu hören ist. Rot ist eine Maschine, Weiß sind Schritte.'])) return;
    if ((t > 150 || p.looted >= 4) && this.tip('exit', ['Triangles on the compass are lifts. Calling one rings a bell that everybody hears.', 'Dreiecke im Kompass sind Förderkörbe. Beim Rufen läutet eine Glocke, die jeder hört.'])) return;
    if (t > 45 && p.speed < 0.3 && p.indoors < 0 && this.tip('gaze', ['Stand still where it is quiet, and you look up.', 'Bleib stehen, wo es ruhig ist, dann hebst du den Blick.'])) return;
    if (p.kit.bag.every((q) => q) && this.tip('full', ['Your bag is full. Tap it to drop what is not worth carrying.', 'Deine Tasche ist voll. Tippe sie an und lass liegen, was sich nicht lohnt.'])) return; void this.warned;
  }
  get missions() { return openQuests(this.save).map((q) => quest(q.id)); }
}
const SCENES: Record<'digger' | 'tide' | 'power', { soon: Tx; on: Tx; off?: Tx }> = {
  digger: { soon: ['The excavator is starting up', 'Der Bagger läuft an'], on: ['It drowns out every step', 'Er übertönt jeden Schritt'], off: ['It is quiet again. Too quiet.', 'Es ist wieder still. Zu still.'] },
  tide: { soon: ['The gulls have gone quiet', 'Die Möwen sind still geworden'], on: ['The sea is coming back', 'Das Meer kommt zurück'] },
  power: { soon: ['Something hums in the wires', 'In den Leitungen summt etwas'], on: ['The power is back. The music draws them to the square.', 'Der Strom ist wieder da. Die Musik lockt sie zum Platz.'], off: ['Dark again', 'Wieder dunkel'] },
};
export const MAPS: Record<MapId, { name: Tx; text: Tx; risk: 1 | 2 | 3 }> = {
  restloch: { name: ['The Pit', 'Restloch'], text: ['An open-cast mine nobody filled in. Dust, long sight lines, and an excavator the size of a church.', 'Ein Tagebau, den niemand verfüllt hat. Staub, weite Sicht und ein Bagger so groß wie eine Kirche.'], risk: 1 },
  ebbe: { name: ['Ebb', 'Ebbe'], text: ['A harbour the sea walked out on. Fog over the mud, containers to hide between, steps you hear late.', 'Ein Hafen, aus dem das Meer weggegangen ist. Nebel über dem Schlick, Container als Deckung, Schritte, die man spät hört.'], risk: 2 },
  siedlung: { name: ['Estate 14', 'Siedlung 14'], text: ['Rain, stairwells, and a listening dish that still listens. Narrow, loud, full of good things.', 'Regen, Treppenhäuser und ein Lauschposten, der immer noch lauscht. Eng, laut, voller guter Sachen.'], risk: 3 },
};
export const CONDS: Record<CondId, { name: Tx; text: Tx }> = {
  klar: { name: ['Day', 'Tag'], text: ['Normal sight, normal loot.', 'Normale Sicht, normale Beute.'] }, nacht: { name: ['Night', 'Nacht'], text: ['Short sight for everyone, more machines, much better loot.', 'Alle sehen schlechter, mehr Maschinen, viel bessere Beute.'] }, sturm: { name: ['Storm', 'Sturm'], text: ['Hardly anyone sees or hears you. You neither.', 'Kaum jemand sieht oder hört dich. Du aber auch niemanden.'] },
};
