import { CANARY_RANGE } from '../data/recipes';
import { item, weaponStats, type Stack, type WStats } from '../data/items';
import { empty, mk, resize, type Slots } from './inv';
import type { LootBox, Machine } from './types';

export interface Cmd {
  mx: number; mz: number; sprint: boolean; crouch: boolean;
  aim: number | null; fire: boolean;
  roll?: boolean; reload?: boolean; swap?: boolean; interact?: boolean;
  /** use a medical item, or throw something at a point */
  use?: string | null; throwAt?: { id: string; x: number; z: number } | null; emote?: string | null; light?: boolean;
}
export const IDLE: Cmd = { mx: 0, mz: 0, sprint: false, crouch: false, aim: null, fire: false };

export interface Kit { weapons: [Stack | null, Stack | null]; shield: Stack | null; pack: Stack | null; bag: Slots; pocket: Slots }
export const emptyKit = (): Kit => ({ weapons: [null, null], shield: null, pack: null, bag: empty(6), pocket: empty(1) });
/** Without a backpack there is still room in the jacket. */
export const BASE_SLOTS = 6;
export const packSlots = (p: Stack | null) => (p ? item(p.id).slots! : BASE_SLOTS);
export function fitBag(k: Kit) { return resize(k.bag, packSlots(k.pack)); }

export interface Action { t: number; dur: number; kind: 'reload' | 'use' | 'open' | 'call' | 'go' | 'hatch' | 'hack' | 'revive' | 'letter' | 'up'; id?: string; ref?: unknown }

let nextId = 1;
export class Raider {
  id = nextId++;
  kind = 'raider' as const;
  x = 0; y = 0; z = 0; vx = 0; vz = 0; yaw = 0; moveYaw = 0; fallV = 0;
  hp = 100; maxHp = 100; shield = 0; shieldMax = 0; stam = 100;
  kit: Kit = emptyKit();
  cur: 0 | 1 = 0;
  crouch = false; aiming = false; sprinting = false; light = false;
  rollT = 0; rollX = 0; rollZ = 0; rollCd = 0;
  cool = 0; bloom = 0; focus = 0; act: Action | null = null; swapT = 0;
  downed = false; bleed = 0; dead = false; gone = false;
  burnT = 0; latched: Machine | null = null; lastShot = -99; lastHurt = -99; lastHurtBy = 0;
  hidden = 0; inBush = false; indoors = -1; expo = 1; speed = 0; stepD = 0; lit = 0;
  aimPt: { x: number; y: number; z: number; ent: Raider | Machine; part?: string; weak?: boolean } | null = null;
  openBox: LootBox | null = null;
  say: { key: string; text: number; t: number } | null = null;
  kills: Record<string, number> = {}; dmgDone = 0; looted = 0; helped = 0; murders = 0;
  voice = Math.random();
  slowT = 0; cold = 0; throwCd = 0; fistCd = 0;
  canaryLvl = 1;
  /** how often one can still get up alone; safe until; when luck returns */ ups = 0; guard = -1; luckT = -1;
  /** seconds with a pillbug on the back, changes of direction, last direction */ latchT = 0; wig = 0; wigYaw = 0;

  constructor(public name: string, public isPlayer = false, public outfit = 0) {}
  get weapon(): Stack | null { return this.kit.weapons[this.cur]; }
  private wsKey = ''; private ws: WStats | null = null;
  get stats(): WStats | null {
    const w = this.weapon;
    if (!w) return null;
    const key = w.id + (w.lvl ?? 1) + (w.mods ?? []).join();
    if (key !== this.wsKey) { this.wsKey = key; this.ws = weaponStats(w); }
    return this.ws;
  }
  get eye() { return this.y + (this.downed ? 0.5 : this.crouch && !this.aiming ? 0.95 : 1.5); }
  get height() { return this.downed ? 0.6 : this.rollT > 0 ? 0.8 : this.crouch && !this.aiming ? 1.05 : 1.75; }
  get canary() { return CANARY_RANGE[this.canaryLvl - 1]; }
  equip(k: Kit) {
    this.kit = k;
    this.shieldMax = k.shield ? item(k.shield.id).shield! : 0;
    this.shield = this.shieldMax;
    if (!k.weapons[0] && k.weapons[1]) this.cur = 1;
  }
}
export const simpleKit = (w: string, ammoN: number, extra: Stack[] = [], shield?: string, pack = 'sack1'): Kit => {
  const k = emptyKit();
  k.weapons[0] = mk(w); k.pack = mk(pack); fitBag(k);
  const all = [mk(item(w).w!.ammo, ammoN), ...extra];
  let i = 0;
  for (const s of all) k.bag[i++] = s;
  if (shield) k.shield = mk(shield);
  return k;
};
