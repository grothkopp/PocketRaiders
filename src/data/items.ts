import type { Tx } from '../core/i18n';

export type AmmoId = 'm_leicht' | 'm_schwer' | 'm_schrot' | 'm_bolzen' | 'm_zelle';
export type Cat = 'waffe' | 'munition' | 'schild' | 'rucksack' | 'medizin' | 'wurf' | 'anbau' | 'material' | 'teil' | 'wertsache' | 'werkzeug';

export interface WeaponDef {
  ammo: AmmoId; dmg: number; rate: number; mag: number; spread: number; range: number; pen: number;
  reload: number; noise: number; pellets?: number; auto: boolean; recoil: number; speed: number; move: number;
  /** reloads one round at a time */
  single?: boolean; arc?: boolean;
}
export interface ItemDef {
  id: string; name: Tx; cat: Cat; stack: number; value: number; rar: 0 | 1 | 2 | 3 | 4; desc: Tx;
  w?: WeaponDef; shield?: number; slots?: number;
  heal?: number; shieldHeal?: number; useTime?: number; mod?: Partial<Record<'noise' | 'spread' | 'mag' | 'recoil' | 'range', number>>;
}
export interface Stack { id: string; n: number; mag?: number; lvl?: number; mods?: string[]; hp?: number }

const I: Record<string, ItemDef> = {};
const add = (id: string, name: Tx, cat: Cat, stack: number, value: number, rar: ItemDef['rar'], desc: Tx, x: Partial<ItemDef> = {}) => {
  I[id] = { id, name, cat, stack, value, rar, desc, ...x };
};

// ---- Weapons ------------------------------------------------------------
add('spatz', ['Sparrow', 'Spatz'], 'waffe', 1, 120, 0, ['Service pistol from the gatehouse. Quiet enough to wake only the neighbours.', 'Dienstpistole aus dem Pförtnerhaus. Leise genug, um nur die Nachbarn zu wecken.'],
  { w: { ammo: 'm_leicht', dmg: 15, rate: 5, mag: 12, spread: 2, range: 26, pen: 1, reload: 1.3, noise: 30, auto: false, recoil: 1.1, speed: 60, move: 1 } });
add('ratsche', ['Ratchet', 'Ratsche'], 'waffe', 1, 320, 1, ['Submachine gun made of bicycle parts. Sounds like its name.', 'Maschinenpistole aus Fahrradteilen. Klingt wie ihr Name.'],
  { w: { ammo: 'm_leicht', dmg: 10, rate: 11, mag: 28, spread: 4, range: 20, pen: 1, reload: 1.8, noise: 38, auto: true, recoil: 0.55, speed: 58, move: 0.97 } });
add('besen', ['Broom', 'Kehrbesen'], 'waffe', 1, 380, 1, ['Twice-filed shotgun. Sweeps a hallway in one go.', 'Doppelt gefeilte Schrotflinte. Kehrt einen Flur in einem Zug.'],
  { w: { ammo: 'm_schrot', dmg: 10, pellets: 9, rate: 1.25, mag: 5, spread: 8, range: 13, pen: 2, reload: 0.55, single: true, noise: 48, auto: false, recoil: 3.4, speed: 50, move: 0.94 } });
add('kardan', ['Cardan', 'Kardan'], 'waffe', 1, 620, 2, ['Gas-operated assault rifle. Reliable as long as nobody drops it.', 'Sturmgewehr mit Gasantrieb. Verlässlich, solange man es nicht fallen lässt.'],
  { w: { ammo: 'm_schwer', dmg: 18, rate: 6.5, mag: 22, spread: 2.4, range: 34, pen: 3, reload: 2.1, noise: 48, auto: true, recoil: 0.9, speed: 72, move: 0.92 } });
