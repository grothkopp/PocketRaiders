import '@fontsource/barlow-condensed/latin-400.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/big-shoulders-stencil-display/latin-800';
import './ui/style.css';
import { audio } from './audio/engine';
import { setLang, tr } from './core/i18n';
import { goFullscreen, initScreen, onResize, screenState } from './core/screen';
import { RaidGame, type Outcome } from './game/raidgame';
import { fresh, load, settle, store } from './meta/save';
import type { MapId } from './sim/mapgen';
import type { CondId } from './sim/raid';
import { Base } from './ui/base';
import { h } from './ui/dom';
import { loadScreen, resultScreen, titleScreen } from './ui/screens';
import { Stage } from './view/stage';

const app = document.getElementById('app')!, ui = document.getElementById('ui')!, canvas = document.getElementById('view') as HTMLCanvasElement;
let save = load() ?? fresh(), stage: Stage | null = null, game: RaidGame | null = null, screenEl: HTMLElement | null = null;
initScreen(app);
function applySettings() { const o = save.set; setLang(o.lang); document.documentElement.lang = o.lang; audio.vol = { master: o.master, music: o.music, sfx: o.sfx }; audio.haptics = o.haptics; audio.applyVol(); }
applySettings(); audio.prepare();
function show(el: HTMLElement | null) { screenEl?.remove(); screenEl = el; if (el) ui.append(el); }
onResize(() => stage?.resize(screenState.w, screenState.h));

function title() { show(titleScreen(() => { audio.unlock(); goFullscreen(); audio.play('door', { vol: 0.5 }); audio.setMusic('mus_menu', 0.55, 3); base(); }, (l) => { save.set.lang = l; applySettings(); store(save); title(); })); }
function base(lvl?: Base['lvl']) { document.body.classList.remove('raiding'); canvas.style.visibility = 'hidden'; const b = new Base(save, raid, applySettings); if (lvl) { b.lvl = lvl; b.build(); } show(b.el); }

/** The stage survives between raids; building a WebGL context twice is what phones like least. */
function getStage() { if (!stage) { stage = new Stage(canvas); canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fatal(); }); } const q = save.set.quality; stage.auto = q < 0; stage.w = 0; stage.w = screenState.w; stage.h = screenState.h; stage.setQuality(q < 0 ? 1 : q); return stage; }
function fatal(e?: unknown) { if (e) console.error(e); show(h('div.fatal', h('h2', tr(['The picture went dark', 'Das Bild ist ausgefallen'])), h('p', tr(['The graphics stopped working. Your gear is safe. Reload to continue, or choose lower graphics in the settings.', 'Die Grafik hat aufgehört. Deine Ausrüstung ist sicher. Lade neu oder wähle in den Optionen eine niedrigere Grafik.'])), h('button.btn.go', { onclick: () => location.reload() }, tr(['Reload', 'Neu laden'])))); }

function raid(map: MapId, cond: CondId, loan: boolean) {
  const L = loadScreen(map, save.raids + Math.floor(Math.random() * 3)); show(L.el); audio.play('winch', { vol: 0.5 }); audio.setMusic('mus_menu', 0.18, 2); goFullscreen();
  // a frame of air first, so that the loading picture is on screen before the work begins
  requestAnimationFrame(() => setTimeout(() => {
    try {
      const S = getStage(), g = new RaidGame(S, save, map, cond, loan, (Math.random() * 1e9) | 0, over, pauseMenu), it = g.load(), t0 = performance.now(); game = g;
      const step = () => { try { const t = performance.now(); let k = 0; for (;;) { const r = it.next(); if (r.done) { k = 1; break; } k = r.value; if (performance.now() - t > 22) break; } const snd = audio.ready; L.set(Math.min(k, 0.6 + snd * 0.4)); if (k < 1 || (snd < 1 && performance.now() - t0 < 12000) || performance.now() - t0 < 1600) { if (k < 1) requestAnimationFrame(step); else wait(); return; } go(); } catch (e) { bail(e); } };
      const wait = () => { L.set(0.6 + audio.ready * 0.4); if ((audio.ready < 1 && performance.now() - t0 < 12000) || performance.now() - t0 < 1600) setTimeout(wait, 60); else go(); };
      const go = () => { try { document.body.classList.add('raiding'); canvas.style.visibility = 'visible'; g.start(); g.frame(0.016); ui.prepend(g.el); L.el.classList.add('bye'); setTimeout(() => { if (screenEl === L.el) show(null); }, 700); } catch (e) { bail(e); } };
      step();
    } catch (e) { bail(e); }
  }, 30));
}
/** Something broke while going up: nobody loses gear over a bug. */
function bail(e: unknown) { if (save.inRaid) { save.kit = save.inRaid.kit; save.inRaid = null; store(save); } fatal(e); }
function over(o: Outcome) { const map = o.R.o.map, r = settle(save, o.R, o.loan, o.trail); store(save); const won = r.how === 'lift' || r.how === 'hatch'; game?.dispose(); game = null; canvas.style.visibility = 'hidden'; document.body.classList.remove('raiding'); audio.setMusic('mus_menu', 0.5, 4); show(resultScreen(r, map, () => { audio.play('ui2'); base(r.quests.length ? 'board' : won ? 'locker' : 'up'); })); }
function pauseMenu(g: RaidGame) {
  let sure = false; const el = h('div.pause.panel'); const vol = (k: 'master' | 'music' | 'sfx') => h('input.tap', { type: 'range', min: 0, max: 100, value: Math.round(save.set[k] * 100), oninput: (e: Event) => { save.set[k] = +(e.target as HTMLInputElement).value / 100; applySettings(); } });
  const draw = () => el.replaceChildren(h('div.sheet', h('h2', tr(['Paused', 'Pause'])), h('div.row', h('label', tr(['Volume', 'Lautstärke'])), vol('master')), h('div.row', h('label', tr(['Music', 'Musik'])), vol('music')), h('div.row', h('label', tr(['Sounds', 'Geräusche'])), vol('sfx')), h('div.acts', sure ? h('button.btn.bad', { onclick: () => { el.remove(); g.giveUp(); } }, tr(['Yes, leave everything here', 'Ja, alles hierlassen'])) : h('button.btn', { onclick: () => { sure = true; draw(); } }, tr(['Give up', 'Aufgeben'])), h('button.btn.go', { onclick: () => { el.remove(); store(save); g.resume(); } }, tr(['Continue', 'Weiter'])))));
  draw(); g.el.append(el);
}
window.addEventListener('pagehide', () => store(save));
document.addEventListener('pointerdown', () => { if (audio.ctx) audio.unlock(); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (!game) audio.suspend(document.hidden); });
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
title();
if (import.meta.env.DEV || location.hash === '#test') (window as any).PR = { get save() { return save; }, set save(s) { save = s; }, get game() { return game; }, base, raid, store: () => store(save), audio };
