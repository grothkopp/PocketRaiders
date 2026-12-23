import type { MDef, MType, PartDef } from '../data/machines';
import type { Stack } from '../data/items';
import type { Collider } from './world';
import type { Bush, ExitSpot, LootType } from './mapgen';
import type { Raider } from './raider';

export interface LootBox {
  id: number; x: number; y: number; z: number; rot: number; type: LootType; tier: number; items: (Stack | null)[];
  /** how many slots have been revealed */
  shown: number; opened: boolean; t: number; owner?: string;
}
export interface Part { d: PartDef; hp: number; broken: boolean; lx: number; ly: number; lz: number; x: number; y: number; z: number }
export interface Foot { x: number; y: number; z: number; sx: number; sz: number; tx: number; tz: number; t: number; lift: number }
export interface Track { id: number; aw: number; x: number; z: number; t: number; seen: boolean }
export type MState = 'patrol' | 'look' | 'combat' | 'search' | 'dormant' | 'dead';
export interface Machine {
  id: number; kind: 'machine'; type: MType; def: MDef; x: number; y: number; z: number; vx: number; vz: number; yaw: number; pitch: number;
  hp: number; parts: Part[]; state: MState; stT: number; alert: 0 | 1 | 2;
  home: { x: number; z: number; r: number; yaw: number }; goal: { x: number; z: number } | null; path: { x: number; z: number }[] | null; pathT: number;
  tracks: Map<number, Track>; target: number; senseT: number;
  mode: string; mt: number; cd: number; cd2: number; shots: number; open: number; stun: number; off: boolean; dead: boolean; deadT: number;
  feet: Foot[]; dir: { x: number; z: number }; aim: { x: number; y: number; z: number }; orbit: number; hitT: number; stuckT: number; thr: number; topple: number; toppled: number; warned: boolean; hurtBy: number; seed: number; latch: number; giantI: number;
}
export interface Bullet { x: number; y: number; z: number; vx: number; vy: number; vz: number; dmg: number; pen: number; owner: number; mach: boolean; left: number; bolt: boolean }
export interface Grenade { id: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; owner: number; n: number; rest: boolean; dead: boolean }
export interface Shell { x: number; y: number; z: number; t: number; dur: number; r: number; dmg: number; owner: number; sx: number; sy: number; sz: number }
export interface Fire { x: number; y: number; z: number; r: number; t: number; owner: number }
export interface Smoke { x: number; y: number; z: number; r: number; t: number }
export interface Barrel { x: number; y: number; z: number; hp: number; col: Collider; dead: boolean }
export interface Exit { spot: ExitSpot; state: 'idle' | 'called' | 'open' | 'leaving' | 'closed'; t: number; closeAt: number; by: number }
export interface Ev { t: string; x: number; y: number; z: number; [k: string]: any }
export type Entity = Raider | Machine;
export type { Bush };