add('nagler', ['Carpenter', 'Zimmermann'], 'waffe', 1, 540, 2, ['Cable-drawn bolt thrower. Kills without the next room noticing.', 'Bolzenwerfer mit Seilzug. Tötet, ohne dass es im Nebenraum jemand merkt.'],
  { w: { ammo: 'm_bolzen', dmg: 58, rate: 1.1, mag: 1, spread: 0.6, range: 30, pen: 5, reload: 1.25, noise: 6, auto: false, recoil: 0.8, speed: 44, move: 0.95 } });
add('langholz', ['Longwood', 'Langholz'], 'waffe', 1, 980, 3, ['Bolt-action rifle from a deer stand. Goes through plate, needs steady hands.', 'Repetiergewehr vom Hochsitz. Durchschlägt Panzerblech, braucht ruhige Hände.'],
  { w: { ammo: 'm_schwer', dmg: 82, rate: 0.85, mag: 5, spread: 0.5, range: 52, pen: 8, reload: 0.7, single: true, noise: 62, auto: false, recoil: 4.2, speed: 95, move: 0.88 } });
add('umspanner', ['Stepdown', 'Umspanner'], 'waffe', 1, 1250, 3, ['Arc thrower built out of a transformer box. A thunderstorm to machines, a shove to people.', 'Lichtbogenwerfer aus einem Trafohäuschen. Gegen Maschinen ein Gewitter, gegen Menschen ein Schubs.'],
  { w: { ammo: 'm_zelle', dmg: 9, rate: 8, mag: 40, spread: 5, range: 12, pen: 9, reload: 2.4, noise: 26, auto: true, recoil: 0.15, speed: 999, move: 0.92, arc: true } });
add('hammer', ['Jackhammer', 'Presslufthammer'], 'waffe', 1, 1600, 4, ['Water-cooled machine gun. Whoever carries it is done sneaking.', 'Maschinengewehr mit Wassermantel. Wer es trägt, schleicht nicht mehr.'],
  { w: { ammo: 'm_schwer', dmg: 19, rate: 9.5, mag: 60, spread: 3.8, range: 36, pen: 4, reload: 4, noise: 60, auto: true, recoil: 0.65, speed: 72, move: 0.78 } });

// ---- Ammunition ---------------------------------------------------------
add('m_leicht', ['Light rounds', 'Leichte Patronen'], 'munition', 60, 2, 0, ['For Sparrow and Ratchet. Bounces off armour.', 'Für Spatz und Ratsche. Prallt an Panzerung ab.']);
add('m_schwer', ['Heavy rounds', 'Schwere Patronen'], 'munition', 40, 4, 1, ['For Cardan, Longwood and Jackhammer.', 'Für Kardan, Langholz und Presslufthammer.']);
add('m_schrot', ['Buckshot', 'Schrot'], 'munition', 24, 5, 0, ['For the Broom.', 'Für den Kehrbesen.']);
add('m_bolzen', ['Bolts', 'Bolzen'], 'munition', 16, 9, 1, ['Sharpened roofing nails for the Carpenter.', 'Angeschliffene Dachnägel für den Zimmermann.']);
add('m_zelle', ['Cells', 'Zellen'], 'munition', 80, 4, 2, ['They glow in the dark. For the Stepdown.', 'Glimmen im Dunkeln. Für den Umspanner.']);

// ---- Shields and bags ---------------------------------------------------
add('schild1', ['Light shield', 'Leichter Schild'], 'schild', 1, 180, 1, ['Absorbs 40 damage before it starts to hurt.', 'Fängt 40 Schaden ab, bevor es wehtut.'], { shield: 40 });
add('schild2', ['Medium shield', 'Mittlerer Schild'], 'schild', 1, 480, 2, ['Absorbs 70 damage. Hums quietly.', 'Fängt 70 Schaden ab. Summt leise.'], { shield: 70 });
add('schild3', ['Heavy shield', 'Schwerer Schild'], 'schild', 1, 1100, 3, ['Absorbs 105 damage. Not for long-distance runners.', 'Fängt 105 Schaden ab. Nichts für Langstreckenläufer.'], { shield: 105 });
add('sack1', ['Shoulder bag', 'Umhängetasche'], 'rucksack', 1, 90, 0, ['10 slots.', '10 Fächer.'], { slots: 10 });
add('sack2', ['Hiking pack', 'Wanderrucksack'], 'rucksack', 1, 320, 1, ['15 slots.', '15 Fächer.'], { slots: 15 });
add('sack3', ['Rescue frame', 'Bergetrage'], 'rucksack', 1, 850, 3, ['20 slots on a carrying frame of bicycle tubing.', '20 Fächer und ein Tragegestell aus Fahrradrohr.'], { slots: 20 });

