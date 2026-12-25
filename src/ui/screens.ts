import { audio } from '../audio/engine';
import { getLang, tr, trf, type Lang, type Tx } from '../core/i18n';
import { item, stackValue } from '../data/items';
import { MACHINES, type MType } from '../data/machines';
import { placeName } from '../data/names';
import { quest } from '../meta/quests';
import type { Report } from '../meta/save';
import { MAPS } from '../game/raidgame';
import type { MapId } from '../sim/mapgen';
import { HOME, MAPIMG } from './base';
import { h } from './dom';
import { slot } from './item';

export function titleScreen(start: () => void, lang: (l: Lang) => void): HTMLElement {
  const e = h('div.titles', { style: `--bg:url(${HOME})`, onclick: () => start() }, h('div.logo', h('span', 'Pocket'), h('span', 'Raiders')), h('p', tr(['140 metres down it is warm. Everything else is up there.', '140 Meter tief ist es warm. Alles andere ist oben.'])), h('b.tapto', tr(['Tap to begin', 'Zum Beginnen tippen'])),
    h('span.tabs', (['en', 'de'] as const).map((l) => h('button' + (getLang() === l ? '.on' : ''), { onclick: (v: Event) => { v.stopPropagation(); lang(l); } }, l === 'en' ? 'English' : 'Deutsch'))));
  return e;
}
const TIPS: Tx[] = [
  ['A Spotter only sees what its light touches.', 'Ein Melder sieht nur, was sein Licht berührt.'], ['Rollers cannot brake. Walls can.', 'Walzen können nicht bremsen. Wände schon.'], ['Whoever calls the lift tells everyone where they are.', 'Wer den Korb ruft, sagt allen, wo er steht.'],
  ['A Pillbug on your back? Big red button, or roll.', 'Eine Assel im Rücken? Großer roter Knopf, oder abrollen.'], ['A wind-up alarm is louder than you. Throw it where you are not.', 'Ein Aufziehwecker ist lauter als du. Wirf ihn dahin, wo du nicht bist.'], ['Machines fight raiders too. Let them.', 'Maschinen kämpfen auch gegen Raider. Lass sie.'],
  ['The inside pocket comes home even if you do not.', 'Die Innentasche kommt heim, auch wenn du es nicht tust.'], ['Under a roof the Overman cannot find you.', 'Unter einem Dach findet dich der Obersteiger nicht.'], ['Sentries have an off switch. It is at the back.', 'Posten haben einen Ausschalter. Er ist hinten.'], ['Light makes you easy to see. Including your own.', 'Licht macht dich gut sichtbar. Auch dein eigenes.'],
];
export function loadScreen(map: MapId, n: number) {
  const bar = h('i'), el = h('div.loading', { style: `--bg:url(${MAPIMG[map]})` }, h('div.shaftbar', bar), h('div.txt', h('small', tr(['Going up', 'Es geht nach oben'])), h('h1', tr(MAPS[map].name)), h('p', tr(TIPS[n % TIPS.length]))));
  return { el, set: (k: number) => { bar.style.bottom = `${k * 100}%`; } };
}
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export function resultScreen(r: Report, map: MapId, back: () => void): HTMLElement {
  const won = r.how === 'lift' || r.how === 'hatch', by = r.by.startsWith('@') ? (r.by === '@fire' ? tr(['fire', 'Feuer']) : r.by === '@quit' ? '' : MACHINES[r.by.slice(1) as MType] ? tr(MACHINES[r.by.slice(1) as MType].name) : '') : r.by;
  const why = won ? trf(r.how === 'hatch' ? ['Out through {0}, after {1}', 'Raus durch {0}, nach {1}'] : ['Down through {0}, after {1}', 'Runter über {0}, nach {1}'], placeName(r.where), mmss(r.time)) : r.how === 'late' ? tr(['The last lift left without you.', 'Der letzte Korb ist ohne dich gefahren.']) : r.by === '@quit' ? tr(['You stayed up there.', 'Du bist oben geblieben.']) : by ? trf(['{0} got you, after {1}', '{0} hat dich erwischt, nach {1}'], by, mmss(r.time)) : trf(r.kept ? ['Passed out, after {0}', 'Umgekippt, nach {0}'] : ['Bled out, after {0}', 'Verblutet, nach {0}'], mmss(r.time));
  const L = won ? r.got : r.lost, sum = L.reduce((a, q) => a + stackValue(q), 0), kills = Object.entries(r.kills).filter(([, n]) => n), num = h('b.sum', '0'); let t0 = 0; const step = (t: number) => { t0 ||= t; const k = Math.min(1, (t - t0 - 500) / 1100); if (k > 0) num.textContent = String(Math.round(sum * (1 - (1 - k) ** 3))); if (k < 1 && (num.isConnected || t - t0 < 200)) requestAnimationFrame(step); }; requestAnimationFrame(step);
  if (won) L.slice(0, 14).forEach((q, i) => audio.play('reveal', { delay: 0.35 + i * 0.07, vol: 0.5, rate: 0.95 + item(q.id).rar * 0.1 })); audio.play('stamp', { delay: 0.15, vol: won ? 1 : 0.8, rate: won ? 1 : 0.7 });
  return h('div.result' + (won ? '.won' : '.lost'), { style: `--bg:url(${won ? HOME : MAPIMG[map]})` }, h('div.tag', h('i.hole'), h('small', tr(MAPS[map].name)), h('h1', won ? tr(['Back', 'Zurück']) : r.kept ? tr(['Carried down', 'Geborgen']) : tr(['Missing', 'Vermisst'])), h('p', why)),
    h('div.haul', h('h5', won ? tr(['Brought home', 'Mitgebracht']) : L.length ? tr(['Left up there', 'Oben geblieben']) : r.kept ? tr(['Nothing was left up there', 'Oben ist nichts geblieben']) : tr(['Nothing of yours was lost', 'Von dir ging nichts verloren']), L.length ? num : null), h('div.scroll', h('div.slots', L.map((q, i) => { const e = slot(q, { cls: 'pop' }); e.style.animationDelay = 0.3 + i * 0.07 + 's'; return e; }))),
      h('div.lines', r.pay ? h('p.good', trf(['Shift pay: {0} marks', 'Schichtlohn: {0} Marken'], r.pay), h('small', ' ', [r.opened ? trf(['boxes: {0}', 'Kisten: {0}'], r.opened) : '', r.places ? trf(['places: {0}', 'Orte: {0}'], r.places) : ''].filter((q) => q).join(', '))) : null, r.kept ? h('p', tr(['Your weapons, shield and pack are back, with fresh rounds.', 'Waffen, Schild und Rucksack sind wieder da, mit frischer Munition.'])) : null, kills.length ? h('p', tr(['Destroyed: ', 'Zerstört: ']), kills.map(([k, n]) => `${MACHINES[k as MType] ? tr(MACHINES[k as MType].name) : tr(['Raider', 'Raider'])}${n! > 1 ? ' ×' + n : ''}`).join(', ')) : null, r.rep > 1 || r.rep < 0 ? h('p' + (r.rep < 0 ? '.bad' : '.good'), r.rep < 0 ? tr(['Word gets around. People will be more careful with you.', 'Das spricht sich herum. Man wird dir weniger trauen.']) : tr(['Word gets around. People will trust you more.', 'Das spricht sich herum. Man wird dir eher trauen.'])) : null, r.quests.map((q) => h('p.good', trf(['Job ready to hand in: {0}', 'Auftrag fertig zum Abgeben: {0}'], tr(quest(q).name)))), r.overflow.length ? h('p.bad', tr(['The locker is full, some of it stayed in the lift.', 'Der Spind ist voll, ein Teil blieb im Korb.'])) : null),
      h('button.btn.go', { onclick: () => back() }, won ? tr(['To Level 4', 'Zur Sohle 4']) : r.kept ? tr(['To Level 4', 'Zur Sohle 4']) : tr(['Someone else goes up', 'Jemand anderes fährt hoch']))));
}
