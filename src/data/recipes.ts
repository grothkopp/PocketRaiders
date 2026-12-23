import type { Tx } from '../core/i18n';

export interface Recipe { out: string; n: number; lvl: 1 | 2 | 3; cost: Record<string, number> }
export const RECIPES: Recipe[] = [
  { out: 'm_leicht', n: 30, lvl: 1, cost: { schrott: 2, chemie: 1 } },
  { out: 'm_schrot', n: 10, lvl: 1, cost: { schrott: 3, chemie: 1 } },
  { out: 'm_bolzen', n: 6, lvl: 1, cost: { schrott: 4 } },
  { out: 'm_schwer', n: 20, lvl: 1, cost: { schrott: 3, chemie: 2 } },
  { out: 'm_zelle', n: 40, lvl: 2, cost: { akku: 1, draht: 2 } },
  { out: 'verband', n: 2, lvl: 1, cost: { stoff: 3 } },
  { out: 'zellpack', n: 2, lvl: 1, cost: { draht: 3, chemie: 2 } },
  { out: 'kasten', n: 1, lvl: 2, cost: { stoff: 4, chemie: 4 } },
  { out: 'spritze', n: 1, lvl: 2, cost: { chemie: 5, elektronik: 1 } },
  { out: 'koeder', n: 2, lvl: 1, cost: { schrott: 2, draht: 1 } },
  { out: 'rauch', n: 2, lvl: 1, cost: { stoff: 2, chemie: 2 } },
  { out: 'splitter', n: 1, lvl: 1, cost: { schrott: 5, chemie: 3 } },
  { out: 'blitz', n: 1, lvl: 2, cost: { akku: 1, draht: 4 } },
  { out: 'mine', n: 1, lvl: 2, cost: { blech: 2, chemie: 4, elektronik: 1 } },
  { out: 'schluessel', n: 1, lvl: 2, cost: { blech: 2, t_posten: 1 } },
  { out: 'spatz', n: 1, lvl: 1, cost: { schrott: 8, blech: 1 } },
  { out: 'ratsche', n: 1, lvl: 1, cost: { schrott: 10, getriebe: 3, blech: 2 } },
  { out: 'besen', n: 1, lvl: 1, cost: { schrott: 8, blech: 4 } },
  { out: 'nagler', n: 1, lvl: 2, cost: { blech: 4, getriebe: 4, draht: 6 } },
  { out: 'kardan', n: 1, lvl: 2, cost: { blech: 6, getriebe: 5, t_walze: 1 } },
  { out: 'langholz', n: 1, lvl: 3, cost: { blech: 8, optik: 2, t_nieter: 2 } },
  { out: 'umspanner', n: 1, lvl: 3, cost: { akku: 4, elektronik: 6, t_steiger: 1 } },
  { out: 'hammer', n: 1, lvl: 3, cost: { blech: 12, getriebe: 8, t_steiger: 1, t_brenner: 2 } },
  { out: 'schild1', n: 1, lvl: 1, cost: { elektronik: 2, blech: 2 } },
  { out: 'schild2', n: 1, lvl: 2, cost: { elektronik: 5, akku: 2, t_melder: 2 } },
  { out: 'schild3', n: 1, lvl: 3, cost: { elektronik: 8, akku: 4, t_steiger: 1 } },
  { out: 'sack1', n: 1, lvl: 1, cost: { stoff: 6 } },
  { out: 'sack2', n: 1, lvl: 1, cost: { stoff: 14, getriebe: 1 } },
  { out: 'sack3', n: 1, lvl: 3, cost: { stoff: 20, blech: 6, t_assel: 3 } },
  { out: 'griff', n: 1, lvl: 1, cost: { blech: 2, stoff: 2 } },
  { out: 'daempfer', n: 1, lvl: 2, cost: { blech: 3, stoff: 5, t_nieter: 1 } },
  { out: 'visier', n: 1, lvl: 2, cost: { optik: 2, blech: 1 } },
  { out: 'trommel', n: 1, lvl: 2, cost: { blech: 4, getriebe: 2 } },
];
/** Kosten, um eine Waffe eine Stufe zu verbessern. */
export const WEAPON_UP: Record<2 | 3, Record<string, number>> = {
  2: { blech: 3, getriebe: 2 }, 3: { blech: 6, getriebe: 4, t_walze: 1 },
};
export type UpId = 'werkbank' | 'spind' | 'tasche' | 'kanari';
export const UPGRADES: Record<UpId, { name: Tx; desc: Tx[]; max: number; cost: Record<string, number>[]; marks: number[] }> = {
  werkbank: { name: ['Workbench', 'Werkbank'], max: 3, desc: [['Basic equipment', 'Grundausstattung'], ['Tier 2: Cardan, Carpenter, attachments', 'Stufe 2: Kardan, Zimmermann, Anbauteile'], ['Tier 3: Longwood, Stepdown, Jackhammer', 'Stufe 3: Langholz, Umspanner, Presslufthammer']],
    cost: [{ schrott: 20, blech: 5, getriebe: 3 }, { blech: 12, elektronik: 8, t_walze: 2 }], marks: [400, 1500] },
  spind: { name: ['Locker', 'Spind'], max: 4, desc: [['48 slots', '48 Fächer'], ['64 slots', '64 Fächer'], ['84 slots', '84 Fächer'], ['110 slots', '110 Fächer']],
    cost: [{ schrott: 15, stoff: 6 }, { blech: 8, schrott: 20 }, { blech: 16, getriebe: 8 }], marks: [250, 700, 1600] },
  tasche: { name: ['Inside pocket', 'Innentasche'], max: 3, desc: [['1 slot stays yours even if you die', '1 Fach bleibt dir auch beim Tod'], ['2 slots stay yours', '2 Fächer bleiben dir'], ['3 slots stay yours', '3 Fächer bleiben dir']],
    cost: [{ stoff: 12, draht: 6 }, { stoff: 20, t_assel: 3 }], marks: [500, 1400] },
  kanari: { name: ['Canary', 'Kanarienvogel'], max: 3, desc: [['Falls silent when machines are within 18 metres', 'Verstummt, wenn Maschinen näher als 18 Meter sind'], ['Notices them from 25 metres', 'Merkt es ab 25 Metern'], ['Notices them from 32 metres, and strange raiders too', 'Merkt es ab 32 Metern und warnt vor fremden Raidern']],
    cost: [{ draht: 8, stoff: 4 }, { elektronik: 6, t_melder: 3 }], marks: [300, 1100] },
};
export const STASH_SLOTS = [48, 64, 84, 110];
export const CANARY_RANGE = [18, 25, 32];