// ---- Consumables --------------------------------------------------------
add('verband', ['Bandage', 'Verband'], 'medizin', 5, 30, 0, ['Heals 30 health.', 'Heilt 30 Leben.'], { heal: 30, useTime: 2.2 });
add('kasten', ['First aid box', 'Verbandkasten'], 'medizin', 2, 130, 2, ['Heals 80 health. DIN 13164, expired.', 'Heilt 80 Leben. DIN 13164, abgelaufen.'], { heal: 80, useTime: 4 });
add('spritze', ['Adrenaline', 'Adrenalin'], 'medizin', 3, 160, 2, ['Heals 35 health at once and fills your stamina. Gets you back on your feet once when you are down.', 'Heilt sofort 35 Leben und füllt die Ausdauer. Bringt dich einmal wieder auf die Beine, wenn du am Boden liegst.'], { heal: 35, useTime: 0.7 });
add('zellpack', ['Shield cell', 'Schildzelle'], 'medizin', 5, 45, 1, ['Recharges your shield by 40.', 'Lädt den Schild um 40 auf.'], { shieldHeal: 40, useTime: 2 });
add('splitter', ['Shrapnel can', 'Splitterbüchse'], 'wurf', 4, 70, 1, ['A food tin full of screws.', 'Konservendose voller Schrauben.']);
add('blitz', ['Short circuit', 'Kurzschluss'], 'wurf', 4, 95, 2, ['Shuts machines down for a few seconds and eats shields.', 'Legt Maschinen für einige Sekunden lahm und frisst Schilde.']);
add('rauch', ['Smoke pot', 'Rauchtopf'], 'wurf', 4, 45, 1, ['Blinds everybody, you included.', 'Nimmt allen die Sicht, dir auch.']);
add('koeder', ['Wind-up alarm', 'Aufziehwecker'], 'wurf', 4, 40, 0, ['Rings for six seconds. Machines come to see what the matter is.', 'Klingelt sechs Sekunden lang. Maschinen sehen nach, was da los ist.']);
add('mine', ['Tread mine', 'Trittmine'], 'wurf', 3, 110, 2, ['Lies down quietly. A Roller is bound to find it.', 'Legt sich still auf den Boden. Eine Walze findet sie bestimmt.']);
add('schluessel', ['Hatch key', 'Notschlüssel'], 'werkzeug', 2, 260, 3, ['Opens an emergency hatch. No signal, no waiting.', 'Öffnet einen Notschacht. Kein Signal, kein Warten.']);

// ---- Attachments --------------------------------------------------------
add('daempfer', ['Silencer', 'Dämpfer'], 'anbau', 1, 260, 2, ['Shots carry less than half as far.', 'Schüsse tragen nur noch halb so weit.'], { mod: { noise: 0.45 } });
add('visier', ['Binocular sight', 'Fernglasvisier'], 'anbau', 1, 240, 2, ['More view and reach while aiming.', 'Mehr Weitsicht und Reichweite beim Zielen.'], { mod: { range: 1.3, spread: 0.85 } });
add('trommel', ['Large magazine', 'Großes Magazin'], 'anbau', 1, 220, 2, ['Forty percent more rounds.', 'Vierzig Prozent mehr Schuss.'], { mod: { mag: 1.4 } });
add('griff', ['Foregrip', 'Vordergriff'], 'anbau', 1, 190, 1, ['Less recoil, tighter spread.', 'Weniger Rückstoß, engere Streuung.'], { mod: { recoil: 0.65, spread: 0.8 } });

