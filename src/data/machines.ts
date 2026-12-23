import type { Tx } from '../core/i18n';

export type MType = 'melder' | 'nieter' | 'assel' | 'walze' | 'posten' | 'brenner' | 'steiger' | 'ober';
export interface PartDef {
  id: string; x: number; y: number; z: number; r: number; armor: number; mul: number;
  /** breakable parts have their own health */
  hp?: number; weak?: boolean;
  /** only vulnerable while the machine is open */
  open?: boolean; name?: Tx;
}
export interface MDef {
  name: Tx; hp: number; r: number; speed: number; turn: number; sight: number; fov: number; hear: number; fly?: number; clear: number;
  parts: PartDef[]; value: number;
  what: Tx; weakness: Tx; tip: Tx;
}
export const MACHINES: Record<MType, MDef> = {
  melder: {
    name: ['Spotter', 'Melder'], hp: 42, r: 0.5, speed: 3.6, turn: 2.4, sight: 9, fov: 3.2, hear: 0.8, fly: 5, clear: 0, value: 1,
    parts: [{ id: 'body', x: 0, y: 0, z: 0, r: 0.5, armor: 1, mul: 1 }, { id: 'eye', x: 0, y: -0.12, z: 0.45, r: 0.27, armor: 0, mul: 2.6, weak: true, name: ['Lens', 'Linse'] }],
    what: ['Has no weapon, only a searchlight. Two seconds in the beam and it calls in everything within sixty metres.', 'Hat keine Waffe, nur einen Suchscheinwerfer. Zwei Sekunden im Kegel, und er ruft alles im Umkreis von sechzig Metern.'],
    weakness: ['The lens at the front. One clean bolt is enough.', 'Die Linse vorn. Ein sauberer Bolzen genügt.'],
    tip: ['It only sees what its light touches. Let it pass, or shoot before the siren is up to speed.', 'Er sieht nur, was sein Licht berührt. Lass ihn vorbei oder schieß, bevor die Sirene hochläuft.'],
  },
  nieter: {
    name: ['Riveter', 'Nieter'], hp: 190, r: 0.9, speed: 5, turn: 2.6, sight: 21, fov: 1.0, hear: 1, fly: 4.2, clear: 0, value: 3,
    parts: [
      { id: 'plate', x: 0, y: -0.1, z: 0.6, r: 0.55, armor: 6, mul: 0.7 }, { id: 'body', x: 0, y: 0, z: -0.25, r: 0.5, armor: 2, mul: 1 },
      { id: 'jetL', x: -1.05, y: 0.05, z: -0.1, r: 0.4, armor: 1, mul: 1, hp: 48, weak: true, name: ['Left jet', 'Linke Düse'] },
      { id: 'jetR', x: 1.05, y: 0.05, z: -0.1, r: 0.4, armor: 1, mul: 1, hp: 48, weak: true, name: ['Right jet', 'Rechte Düse'] }],
    what: ['Circles you and drives rivets in bursts. A red line shows where the next burst will go.', 'Umkreist dich und schießt Nieten in Salven. Eine rote Linie zeigt, wohin die nächste geht.'],
    weakness: ['The two jets at the sides. Losing one makes it lurch and sink, losing both brings it down.', 'Die beiden Düsen an den Seiten. Ohne eine taumelt er und sinkt, ohne beide stürzt er ab.'],
    tip: ['Break the line of sight during the red line. Rifle rounds beat pistol rounds on its front plate.', 'Unterbrich die Sichtlinie, solange die rote Linie steht. Vorn an der Platte hilft nur schwere Munition.'],
  },
  assel: {
    name: ['Pillbug', 'Assel'], hp: 75, r: 0.45, speed: 5.4, turn: 8, sight: 9, fov: 3.2, hear: 0.7, clear: 1, value: 1,
    parts: [{ id: 'shell', x: 0, y: 0.4, z: 0, r: 0.5, armor: 6, mul: 1 }, { id: 'belly', x: 0, y: 0.45, z: 0, r: 0.6, armor: 0, mul: 2.4, weak: true, open: true, name: ['Belly', 'Bauch'] }],
    what: ['Lies curled up indoors and looks like scrap. Jumps, holds on, and drills.', 'Liegt eingerollt in Gebäuden und sieht aus wie Schrott. Springt, klammert sich fest und bohrt.'],
    weakness: ['The belly, while it is in the air or lying on its back.', 'Der Bauch, solange sie in der Luft ist oder auf dem Rücken liegt.'],
    tip: ['Roll to throw it off. It lands on its back and needs a moment. You can hear it ticking through the wall.', 'Mit einer Rolle wirfst du sie ab. Sie landet auf dem Rücken und braucht einen Moment. Durch die Wand hört man sie ticken.'],
  },
  walze: {
    name: ['Roller', 'Walze'], hp: 360, r: 1.05, speed: 3.4, turn: 1.9, sight: 20, fov: 0.9, hear: 1, clear: 2, value: 4,
    parts: [
      { id: 'drum', x: 0, y: 1, z: 0, r: 1.0, armor: 9, mul: 0.8 },
      { id: 'hubL', x: -0.95, y: 1, z: 0, r: 0.45, armor: 2, mul: 1.8, weak: true, name: ['Hub', 'Nabe'] }, { id: 'hubR', x: 0.95, y: 1, z: 0, r: 0.45, armor: 2, mul: 1.8, weak: true, name: ['Hub', 'Nabe'] },
      { id: 'core', x: 0, y: 1.9, z: 0, r: 0.6, armor: 0, mul: 3, weak: true, open: true, name: ['Core', 'Kern'] }],
    what: ['Revs up, then comes at you in a straight line. Nothing on foot outruns it.', 'Dreht hoch und kommt dann in gerader Linie. Zu Fuß läuft ihr keiner davon.'],
    weakness: ['The hubs on both sides. When it crashes into something solid, it springs open and shows its core.', 'Die Naben an beiden Seiten. Prallt sie gegen etwas Festes, springt sie auf und zeigt den Kern.'],
    tip: ['Stand in front of a wall and step aside at the last moment.', 'Stell dich vor eine Wand und geh im letzten Moment zur Seite.'],
  },
  posten: {
    name: ['Sentry', 'Posten'], hp: 210, r: 0.55, speed: 0, turn: 1.5, sight: 20, fov: 0.42, hear: 0.5, clear: 1, value: 2,
    parts: [{ id: 'head', x: 0, y: 2.2, z: 0.25, r: 0.5, armor: 6, mul: 0.8 }, { id: 'mast', x: 0, y: 1, z: 0, r: 0.35, armor: 6, mul: 0.4 },
      { id: 'gen', x: 0, y: 1.8, z: -0.55, r: 0.42, armor: 0, mul: 3, weak: true, name: ['Generator', 'Generator'] }],
    what: ['Stands guard and sweeps the area with a laser. Whoever crosses it gets shot until out of sight.', 'Steht Wache und tastet die Gegend mit einem Laser ab. Wer hineinläuft, wird beschossen, bis er weg ist.'],
    weakness: ['The generator on its back. If you sneak up from behind, you can simply switch it off.', 'Der Generator am Rücken. Wer von hinten heranschleicht, kann ihn einfach abschalten.'],
    tip: ['Watch the sweep, move when it looks away.', 'Beobachte den Schwenk und geh, wenn er wegsieht.'],
  },
  brenner: {
    name: ['Burner', 'Brenner'], hp: 440, r: 1.0, speed: 3.1, turn: 1.5, sight: 17, fov: 0.95, hear: 1.1, clear: 2, value: 5,
    parts: [{ id: 'plate', x: 0, y: 1.1, z: 0.95, r: 0.8, armor: 9, mul: 0.6 }, { id: 'body', x: 0, y: 1.1, z: 0, r: 0.8, armor: 4, mul: 0.9 },
      { id: 'tank', x: 0, y: 1.5, z: -0.95, r: 0.55, armor: 1, mul: 1, hp: 85, weak: true, name: ['Fuel tank', 'Brennstofftank'] }],
    what: ['Slow, armoured, and it burns down whatever you hide in.', 'Langsam, gepanzert, und er brennt nieder, worin du dich versteckst.'],
    weakness: ['The tank on its back. When it goes up, not much of the Burner is left.', 'Der Tank am Rücken. Geht er hoch, bleibt vom Brenner nicht viel übrig.'],
    tip: ['It turns slowly. A wind-up alarm in front of it, you behind it.', 'Er dreht sich langsam. Den Wecker vor ihn, dich hinter ihn.'],
  },
  steiger: {
    name: ['Foreman', 'Steiger'], hp: 1100, r: 1.7, speed: 2.5, turn: 1.1, sight: 25, fov: 1.0, hear: 1.3, clear: 3, value: 12,
    parts: [
      { id: 'body', x: 0, y: 3.3, z: 0, r: 1.25, armor: 7, mul: 0.8 },
      { id: 'head', x: 0, y: 2.9, z: 1.5, r: 0.52, armor: 3, mul: 1.2, hp: 170, weak: true, name: ['Sensor head', 'Sensorkopf'] },
      { id: 'vent', x: 0, y: 3.7, z: -1.3, r: 0.7, armor: 0, mul: 2.6, weak: true, open: true, name: ['Cooling vent', 'Kühlschacht'] },
      { id: 'knee0', x: -2, y: 2.4, z: 1.6, r: 0.55, armor: 3, mul: 1, hp: 150, weak: true, name: ['Knee joint', 'Kniegelenk'] }, { id: 'knee1', x: 2, y: 2.4, z: 1.6, r: 0.55, armor: 3, mul: 1, hp: 150, weak: true, name: ['Knee joint', 'Kniegelenk'] },
      { id: 'knee2', x: -2, y: 2.4, z: -1.6, r: 0.55, armor: 3, mul: 1, hp: 150, weak: true, name: ['Knee joint', 'Kniegelenk'] }, { id: 'knee3', x: 2, y: 2.4, z: -1.6, r: 0.55, armor: 3, mul: 1, hp: 150, weak: true, name: ['Knee joint', 'Kniegelenk'] }],
    what: ['Four legs, twin guns, mortar. If you hide, it shells your hiding place. If you come close, it stamps.', 'Vier Beine, Zwillingsgeschütz, Mörser. Wer sich versteckt, wird beschossen. Wer nah kommt, wird getreten.'],
    weakness: ['Two broken knees bring it down for a few seconds. After a mortar salvo the cooling vent at the back stands open.', 'Zwei zerstörte Knie werfen ihn für einige Sekunden um. Nach einer Mörsersalve steht hinten der Kühlschacht offen.'],
    tip: ['Without its head it fires blind. Do not go alone unless you have heavy rounds.', 'Ohne Kopf schießt er blind. Geh nicht allein, außer mit schwerer Munition.'],
  },
  ober: {
    name: ['The Overman', 'Obersteiger'], hp: 5200, r: 4, speed: 2.6, turn: 0.4, sight: 30, fov: 3.2, hear: 1.2, fly: 13, clear: 0, value: 40,
    parts: [{ id: 'body', x: 0, y: 0, z: 0, r: 3.2, armor: 12, mul: 0.5 },
      { id: 'vent0', x: 0, y: 2.6, z: 0, r: 1, armor: 0, mul: 2.4, weak: true, open: true, name: ['Heat shaft', 'Hitzeschacht'] }, { id: 'vent1', x: 0, y: 2.6, z: 0, r: 1, armor: 0, mul: 2.4, weak: true, open: true, name: ['Heat shaft', 'Hitzeschacht'] }, { id: 'vent2', x: 0, y: 2.6, z: 0, r: 1, armor: 0, mul: 2.4, weak: true, open: true, name: ['Heat shaft', 'Hitzeschacht'] }],
    what: ['You feel it before you see it. Three legs, one light. It is looking for you, not for a fight.', 'Man spürt ihn, bevor man ihn sieht. Drei Beine, ein Licht. Er sucht dich, keinen Kampf.'],
    weakness: ['After the beam, heat shafts glow in all three legs. Only then does anything get through to it.', 'Nach dem Strahl glühen in allen drei Beinen Hitzeschächte. Nur dann kommt etwas zu ihm durch.'],
    tip: ['Go indoors or into a bush and crouch. Its light does not find you there.', 'Geh in ein Haus oder duck dich in ein Gebüsch. Dort findet dich sein Licht nicht.'],
  },
};
export const MTYPES = Object.keys(MACHINES) as MType[];