// ---- Materials ----------------------------------------------------------
add('schrott', ['Scrap', 'Schrott'], 'material', 20, 5, 0, ['Lies everywhere. Still always runs short.', 'Liegt überall. Wird trotzdem immer knapp.']);
add('draht', ['Copper wire', 'Kupferdraht'], 'material', 20, 8, 0, ['Pulled out of a wall.', 'Aus der Wand gezogen.']);
add('stoff', ['Fabric', 'Stoff'], 'material', 20, 6, 0, ['Curtains, tarps, half a stage drape.', 'Gardinen, Planen, ein halber Vorhang.']);
add('chemie', ['Chemicals', 'Chemikalien'], 'material', 15, 11, 0, ['Smells of swimming pool.', 'Riecht nach Schwimmbad.']);
add('blech', ['Steel plate', 'Stahlblech'], 'material', 10, 18, 1, ['From a machine or a delivery van. Both are tough.', 'Von einer Maschine oder einem Lieferwagen. Beides ist zäh.']);
add('getriebe', ['Gears', 'Getriebe'], 'material', 10, 26, 1, ['Still turning.', 'Dreht noch.']);
add('elektronik', ['Electronics', 'Elektronik'], 'material', 10, 30, 1, ['Circuit boards with hand-soldered spots.', 'Platinen mit handgelöteten Stellen.']);
add('akku', ['Battery', 'Akku'], 'material', 5, 55, 2, ['Remaining charge 41 percent.', 'Restladung 41 Prozent.']);
add('optik', ['Lens', 'Linse'], 'material', 5, 60, 2, ['Not a scratch. Rare these days.', 'Ohne Kratzer. Selten geworden.']);
// ---- Machine parts ------------------------------------------------------
add('t_melder', ['Spotter eye', 'Melderauge'], 'teil', 5, 70, 1, ['Still twitches when you walk past it.', 'Zuckt noch, wenn man daran vorbeigeht.']);
add('t_nieter', ['Riveter nozzle', 'Nieterdüse'], 'teil', 5, 110, 2, ['Bent, but tight.', 'Verbogen, aber dicht.']);
add('t_assel', ['Pillbug shell', 'Asselpanzer'], 'teil', 5, 60, 1, ['Curls up when warm.', 'Rollt sich bei Wärme zusammen.']);
add('t_walze', ['Roller bearing', 'Walzenlager'], 'teil', 5, 170, 2, ['Runs so smoothly you would not believe it.', 'Läuft so ruhig, dass man es kaum glaubt.']);
add('t_posten', ['Sentry chip', 'Postenchip'], 'teil', 5, 120, 2, ['Still counting visitors.', 'Zählt immer noch Besucher.']);
add('t_brenner', ['Burner valve', 'Brennerventil'], 'teil', 5, 190, 2, ['Better not drop it.', 'Am besten nicht fallen lassen.']);
add('t_steiger', ['Foreman core', 'Steigerkern'], 'teil', 3, 620, 3, ['Warm. Heavier than it looks.', 'Warm. Schwerer als er aussieht.']);
add('t_ober', ['Heart of the Overman', 'Herz des Obersteigers'], 'teil', 1, 4200, 4, ['It beats. Slowly, but it beats.', 'Schlägt. Langsam, aber es schlägt.']);
// ---- Valuables ----------------------------------------------------------
add('zwerg', ['Garden gnome', 'Gartenzwerg'], 'wertsache', 1, 90, 1, ['With wheelbarrow. People on Level 4 fight over these.', 'Mit Schubkarre. In Sohle 4 streitet man sich um so etwas.']);
add('kassette', ['Mixtape', 'Mixkassette'], 'wertsache', 3, 55, 0, ['Labelled “Baltic Sea 94, side B”.', 'Beschriftet mit „Ostsee 94, Seite B“.']);
add('thermos', ['Thermos flask', 'Thermoskanne'], 'wertsache', 1, 70, 0, ['Still tight. Do not check the contents.', 'Hält noch dicht. Inhalt lieber nicht prüfen.']);
add('uhr', ['Pocket watch', 'Taschenuhr'], 'wertsache', 1, 260, 2, ['Stops for a moment every day at ten past six.', 'Bleibt jeden Tag um zehn nach sechs kurz stehen.']);
add('foto', ['Class photo', 'Klassenfoto'], 'wertsache', 3, 40, 0, ['Somebody circled two of the faces.', 'Jemand hat zwei Gesichter eingekreist.']);
add('krug', ['Club tankard', 'Vereinskrug'], 'wertsache', 1, 85, 1, ['Bowling club Gut Holz, 2nd place.', 'Kegelclub Gut Holz, 2. Platz.']);
add('modell', ['Model engine', 'Modelllok'], 'wertsache', 1, 340, 2, ['H0 gauge, one buffer missing.', 'Spur H0, ein Puffer fehlt.']);
add('platte', ['Vinyl record', 'Schallplatte'], 'wertsache', 2, 150, 1, ['Two scratches, both in the best part.', 'Zwei Kratzer, beide an der besten Stelle.']);
add('kuckuck', ['Cuckoo clock', 'Kuckucksuhr'], 'wertsache', 1, 520, 3, ['The bird is stuck. Luckily.', 'Der Vogel klemmt. Zum Glück.']);
add('orden', ['Rescue medal', 'Rettungsmedaille'], 'wertsache', 1, 720, 3, ['Awarded for the recovery on Level 2.', 'Verliehen für die Bergung auf Sohle 2.']);

export const ITEMS: Readonly<Record<string, ItemDef>> = I;
export const item = (id: string): ItemDef => {
  const d = I[id];
  if (!d) throw new Error('Unbekannter Gegenstand: ' + id);
  return d;
};
export const RAR_NAME: Tx[] = [['Everyday', 'Alltag'], ['Useful', 'Brauchbar'], ['Rare', 'Selten'], ['Precious', 'Kostbar'], ['One of a kind', 'Einzelstück']];
export const CAT_NAME: Record<Cat, Tx> = {
  waffe: ['Weapon', 'Waffe'], munition: ['Ammunition', 'Munition'], schild: ['Shield', 'Schild'], rucksack: ['Backpack', 'Rucksack'],
  medizin: ['Medicine', 'Medizin'], wurf: ['Throwable', 'Wurfzeug'], anbau: ['Attachment', 'Anbauteil'], material: ['Material', 'Material'],
  teil: ['Machine part', 'Maschinenteil'], wertsache: ['Valuable', 'Wertsache'], werkzeug: ['Tool', 'Werkzeug'],
};

export interface WStats extends WeaponDef { scoped: boolean; silenced: boolean }
/** Effective values of a weapon with its level and attachments. */
export function weaponStats(s: Stack): WStats {
  const b = item(s.id).w!;
  const r: WStats = { ...b, scoped: false, silenced: false };
  const l = (s.lvl ?? 1) - 1;
  r.dmg *= 1 + l * 0.12; r.spread *= 1 - l * 0.1; r.reload *= 1 - l * 0.08; r.recoil *= 1 - l * 0.1;
  for (const m of s.mods ?? []) {
    const k = item(m).mod ?? {};
    if (k.noise) { r.noise *= k.noise; r.silenced = true; }
    if (k.spread) r.spread *= k.spread;
    if (k.mag) r.mag = Math.round(r.mag * k.mag);
    if (k.recoil) r.recoil *= k.recoil;
    if (k.range) { r.range *= k.range; r.scoped = true; }
  }
  return r;
}
export const MAX_MODS = 2;
export function stackValue(s: Stack) {
  let v = item(s.id).value * s.n;
  if (s.lvl) v *= 1 + (s.lvl - 1) * 0.6;
  for (const m of s.mods ?? []) v += item(m).value;
  return Math.round(v);
}
