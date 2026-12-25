import { Rng, clamp, fbm, lerp, smooth, dist2, TAU } from '../core/math';
import { HALF, MOVE, SHOT, SIGHT, World, type Collider, type Surf } from './world';

export type MapId = 'restloch' | 'ebbe' | 'siedlung';
export interface Prop { t: string; x: number; z: number; y: number; rot: number; s: number; seed: number; a: number; b: number; c: number }
export type LootType = 'kiste' | 'spind' | 'schrank' | 'medi' | 'waffen' | 'koffer' | 'auto' | 'technik' | 'rucksack' | 'wrack';
export interface LootSpot { x: number; z: number; y: number; rot: number; type: LootType; tier: number }
export interface WallBox { x: number; z: number; hx: number; hz: number; y0: number; y1: number; k: 'wand' | 'sockel' | 'sturz' | 'schutt' | 'innen' }
export interface Bld {
  x: number; z: number; y: number; rot: number; w: number; d: number; floors: number; style: BStyle; ruin: number; seed: number;
  walls: WallBox[]; h: number; name?: string; doors: { x: number; z: number }[];
}
export type BStyle = 'haus' | 'platte' | 'halle' | 'kirche' | 'kiosk' | 'schuppen' | 'beton';
export interface Bush { x: number; z: number; y: number; r: number; seed: number; kind: 'busch' | 'schilf' | 'farn'; burnt: boolean }
export interface Lamp { x: number; z: number; y: number; h: number; col: number; flicker: boolean; r: number }
export interface ExitSpot { x: number; z: number; y: number; rot: number; name: string; hatch: boolean }
export interface MSpawn { type: string; x: number; z: number; r: number; p: number }
export interface Road { pts: [number, number][]; w: number; k: 'asphalt' | 'erde' | 'schiene' | 'platten' }
export interface Poi { name: string; x: number; z: number; r: number; tier: number }
export interface GameMap {
  id: MapId; world: World; props: Prop[]; blds: Bld[]; loot: LootSpot[]; bushes: Bush[]; lamps: Lamp[]; exits: ExitSpot[];
  spawns: { x: number; z: number }[]; machines: MSpawn[]; roads: Road[]; pois: Poi[]; giant: { x: number; z: number }[]; barrels: { x: number; z: number }[];
}

interface Pad { x: number; z: number; hx: number; hz: number; rot: number; y: number; f: number }
interface Ramp { x0: number; z0: number; x1: number; z1: number; w: number }
type PDef = { r: number; col?: (w: World, p: Prop) => void };

const ALL = MOVE | SIGHT | SHOT;
/** Trunks, legs and poles: they stop bullets, but nobody loses sight of anything behind them. */
const THIN = MOVE | SHOT;
const boxed = (hx: number, hz: number, h: number, surf: Surf, mask = ALL): PDef['col'] => (w, p) =>
  w.addBox(p.x, p.z, hx * p.s, hz * p.s, p.rot, p.y - 1, p.y + h * p.s, mask, surf);
const round = (r: number, h: number, surf: Surf, mask = ALL): PDef['col'] => (w, p) =>
  w.addCircle(p.x, p.z, r * p.s, p.y - 1, p.y + h * p.s, mask, surf);
/** Box relative to the part */
const part = (w: World, p: Prop, lx: number, lz: number, hx: number, hz: number, y0: number, y1: number, rot = 0, mask = ALL, surf: Surf = 'metall') => {
  const c = Math.cos(p.rot), s = Math.sin(p.rot);
  w.addBox(p.x + (lx * c + lz * s) * p.s, p.z + (-lx * s + lz * c) * p.s, hx * p.s, hz * p.s, p.rot + rot, p.y + y0 * p.s, p.y + y1 * p.s, mask, surf);
};

/** Scenery with footprint and collision. The looks are in view/props.ts. */
export const PROPS: Record<string, PDef> = {
  auto: { r: 2.4, col: (w, p) => { part(w, p, 0, 0, 0.95, 2.1, -1, 0.95); part(w, p, 0, -0.2, 0.85, 1.1, 0.9, 1.45); } },
  transporter: { r: 3, col: boxed(1.1, 2.7, 2.3, 'metall') },
  laster: { r: 4.5, col: boxed(1.3, 4.2, 3, 'metall') },
  bus: { r: 6, col: boxed(1.35, 5.6, 3, 'metall') },
  tram: { r: 8, col: boxed(1.3, 7.5, 3.3, 'metall') },
  waggon: { r: 6, col: boxed(1.4, 5.5, 2.4, 'metall') },
  container: { r: 3.4, col: (w, p) => { w.addBox(p.x, p.z, 1.22, 3.05, p.rot, p.y - 1, p.y + 2.6 * (1 + p.a), ALL, 'metall'); } },
  offencontainer: { r: 3.6, col: (w, p) => { part(w, p, -1.25, 0, 0.08, 3.05, -1, 2.6); part(w, p, 1.25, 0, 0.08, 3.05, -1, 2.6); part(w, p, 0, -3.05, 1.25, 0.08, -1, 2.6); } },
  sperre: { r: 1.3, col: boxed(1.2, 0.3, 0.95, 'stein', MOVE | SHOT) },
  sandsack: { r: 1.4, col: boxed(1.3, 0.38, 0.85, 'holz', MOVE | SHOT) },
  kisten: { r: 1.1, col: boxed(0.8, 0.7, 1.35, 'holz') },
  paletten: { r: 1, col: boxed(0.65, 0.65, 0.8, 'holz', MOVE | SHOT) },
  rohre: { r: 2.4, col: boxed(0.9, 2.2, 1.0, 'metall', MOVE | SHOT) },
  schutt: { r: 1.9, col: round(1.3, 0.85, 'stein', MOVE | SHOT) },
  schutthaufen: { r: 3.2, col: round(2.4, 2.2, 'stein') },
  fels: { r: 1.6, col: round(1.15, 1.7, 'stein') },
  brocken: { r: 0.9, col: round(0.6, 0.7, 'stein', MOVE | SHOT) },
  baum: { r: 1.4, col: round(0.28, 7, 'holz', THIN) },
  birke: { r: 1.3, col: round(0.2, 7, 'holz', THIN) },
  totbaum: { r: 1.2, col: round(0.25, 5, 'holz', THIN) },
  stumpf: { r: 0.7, col: round(0.38, 0.6, 'holz', MOVE | SHOT) },
  stamm: { r: 2.2, col: boxed(0.35, 2.2, 0.7, 'holz', MOVE | SHOT) },
  laterne: { r: 0.5, col: round(0.12, 6, 'metall', MOVE | SHOT) },
  zaun: { r: 1.6, col: boxed(1.5, 0.06, 2, 'metall', MOVE) },
  mauer: { r: 1.6, col: boxed(1.5, 0.16, 1.15, 'stein', MOVE | SHOT) },
  schild: { r: 0.6, col: round(0.1, 2.4, 'metall', MOVE) },
  grab: { r: 0.6, col: boxed(0.4, 0.12, 0.95, 'stein', MOVE | SHOT) },
  tank: { r: 3.4, col: round(2.8, 5, 'metall') },
  silo: { r: 4.4, col: round(3.8, 16, 'stein') },
  schornstein: { r: 3, col: round(2.2, 40, 'stein') },
  trafo: { r: 2.2, col: boxed(1.4, 1.7, 2.7, 'metall') },
  mast: { r: 2.4, col: (w, p) => { for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(w, p, a * 1.7, b * 1.7, 0.16, 0.16, -1, 12, 0, THIN); } },
  spielplatz: { r: 3, col: (w, p) => { for (const x of [-2, 2]) part(w, p, x, 0, 0.1, 0.1, -1, 2.4, 0, THIN); } },
  boot: { r: 3.6, col: boxed(1.3, 3.2, 1.9, 'holz') },
  boje: { r: 1, col: round(0.8, 1.9, 'metall', THIN) },
  anker: { r: 1.6, col: boxed(1.0, 0.3, 1.0, 'metall', MOVE | SHOT) },
  zelt: { r: 2, col: boxed(1.2, 1.5, 1.3, 'laub') },
  feuerstelle: { r: 0.8 },
  bank: { r: 1, col: boxed(0.9, 0.3, 0.8, 'holz', MOVE | SHOT) },
  haltestelle: { r: 2, col: (w, p) => { part(w, p, 0, -0.7, 1.7, 0.06, -1, 2.3, 0, MOVE | SHOT); part(w, p, -1.7, 0, 0.06, 0.7, -1, 2.3, 0, MOVE | SHOT); } },
  // a = length of the belt, b = height
  band: { r: 2, col: (w, p) => { const n = Math.max(1, Math.round(p.a / 9)); for (let i = 0; i <= n; i++) { const lz = -p.a / 2 + (p.a * i) / n; for (const x of [-1.2, 1.2]) part(w, p, x, lz, 0.18, 0.3, -9, p.b, 0, THIN); } } },
  portalkran: { r: 9, col: (w, p) => { for (const a of [-7, 7]) for (const b of [-5, 5]) part(w, p, a, b, 0.7, 1.1, -5, 20, 0, THIN); } },
  bagger: {
    r: 13, col: (w, p) => {
      part(w, p, -5.5, -3, 1.9, 6, -1, 3); part(w, p, 5.5, -3, 1.9, 6, -1, 3); part(w, p, 0, 7.5, 2.2, 4.4, -1, 3);
      part(w, p, 0, 0, 3, 3, -1, 9); part(w, p, 0, 34, 1.4, 6.6, -4, 14);
    },
  },
  frachter: {
    r: 12, col: (w, p) => {
      // hull with two cracks that lead into the hold
      for (const sx of [-1, 1]) {
        part(w, p, sx * 6.6, -24, 0.35, 8, -2, 8); part(w, p, sx * 6.6, sx > 0 ? -2.5 : 2.5, 0.35, 10, -2, 8);
        part(w, p, sx * 6.6, 21, 0.35, sx > 0 ? 9 : 5, -2, 8);
        part(w, p, sx * 3.6, 34, 0.35, 5.4, -2, 9, sx * -0.6);
      }
      part(w, p, 0, -32, 6.6, 0.35, -2, 9);
      part(w, p, -2.2, -10, 4.2, 0.2, -2, 6); part(w, p, 2.4, 12, 4, 0.2, -2, 6);
      part(w, p, 3.4, -27, 2.6, 0.2, -2, 6);
    },
  },
  leuchtturm: { r: 4, col: round(3, 26, 'stein') },
  schuessel: { r: 9, col: (w, p) => { part(w, p, 0, 0, 3.4, 3.4, -2, 9, 0, ALL, 'stein'); for (const a of [-7, 7]) part(w, p, a, 3, 0.6, 0.6, -2, 8, 0, THIN); } },
  wrackriese: {
    r: 10, col: (w, p) => {
      w.addCircle(p.x, p.z, 5, p.y - 1, p.y + 7, ALL, 'metall');
      part(w, p, 10, 2, 5.4, 0.9, -1, 2.2, 0.2); part(w, p, -8, 6, 5.2, 0.9, -1, 2.0, 0.75); part(w, p, -5, -10, 0.9, 5.6, -1, 2.4, 0.35);
    },
  },
  kuehlturm: {
    r: 17, col: (w, p) => {
      const n = 30;
      for (let i = 0; i < n; i++) {
        if (i === 2 || i === 3 || i === 17 || i === 18 || i === 10) continue;
        const a = (i / n) * TAU;
        w.addBox(p.x + Math.sin(a) * 15, p.z + Math.cos(a) * 15, 1.7, 0.4, a, p.y - 2, p.y + 34, ALL, 'stein');
      }
    },
  },
  // furniture
  regal: { r: 1, col: boxed(1, 0.3, 1.9, 'metall') },
  tisch: { r: 0.9, col: boxed(0.8, 0.45, 0.78, 'holz', MOVE | SHOT) },
  bett: { r: 1.1, col: boxed(0.55, 1, 0.6, 'holz', MOVE | SHOT) },
  sofa: { r: 1, col: boxed(0.95, 0.42, 0.75, 'holz', MOVE | SHOT) },
  ofen: { r: 0.6, col: boxed(0.4, 0.4, 1.1, 'metall', MOVE | SHOT) },
  maschine: { r: 1.6, col: boxed(1.1, 1.3, 1.9, 'metall') },
  kirchenbank: { r: 1.2, col: boxed(1.3, 0.3, 0.85, 'holz', MOVE | SHOT) },
};

export const LOOT_SIZE: Record<LootType, [number, number, number]> = {
  kiste: [0.55, 0.38, 0.62], spind: [0.35, 0.3, 1.85], schrank: [0.6, 0.32, 1.9], medi: [0.4, 0.25, 1.2], waffen: [0.8, 0.32, 0.55],
  koffer: [0.4, 0.25, 0.36], auto: [0, 0, 0], technik: [0.5, 0.4, 1.3], rucksack: [0, 0, 0], wrack: [0, 0, 0],
};

export function toWorld(b: { x: number; z: number; rot: number }, lx: number, lz: number) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c };
}
export function toLocal(b: { x: number; z: number; rot: number }, x: number, z: number) {
  const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

function makeWalls(b: Bld, rng: Rng, doorN: number, parts: number) {
  const T = 0.16, H = b.h;
  const hw = b.w / 2, hd = b.d / 2;
  const sides = [
    { ax: 1, o: hd, L: b.w }, { ax: 1, o: -hd, L: b.w }, { ax: 0, o: hw, L: b.d }, { ax: 0, o: -hw, L: b.d },
  ];
  const order = rng.shuffle([0, 1, 2, 3]);
  const doorsOn = [0, 0, 0, 0];
  for (let i = 0; i < doorN; i++) doorsOn[order[i % 4]]++;
  sides.forEach((sd, si) => {
    const n = Math.max(1, Math.round(sd.L / 2.8)), bw = sd.L / n;
    const doorAt = new Set<number>();
    for (let k = 0, guard = 0; k < doorsOn[si] && guard < 20; guard++) { const q = rng.int(n > 2 ? 1 : 0, n > 2 ? n - 2 : n - 1); if (!doorAt.has(q)) { doorAt.add(q); k++; } }
    for (let i = 0; i < n; i++) {
      const m = -sd.L / 2 + bw * (i + 0.5);
      const seg = (from: number, to: number, y0: number, y1: number, k: WallBox['k']) => {
        const c = (from + to) / 2, h = (to - from) / 2;
        b.walls.push(sd.ax ? { x: c, z: sd.o, hx: h, hz: T, y0, y1, k } : { x: sd.o, z: c, hx: T, hz: h, y0, y1, k });
      };
      const a = m - bw / 2, e = m + bw / 2;
      if (doorAt.has(i)) {
        seg(a, a + 0.18, 0, H, 'wand'); seg(e - 0.18, e, 0, H, 'wand'); seg(a, e, 2.35, H, 'sturz');
        b.doors.push(sd.ax ? { x: m, z: sd.o } : { x: sd.o, z: m });
      } else if (rng.chance(b.ruin * 0.35) && i > 0 && i < n - 1) {
        seg(a, a + bw * 0.25, 0, H * rng.range(0.4, 0.8), 'wand'); seg(a + bw * 0.25, e, 0, rng.range(0.15, 0.32), 'schutt');
      } else if (rng.chance(b.ruin * 0.35)) seg(a, e, 0, rng.range(0.8, 1.2), 'wand');
      else if (b.style !== 'schuppen' && rng.chance(b.style === 'halle' || b.style === 'beton' ? 0.25 : 0.55)) {
        const q = bw * 0.24;
        seg(a, a + q, 0, H, 'wand'); seg(e - q, e, 0, H, 'wand'); seg(a + q, e - q, 0, 0.95, 'sockel'); seg(a + q, e - q, 2.25, H, 'sturz');
      } else seg(a, e, 0, H, 'wand');
    }
  });
  // inner walls across the long axis
  const long = b.w >= b.d;
  const L = long ? b.w : b.d, D = long ? b.d : b.w;
  for (let p = 1; p <= parts; p++) {
    const pos = -L / 2 + (L * p) / (parts + 1) + rng.range(-0.5, 0.5);
    const gap = rng.range(-D / 2 + 1.7, D / 2 - 1.7), g = 1.15;
    const add = (f: number, t: number) => {
      if (t - f < 0.3) return;
      const c = (f + t) / 2, h = (t - f) / 2;
      b.walls.push(long ? { x: pos, z: c, hx: 0.1, hz: h, y0: 0, y1: H, k: 'innen' } : { x: c, z: pos, hx: h, hz: 0.1, y0: 0, y1: H, k: 'innen' });
    };
    add(-D / 2, gap - g); add(gap + g, D / 2);
    b.doors.push(long ? { x: pos, z: gap } : { x: gap, z: pos });
  }
}

class MapB {
  w = new World();
  rng: Rng;
  props: Prop[] = []; blds: Bld[] = []; loot: LootSpot[] = []; bushes: Bush[] = []; lamps: Lamp[] = []; exits: ExitSpot[] = [];
  machines: MSpawn[] = []; roads: Road[] = []; pois: Poi[] = []; giant: { x: number; z: number }[] = []; barrels: { x: number; z: number }[] = [];
  private res: { x: number; z: number; r: number }[] = [];
  private pads: Pad[] = [];
  ramps: Ramp[] = [];
  constructor(seed: number, private base: (x: number, z: number) => number) { this.rng = new Rng(seed); }

  H = (x: number, z: number) => {
    let y = this.base(x, z);
    for (const r of this.ramps) {
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0, L2 = dx * dx + dz * dz;
      const t = ((x - r.x0) * dx + (z - r.z0) * dz) / L2;
      if (t < -0.12 || t > 1.12) continue;
      const tt = clamp(t, 0, 1);
      const d = Math.hypot(x - r.x0 - dx * tt, z - r.z0 - dz * tt);
      const k = 1 - smooth(r.w * 0.5, r.w * 0.5 + 2.2, d);
      if (k > 0) y = lerp(y, lerp(this.base(r.x0, r.z0), this.base(r.x1, r.z1), tt), k);
    }
    for (const p of this.pads) {
      const l = toLocal(p, x, z);
      const d = Math.hypot(Math.max(0, Math.abs(l.x) - p.hx), Math.max(0, Math.abs(l.z) - p.hz));
      if (d < p.f) y = lerp(p.y, y, smooth(0, p.f, d));
    }
    const e = Math.max(Math.abs(x), Math.abs(z));
    if (e > HALF - 2) y += smooth(HALF - 2, HALF + 13, e) * 11 + (e - HALF + 2) * 0.12 * fbm(x * 0.09, z * 0.09, 3);
    return y;
  };
  pad(x: number, z: number, hx: number, hz: number, rot: number, f = 4) { this.pads.push({ x, z, hx, hz, rot, y: this.H(x, z), f }); }
  reserve(x: number, z: number, r: number) { this.res.push({ x, z, r }); }
  free(x: number, z: number, r: number, roads = false) {
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 2 - r) return false;
    for (const q of this.res) if (Math.hypot(q.x - x, q.z - z) < q.r + r) return false;
    if (!roads) for (const rd of this.roads) {
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [ax, az] = rd.pts[i], [bx, bz] = rd.pts[i + 1], dx = bx - ax, dz = bz - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) < rd.w / 2 + r) return false;
      }
    }
    return true;
  }
  steep(x: number, z: number, r: number) {
    const h = this.H(x, z);
    return Math.abs(this.H(x + r, z) - h) > r * 0.45 || Math.abs(this.H(x - r, z) - h) > r * 0.45 || Math.abs(this.H(x, z + r) - h) > r * 0.45 || Math.abs(this.H(x, z - r) - h) > r * 0.45;
  }
  add(t: string, x: number, z: number, rot = 0, o: Partial<Prop> = {}) {
    const d = PROPS[t];
    if (!d) throw new Error('Unbekanntes Bauteil ' + t);
    const p: Prop = { t, x, z, y: 0, rot, s: 1, seed: this.rng.int(1, 1e9), a: 0, b: 0, c: 0, ...o };
    this.props.push(p);
    this.reserve(x, z, d.r * p.s);
    return p;
  }
  lootAt(type: LootType, x: number, z: number, rot: number, tier: number) { this.loot.push({ type, x, z, y: 0, rot, tier }); if (type !== 'auto') this.reserve(x, z, 0.8); }
  lamp(x: number, z: number, h = 5.4, col = 0xffc987, flicker = false, r = 11) { this.lamps.push({ x, z, y: 0, h, col, flicker, r }); }
  car(x: number, z: number, rot: number, t = 'auto', tier = 1, p = 0.5) {
    this.add(t, x, z, rot);
    if (this.rng.chance(p)) { const o = toWorld({ x, z, rot }, 0, -(t === 'auto' ? 2.45 : t === 'transporter' ? 3.05 : 4.6)); this.lootAt('auto', o.x, o.z, rot, tier); }
  }
  bush(x: number, z: number, r = 1.8, kind: Bush['kind'] = 'busch') { this.bushes.push({ x, z, y: 0, r, seed: this.rng.int(1, 1e9), kind, burnt: false }); this.reserve(x, z, r * 0.7); }
  scatter(n: number, area: [number, number, number, number], r: number, f: (x: number, z: number) => void, ok?: (x: number, z: number) => boolean, roads = false) {
    let done = 0;
    for (let i = 0; i < n * 14 && done < n; i++) {
      const x = this.rng.range(area[0], area[2]), z = this.rng.range(area[1], area[3]);
      if (!this.free(x, z, r, roads) || (ok && !ok(x, z)) || this.steep(x, z, Math.max(0.8, r * 0.7))) continue;
      f(x, z); done++;
    }
  }
  building(o: { x: number; z: number; w: number; d: number; rot?: number; style: BStyle; floors?: number; ruin?: number; doors?: number; parts?: number; tier: number; loot: number; furn?: string[]; name?: string; types?: LootType[] }) {
    const rng = this.rng, rot = o.rot ?? 0;
    this.pad(o.x, o.z, o.w / 2 + 0.6, o.d / 2 + 0.6, rot);
    const b: Bld = { x: o.x, z: o.z, y: 0, rot, w: o.w, d: o.d, floors: o.floors ?? 1, style: o.style, ruin: o.ruin ?? 0.4, seed: rng.int(1, 1e9), walls: [], h: o.style === 'halle' ? 5 : o.style === 'kirche' ? 5.5 : 3.1, doors: [], name: o.name };
    makeWalls(b, rng, o.doors ?? 2, o.parts ?? (Math.max(o.w, o.d) > 11 ? 1 : 0));
    this.blds.push(b);
    // put furniture along the walls
    const types = o.types ?? ['kiste', 'schrank', 'koffer', 'spind', 'medi'];
    const spots: { x: number; z: number; r: number }[] = [];
    const place = (r: number, f: (x: number, z: number, rot: number) => void, dep: number) => {
      for (let g = 0; g < 40; g++) {
        const side = rng.int(0, 3), hw = b.w / 2 - dep - 0.25, hd = b.d / 2 - dep - 0.25;
        const u = rng.range(-1, 1);
        const lx = side < 2 ? u * (b.w / 2 - r - 0.2) : side === 2 ? hw : -hw, lz = side < 2 ? (side ? -hd : hd) : u * (b.d / 2 - r - 0.2);
        const lr = side === 0 ? Math.PI : side === 1 ? 0 : side === 2 ? -Math.PI / 2 : Math.PI / 2;
        if (b.doors.some((q) => Math.hypot(q.x - lx, q.z - lz) < r + 1.6)) continue;
        if (spots.some((q) => Math.hypot(q.x - lx, q.z - lz) < q.r + r + 0.15)) continue;
        if (b.walls.some((q) => q.k === 'innen' && Math.abs(lx - q.x) < q.hx + r * 0.8 && Math.abs(lz - q.z) < q.hz + r * 0.8)) continue;
        spots.push({ x: lx, z: lz, r });
        const p = toWorld(b, lx, lz);
        f(p.x, p.z, rot + lr);
        return;
      }
    };
    for (let i = 0; i < o.loot; i++) { const t = rng.pick(types); const sz = LOOT_SIZE[t]; place(sz[0], (x, z, r) => this.lootAt(t, x, z, r, o.tier), sz[1]); }
    for (const f of o.furn ?? []) place(Math.min(1.2, PROPS[f].r), (x, z, r) => this.add(f, x, z, r), f === 'bett' ? 1 : f === 'maschine' ? 1.3 : 0.45);
    for (let i = -b.w / 2; i <= b.w / 2; i += 3) for (let j = -b.d / 2; j <= b.d / 2; j += 3) { const p = toWorld(b, i, j); this.reserve(p.x, p.z, 2.4); }
    for (const q of b.doors) { const p = toWorld(b, q.x * 1.25, q.z * 1.25); this.reserve(p.x, p.z, 1.8); }
    return b;
  }
  exit(x: number, z: number, rot: number, name: string, hatch = false) {
    if (!hatch) { this.pad(x, z, 3.2, 3.6, rot); this.reserve(x, z, 6); } else { this.pad(x, z, 1, 1, rot, 2); this.reserve(x, z, 2); }
    this.exits.push({ x, z, y: 0, rot, name, hatch });
  }
  poi(name: string, x: number, z: number, r: number, tier: number) { this.pois.push({ name, x, z, r, tier }); }

  finish(id: MapId): GameMap {
    const w = this.w;
    w.setHeights(this.H);
    for (const l of w.water) if (l.y === -999) l.y = w.h(l.x, l.z) + 0.7;
    for (const p of this.props) { p.y = w.h(p.x, p.z); PROPS[p.t].col?.(w, p); }
    for (const b of this.blds) {
      b.y = w.h(b.x, b.z);
      for (const q of b.walls) {
        const p = toWorld(b, q.x, q.z);
        const top = q.y1 >= b.h - 0.01 && q.k !== 'innen' ? b.y + b.h + (b.floors - 1) * 3 : b.y + q.y1;
        w.addBox(p.x, p.z, q.hx, q.hz, b.rot, q.y0 === 0 ? b.y - 1.5 : b.y + q.y0, top, q.y1 < 1.3 ? MOVE | SHOT : ALL, b.style === 'schuppen' || b.style === 'halle' ? 'metall' : 'stein');
      }
    }
    const lootCol = new Map<LootSpot, Collider>();
    for (const l of this.loot) {
      l.y = w.h(l.x, l.z);
      const s = LOOT_SIZE[l.type];
      if (s[0] > 0) lootCol.set(l, w.addBox(l.x, l.z, s[0], s[1], l.rot, l.y - 0.5, l.y + s[2], s[2] > 1.3 ? ALL : MOVE | SHOT, 'metall'));
    }
    for (const b of this.bushes) b.y = w.h(b.x, b.z);
    for (const l of this.lamps) l.y = w.h(l.x, l.z);
    for (const e of this.exits) {
      e.y = w.h(e.x, e.z);
      if (!e.hatch) {
        // lift cage: bars on three sides, open at the front
        const q = (lx: number, lz: number, hx: number, hz: number) => { const p = toWorld(e, lx, lz); w.addBox(p.x, p.z, hx, hz, e.rot, e.y - 1, e.y + 2.6, MOVE | SHOT, 'metall'); };
        q(-2.1, 0, 0.1, 2); q(2.1, 0, 0.1, 2); q(0, -2, 2.1, 0.1);
        q(3.2, 2.6, 0.3, 0.25);
      }
    }
    w.bakeNav();
    // drop loot that nobody can reach
    const inMain = w.mainArea();
    this.loot = this.loot.filter((l) => {
      if (inMain(l.x, l.z, 1.6)) return true;
      const c = lootCol.get(l);
      if (c) w.remove(c);
      return false;
    });
    // starting points along the map edge
    const spawns: { x: number; z: number }[] = [];
    for (let i = 0; i < 400 && spawns.length < 18; i++) {
      const a = this.rng.range(0, TAU), m = Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))), r = this.rng.range(76, 93) / m;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (!w.walkable(x, z, 3) || !inMain(x, z, 0.8) || spawns.some((s) => dist2(s.x, s.z, x, z) < 30)) continue;
      if (this.exits.some((e) => dist2(e.x, e.z, x, z) < 16)) continue;
      spawns.push({ x, z });
    }
    return { id, world: w, props: this.props, blds: this.blds, loot: this.loot, bushes: this.bushes, lamps: this.lamps, exits: this.exits, spawns, machines: this.machines, roads: this.roads, pois: this.pois, giant: this.giant, barrels: this.barrels };
  }
}

const HOME = ['bett', 'tisch', 'sofa', 'ofen', 'regal'];
const FULL: [number, number, number, number] = [-96, -96, 96, 96];

// ===== Map 1: The Pit (Restloch) =====================================================
function restloch(): GameMap {
  const pit = (x: number, z: number) => {
    const dx = (x - 14) / 1.12, dz = z - 18;
    return Math.hypot(dx, dz) + (fbm(x * 0.045 + 9, z * 0.045, 3) - 0.5) * 22;
  };
  const m = new MapB(7001, (x, z) => {
    const d = pit(x, z);
    return -5.5 * (1 - smooth(58, 62.5, d)) - 5.5 * (1 - smooth(31, 35, d)) + (fbm(x * 0.05, z * 0.05) - 0.5) * 2.2 * smooth(8, 40, d);
  });
  const r = m.rng;
  m.ramps.push({ x0: -62, z0: -2, x1: -36, z1: 6, w: 7 }, { x0: 22, z0: -58, x1: 20, z1: -32, w: 7 }, { x0: 88, z0: 40, x1: 66, z1: 30, w: 7 },
    { x0: -30, z0: 30, x1: -8, z1: 26, w: 6 }, { x0: 44, z0: -16, x1: 30, z1: 2, w: 6 }, { x0: 30, z0: 66, x1: 22, z1: 40, w: 6 }, { x0: -10, z0: 92, x1: -6, z1: 66, w: 7 });
  m.roads.push({ pts: [[-98, -40], [-62, -34], [-62, -2], [-36, 6], [-30, 30], [-8, 26], [10, 22]], w: 5, k: 'erde' },
    { pts: [[-62, -34], [-20, -66], [22, -58], [20, -32], [44, -16], [30, 2]], w: 5, k: 'erde' }, { pts: [[22, -58], [70, -62], [97, -56]], w: 5, k: 'erde' },
    { pts: [[88, 40], [66, 30], [50, 40]], w: 5, k: 'erde' }, { pts: [[-62, -34], [-66, -80], [-60, -98]], w: 5, k: 'asphalt' }, { pts: [[-96, -66], [-66, -68], [-34, -78]], w: 4, k: 'asphalt' },
    { pts: [[-98, 78], [-60, 84], [-10, 92], [40, 90], [98, 82]], w: 3.4, k: 'schiene' });
  m.w.water.push({ x: 16, z: 20, r: 14, y: -10.6 });
  m.pad(16, 20, 1, 1, 0, 0.1);

  // the excavator
  m.add('bagger', -30, -8, 1.25);
  m.poi('Bagger 293', -28, -6, 14, 3);
  m.lootAt('technik', -24.5, 0.5, 0.4, 3); m.lootAt('waffen', -34, -14, 1.2, 3); m.lootAt('technik', -37, -5, 1.25, 3); m.lootAt('kiste', -22, -14, 0.2, 2);
  // the village of Altenrode
  m.poi('Altenrode', -74, -76, 24, 2);
  m.building({ x: -78, z: -58, w: 11, d: 8, rot: 0.12, style: 'haus', tier: 1, loot: 3, furn: HOME });
  m.building({ x: -84, z: -76, w: 9, d: 8, rot: -0.1, style: 'haus', tier: 1, loot: 3, furn: ['bett', 'tisch', 'ofen'], floors: 2 });
  m.building({ x: -54, z: -80, w: 12, d: 8, rot: 1.45, style: 'haus', tier: 2, loot: 4, furn: HOME, floors: 2, name: 'Gasthof Zur Linde' });
  m.building({ x: -50, z: -58, w: 8, d: 7, rot: 0.6, style: 'haus', tier: 1, loot: 2, furn: ['sofa', 'regal'], ruin: 0.8 });
  m.building({ x: -78, z: -90, w: 18, d: 9, rot: 0.05, style: 'kirche', tier: 2, loot: 3, furn: ['kirchenbank', 'kirchenbank', 'kirchenbank', 'kirchenbank'], parts: 0, name: 'Kirche', types: ['schrank', 'kiste', 'koffer'] });
  m.scatter(9, [-94, -97, -66, -83], 0.7, (x, z) => m.add('grab', x, z, r.range(-0.2, 0.2)));
  m.building({ x: -40, z: -92, w: 7, d: 6, rot: 0.3, style: 'schuppen', tier: 1, loot: 2, furn: ['regal'] });
  m.car(-68, -62, 0.1); m.car(-63, -76, 3.0, 'transporter', 2, 1); m.car(-46, -70, 1.8);
  // coal bunker and loading in the south
  m.poi('Kohlebunker', -52, 72, 18, 3);
  m.building({ x: -52, z: 70, w: 22, d: 13, rot: 0.08, style: 'halle', tier: 3, loot: 5, furn: ['maschine', 'maschine', 'regal', 'regal'], doors: 3, floors: 2, types: ['technik', 'waffen', 'spind', 'kiste'], name: 'Kohlebunker' });
  m.add('silo', -32, 74, 0); m.add('silo', -76, 66, 0); m.add('schornstein', -72, 54, 0);
  m.add('band', -24, 48, 0.55, { a: 46, b: 6 });
  m.add('waggon', -40, 87.5, 1.52); m.add('waggon', -27, 89.5, 1.5); m.add('waggon', 60, 88, 1.66); m.add('laster', -20, 80, 2.2);
  // pithead buildings in the east
  m.poi('Tagesanlagen', 74, -16, 20, 2);
  m.building({ x: 80, z: -30, w: 16, d: 9, rot: 0.05, style: 'beton', tier: 2, loot: 5, furn: ['regal', 'tisch', 'tisch'], floors: 2, types: ['spind', 'spind', 'medi', 'kiste'], name: 'Kaue' });
  m.building({ x: 82, z: -4, w: 9, d: 7, rot: -0.2, style: 'beton', tier: 2, loot: 3, furn: ['tisch', 'regal'], types: ['technik', 'schrank', 'waffen'], name: 'Pförtner' });
  m.building({ x: 58, z: -34, w: 9, d: 13, rot: 0.1, style: 'halle', tier: 2, loot: 3, furn: ['maschine', 'regal'], name: 'Werkstatt' });
  m.add('tank', 90, -44, 0); m.add('tank', 84, -48, 0); m.add('laster', 68, -10, 0.4); m.car(70, -22, 1.4, 'transporter', 2, 1);
  // cooling tower in the northeast
  m.poi('Kühlturm', 66, -82, 17, 3);
  m.pad(66, -82, 16, 16, 0, 5);
  m.add('kuehlturm', 66, -82, 0.3);
  m.lootAt('waffen', 62, -84, 0.5, 3); m.lootAt('technik', 70, -78, 1.9, 3); m.lootAt('kiste', 68, -88, 2.4, 3); m.add('schutt', 64, -76, 0); m.add('rohre', 72, -86, 0.8);
  // floor of the pit
  m.poi('Grubensohle', 16, 20, 22, 2);
  m.building({ x: 32, z: 26, w: 7, d: 6, rot: 0.9, style: 'schuppen', tier: 2, loot: 3, furn: ['regal'], name: 'Pumpenhaus', types: ['technik', 'kiste', 'spind'] });
  m.add('laster', 2, 8, 2.4); m.lootAt('auto', 6, 5, 2.4, 2); m.lootAt('waffen', 12, 38, 0.3, 3); m.lootAt('koffer', 31, 12, 1.3, 2);
  // terrace
  m.poi('Camp am Hang', 62, 48, 9, 1);
  m.add('zelt', 60, 50, 0.6); m.add('zelt', 65, 47, 2.2); m.add('feuerstelle', 62.5, 51.5, 0); m.lamp(62.5, 51.5, 0.5, 0xff8a3a, true, 8); m.lootAt('koffer', 58, 47, 0.2, 1); m.lootAt('medi', 66, 51, 2.2, 2);
  m.add('band', 40, -30, -0.9, { a: 34, b: 6 }); m.add('mast', -88, -10, 0.2); m.add('mast', -86, 40, 0.1); m.add('mast', 92, 64, 0.4); m.add('mast', 40, -84, 0.3);
  m.lootAt('kiste', -14, 56, 0.8, 1); m.lootAt('kiste', 50, 14, 2, 1); m.lootAt('koffer', -88, 14, 1, 1); m.lootAt('kiste', 90, 90, 0.4, 1); m.lootAt('koffer', -4, -88, 0.4, 1); m.lootAt('kiste', 12, 80, 0.4, 1); m.lootAt('auto', -20, 74.8, 2.2, 2);
  m.car(-86, -44, 1.2); m.car(4, -66, 1.9); m.car(94, 20, 0.2);

  m.exit(-92, 60, 1.6, 'Schacht Anna'); m.exit(92, 6, -1.6, 'Schacht Ost'); m.exit(6, -82, 0.0, 'Wetterschacht'); m.exit(34, 78, 3.0, 'Schacht Süd');
  m.exit(-10, 40, 0, 'Notschacht Sohle', true); m.exit(-94, -86, 0, 'Notschacht Friedhof', true);
  for (const [x, z] of [[-70, -40], [90, -20], [-46, 58], [60, -56]] as const) { m.add('laterne', x, z); m.lamp(x, z, 5.6, 0xffc070, r.chance(0.5)); }

  m.machines.push({ type: 'steiger', x: 66, z: -82, r: 9, p: 0.75 }, { type: 'steiger', x: -30, z: 14, r: 14, p: 0.6 }, { type: 'brenner', x: -52, z: 54, r: 14, p: 0.9 }, { type: 'brenner', x: 74, z: -14, r: 12, p: 0.6 },
    { type: 'walze', x: 10, z: 34, r: 14, p: 1 }, { type: 'walze', x: 40, z: -52, r: 16, p: 0.7 }, { type: 'walze', x: -84, z: 20, r: 14, p: 0.6 }, { type: 'nieter', x: -26, z: -10, r: 16, p: 1 }, { type: 'nieter', x: 58, z: 44, r: 16, p: 0.8 }, { type: 'nieter', x: -66, z: -72, r: 16, p: 0.7 },
    { type: 'melder', x: 0, z: 0, r: 30, p: 1 }, { type: 'melder', x: -60, z: -50, r: 26, p: 1 }, { type: 'melder', x: 60, z: -20, r: 26, p: 1 }, { type: 'melder', x: 10, z: 74, r: 26, p: 0.8 },
    { type: 'posten', x: 71, z: -4, r: 0, p: 1 }, { type: 'posten', x: -38, z: 62, r: 0, p: 1 }, { type: 'posten', x: -14, z: -14, r: 0, p: 0.6 },
    { type: 'assel', x: -54, z: -80, r: 3, p: 0.7 }, { type: 'assel', x: -78, z: -90, r: 4, p: 0.8 }, { type: 'assel', x: 80, z: -30, r: 4, p: 0.8 }, { type: 'assel', x: 58, z: -34, r: 3, p: 0.7 }, { type: 'assel', x: 32, z: 26, r: 2, p: 0.6 });
  m.giant.push({ x: -80, z: 34 }, { x: -40, z: 42 }, { x: 20, z: 56 }, { x: 74, z: 62 }, { x: 78, z: 10 }, { x: 40, z: -46 }, { x: -10, z: -50 }, { x: -76, z: -30 });

  m.scatter(26, FULL, 2, (x, z) => m.add(r.pick(['fels', 'fels', 'schutt', 'brocken', 'schutthaufen']), x, z, r.range(0, 6)));
  m.scatter(16, FULL, 1.6, (x, z) => m.add(r.pick(['sperre', 'rohre', 'paletten', 'kisten', 'stamm']), x, z, r.range(0, 6)));
  m.scatter(60, FULL, 1.3, (x, z) => m.add(r.pick(['birke', 'birke', 'birke', 'totbaum', 'stumpf']), x, z, r.range(0, 6), { s: r.range(0.8, 1.25) }), (x, z) => fbm(x * 0.03 + 4, z * 0.03, 2) > 0.44);
  m.scatter(52, FULL, 2, (x, z) => m.bush(x, z, r.range(1.5, 2.3)), (x, z) => fbm(x * 0.03 + 4, z * 0.03, 2) > 0.4);
  m.scatter(8, [0, 4, 34, 38], 1.5, (x, z) => m.bush(x, z, 1.6, 'schilf'));
  m.scatter(9, FULL, 1, (x, z) => m.barrels.push({ x, z }));
  return m.finish('restloch');
}

// ===== Map 2: Ebb (Ebbe) =========================================================
function ebbe(): GameMap {
  const m = new MapB(7102, (x, z) => {
    const w = (fbm(x * 0.06, 3, 2) - 0.5) * 5;
    const basin = smooth(-7.5, -5.5, z) * (1 - smooth(60 + w, 64 + w, z));
    return -4.8 * basin + basin * (fbm(x * 0.07, z * 0.07) - 0.5) * 3 + (1 - basin) * (fbm(x * 0.04 + 7, z * 0.04) - 0.5) * 0.9;
  });
  const r = m.rng;
  m.ramps.push({ x0: -80, z0: -14, x1: -78, z1: 8, w: 7 }, { x0: -22, z0: -14, x1: -24, z1: 6, w: 6 }, { x0: 30, z0: -14, x1: 32, z1: 6, w: 6 }, { x0: 84, z0: -14, x1: 82, z1: 8, w: 7 },
    { x0: -70, z0: 78, x1: -66, z1: 54, w: 8 }, { x0: -8, z0: 78, x1: -6, z1: 54, w: 7 }, { x0: 60, z0: 78, x1: 58, z1: 54, w: 8 });
  m.roads.push({ pts: [[-98, -20], [98, -20]], w: 8, k: 'platten' }, { pts: [[-60, -20], [-60, -98]], w: 7, k: 'asphalt' }, { pts: [[30, -20], [34, -98]], w: 7, k: 'asphalt' }, { pts: [[-60, -66], [32, -66], [98, -62]], w: 6, k: 'asphalt' },
    { pts: [[-98, -11], [98, -11]], w: 3, k: 'schiene' }, { pts: [[-98, 82], [-8, 84], [98, 80]], w: 5, k: 'erde' });
  m.w.water.push({ x: 44, z: 30, r: 13, y: -5.1 }, { x: -52, z: 40, r: 11, y: -5.1 }, { x: -2, z: 14, r: 7, y: -5.0 });

  m.pad(4, 33, 9, 32, 1.18, 6);
  m.add('frachter', 4, 33, 1.18);
  m.poi('MS Dorothea', 4, 33, 24, 3);
  const ship = { x: 4, z: 33, rot: 1.18 };
  const inShip = (t: LootType, lx: number, lz: number, tier: number) => { const p = toWorld(ship, lx, lz); m.lootAt(t, p.x, p.z, 1.18 + r.range(-0.3, 0.3), tier); };
  inShip('waffen', 0, -29, 3); inShip('technik', -4.5, -13, 3); inShip('kiste', 3, 4, 3); inShip('waffen', 4.5, 15, 3); inShip('koffer', -3, 20, 2); inShip('kiste', 0, 30, 3);
  for (const [a, b] of [[-3, -2], [2, -18], [-2, 26]] as const) { const p = toWorld(ship, a, b); m.add('kisten', p.x, p.z, r.range(0, 3)); }
  for (let i = -30; i <= 34; i += 5) { const p = toWorld(ship, 0, i); m.reserve(p.x, p.z, 8.5); }

  for (const x of [-58, 2, 60]) m.add('portalkran', x, -11, 0);
  m.poi('Kaikante', 2, -14, 12, 2);
  // container yard with alleys
  m.poi('Containerfeld', -14, -43, 26, 2);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
    const x = -48 + i * 9.6 + (j % 2) * 1.6, z = -33 - j * 10.5;
    if (r.chance(0.12)) continue;
    const n = r.int(1, 2);
    for (let k = 0; k < n; k++) {
      const cx = x + k * 2.6;
      if (k === 0 && r.chance(0.28)) { const rot = r.chance(0.5) ? 0 : Math.PI; m.add('offencontainer', cx, z, rot); m.lootAt(r.pick(['kiste', 'waffen', 'technik']), cx, z - Math.cos(rot) * 2.3, rot, 2); }
      else m.add('container', cx, z, r.range(-0.03, 0.03) + (r.chance(0.08) ? 0.4 : 0), { a: r.weighted([[0, 3], [1, 4], [2, 2]] as const), b: r.int(0, 5) });
    }
  }
  // warehouses
  m.poi('Zollhalle', 68, -44, 18, 3);
  m.building({ x: 68, z: -42, w: 26, d: 15, rot: 0, style: 'halle', tier: 3, loot: 6, furn: ['regal', 'regal', 'regal', 'maschine'], doors: 4, parts: 2, types: ['kiste', 'waffen', 'technik', 'spind'], name: 'Zollhalle' });
  m.building({ x: -82, z: -42, w: 13, d: 24, rot: 0, style: 'halle', tier: 2, loot: 5, furn: ['regal', 'regal', 'maschine'], doors: 3, name: 'Kühlhaus', types: ['kiste', 'schrank', 'medi', 'technik'] });
  m.poi('Kühlhaus', -82, -42, 14, 2);
  m.building({ x: -32, z: -84, w: 18, d: 9, rot: 0, style: 'beton', floors: 3, tier: 2, loot: 5, furn: ['tisch', 'tisch', 'regal', 'sofa'], doors: 3, name: 'Hafenamt', types: ['schrank', 'spind', 'koffer', 'medi'] });
  m.poi('Hafenamt', -32, -84, 12, 2);
  m.building({ x: 6, z: -86, w: 9, d: 7, rot: 0.1, style: 'kiosk', tier: 1, loot: 2, furn: ['regal'], name: 'Imbiss Kombüse', types: ['koffer', 'kiste'] });
  m.building({ x: 62, z: -82, w: 14, d: 9, rot: 0.05, style: 'haus', floors: 2, tier: 2, loot: 4, furn: HOME, name: 'Seemannsheim' });
  m.add('silo', 90, -78, 0); m.add('silo', 90, -88, 0); m.add('tank', 48, -90, 0); m.add('tank', -86, -76, 0); m.add('tank', -78, -82, 0);
  // south bank
  m.poi('Leuchtfeuer', 86, 88, 12, 2);
  m.add('leuchtturm', 88, 90, 0); m.lamp(88, 90, 26, 0xffe6b0, false, 20);
  m.building({ x: 74, z: 90, w: 8, d: 7, rot: 0.2, style: 'haus', tier: 2, loot: 3, furn: ['bett', 'tisch', 'ofen'], name: 'Wärterhaus' });
  m.poi('Fischerhütten', -44, 88, 18, 1);
  for (const [x, z, a] of [[-58, 90, 0.1], [-46, 92, -0.15], [-32, 90, 0.2], [20, 92, 0]] as const) m.building({ x, z, w: 7, d: 6, rot: a, style: 'schuppen', tier: 1, loot: 2, furn: ['regal'], doors: 2 });
  m.scatter(9, [-94, 4, 94, 54], 3.4, (x, z) => { m.add('boot', x, z, r.range(0, 6), { b: r.int(0, 3), s: r.range(0.9, 1.35) }); if (r.chance(0.6)) { const a = r.range(0, 6); m.lootAt(r.pick(['kiste', 'koffer']), x + Math.sin(a) * 3.4, z + Math.cos(a) * 3.4, a, 1); } });
  m.scatter(8, [-94, 4, 94, 54], 1.4, (x, z) => m.add(r.pick(['boje', 'anker']), x, z, r.range(0, 6)));
  m.car(-66, -30, 0.05, 'laster', 2, 1); m.car(38, -34, 0.1); m.car(40, -52, 0.05, 'transporter', 2, 1); m.car(-54, -74, 1.5); m.car(14, -62, 1.7); m.car(80, -66, 1.5); m.car(0, 88, 1.4);
  m.add('waggon', -30, -11, 1.57); m.add('waggon', 24, -11, 1.57); m.add('zelt', 52, 60, 0.5); m.add('feuerstelle', 55, 62, 0); m.lamp(55, 62, 0.5, 0xff8a3a, true, 8);
  m.lootAt('kiste', 90, 40, 1, 2); m.lootAt('koffer', -90, 30, 2, 1); m.lootAt('kiste', 58, 60, 2, 1); m.lootAt('medi', -10, -12, 0, 1); m.lootAt('kiste', 44, -14, 0, 1);

  m.exit(-90, 66, 1.57, 'Schleuse West'); m.exit(92, -28, -1.57, 'Lotsenschacht'); m.exit(-92, -92, 0.8, 'Pumpwerk'); m.exit(30, 90, 3.14, 'Schacht Südufer');
  m.exit(70, 22, 0, 'Notschacht Priel', true); m.exit(-4, -54, 0, 'Notschacht Feld', true);
  for (const x of [-84, -36, 14, 74]) { m.add('laterne', x, -25); m.lamp(x, -25, 5.6, 0xbfe0d8, r.chance(0.6)); }

  m.machines.push({ type: 'steiger', x: 66, z: -24, r: 14, p: 0.7 }, { type: 'steiger', x: -40, z: 24, r: 16, p: 0.75 }, { type: 'brenner', x: 4, z: 33, r: 10, p: 0.8 }, { type: 'brenner', x: -78, z: -22, r: 12, p: 0.6 },
    { type: 'walze', x: 64, z: 34, r: 18, p: 1 }, { type: 'walze', x: -12, z: -20, r: 18, p: 0.9 }, { type: 'walze', x: -74, z: 36, r: 14, p: 0.6 }, { type: 'nieter', x: 0, z: -40, r: 18, p: 1 }, { type: 'nieter', x: 62, z: -60, r: 16, p: 0.8 }, { type: 'nieter', x: 30, z: 50, r: 18, p: 0.8 },
    { type: 'melder', x: -40, z: -30, r: 28, p: 1 }, { type: 'melder', x: 30, z: 10, r: 30, p: 1 }, { type: 'melder', x: -30, z: 60, r: 28, p: 1 }, { type: 'melder', x: 76, z: 70, r: 22, p: 0.7 },
    { type: 'posten', x: 50, z: -30, r: 0, p: 1 }, { type: 'posten', x: -40, z: -72, r: 0, p: 0.8 }, { type: 'posten', x: 18, z: 58, r: 0, p: 0.7 },
    { type: 'assel', x: 68, z: -42, r: 6, p: 0.9 }, { type: 'assel', x: -82, z: -42, r: 5, p: 0.9 }, { type: 'assel', x: -4, z: 30, r: 5, p: 0.9 }, { type: 'assel', x: -32, z: -84, r: 4, p: 0.7 });
  m.giant.push({ x: -80, z: 24 }, { x: -44, z: 54 }, { x: 36, z: 50 }, { x: 84, z: 30 }, { x: 60, z: 6 }, { x: 14, z: -24 }, { x: -50, z: -24 });

  const dry = (x: number, z: number) => m.w.water.every((q) => Math.hypot(x - q.x, z - q.z) > q.r * 0.8);
  m.scatter(20, FULL, 1.5, (x, z) => m.add(r.pick(['sperre', 'paletten', 'kisten', 'rohre', 'sandsack']), x, z, r.range(0, 6)), (_x, z) => z < -8 || z > 66);
  m.scatter(20, [-96, 0, 96, 58], 1.8, (x, z) => m.add(r.pick(['fels', 'brocken', 'schutt', 'stamm']), x, z, r.range(0, 6)), dry);
  m.scatter(26, [-96, 0, 96, 58], 1.7, (x, z) => m.bush(x, z, r.range(1.5, 2.2), 'schilf'));
  m.scatter(26, FULL, 2, (x, z) => m.bush(x, z, r.range(1.5, 2.2)), (_x, z) => z < -26 || z > 68);
  m.scatter(14, [-96, 68, 96, 96], 1.4, (x, z) => m.add(r.pick(['totbaum', 'baum']), x, z, r.range(0, 6)));
  m.scatter(10, FULL, 1, (x, z) => m.barrels.push({ x, z }), (_x, z) => z < 0);
  return m.finish('ebbe');
}

// ===== Map 3: Estate 14 (Siedlung) ================================================
function siedlung(): GameMap {
  const m = new MapB(7203, (x, z) => 7 * smooth(26, 8, Math.hypot(x - 8, (z + 74) * 0.9)) * 0.9 + (fbm(x * 0.035 + 2, z * 0.035) - 0.5) * 2.4 - 3.2 * smooth(12, 5, Math.abs(z - 62 - Math.sin(x * 0.05) * 7)));
  const r = m.rng;
  m.ramps.push({ x0: 8, z0: -48, x1: 8, z1: -64, w: 6 }, { x0: -44, z0: 74, x1: -44, z1: 46, w: 7 }, { x0: 42, z0: 80, x1: 42, z1: 50, w: 7 });
  m.roads.push({ pts: [[-98, -8], [98, -8]], w: 9, k: 'asphalt' }, { pts: [[-44, -98], [-44, 98]], w: 8, k: 'asphalt' }, { pts: [[42, -98], [42, 98]], w: 8, k: 'asphalt' }, { pts: [[-44, 34], [42, 34]], w: 6, k: 'asphalt' }, { pts: [[8, -8], [8, -64]], w: 5, k: 'platten' }, { pts: [[-98, -14.5], [98, -14.5]], w: 2.6, k: 'schiene' });
  m.w.water.push({ x: -12, z: 57, r: 12, y: -3.4 }, { x: 74, z: 58, r: 13, y: -3.4 }, { x: -78, z: 66, r: 12, y: -3.4 });

  m.pad(8, -76, 9, 9, 0, 6);
  m.add('schuessel', 8, -78, 0.35);
  m.poi('Lauschposten', 8, -76, 15, 3);
  m.building({ x: -10, z: -70, w: 9, d: 7, rot: 0.4, style: 'beton', tier: 3, loot: 4, furn: ['tisch', 'regal'], types: ['technik', 'waffen', 'spind'], name: 'Technikraum' });
  m.building({ x: 27, z: -76, w: 8, d: 7, rot: -0.3, style: 'beton', tier: 3, loot: 3, furn: ['bett', 'spielplatz'].slice(0, 1), types: ['technik', 'waffen'], name: 'Wachstube' });
  // tower blocks
  m.poi('Block C', -20, 14, 16, 2); m.poi('Block A', -72, -42, 16, 2); m.poi('Block F', 70, 18, 16, 2);
  const block = (x: number, z: number, w: number, d: number, f: number, name: string, ruin = 0.35) =>
    m.building({ x, z, w, d, style: 'platte', floors: f, tier: 2, loot: 6, furn: ['bett', 'sofa', 'tisch', 'ofen', 'regal', 'bett'], doors: 4, parts: 3, ruin, name });
  block(-20, 14, 32, 11, 6, 'Block C'); block(-72, -42, 11, 32, 7, 'Block A'); block(70, 18, 34, 11, 5, 'Block F', 0.6); block(-74, 24, 30, 11, 6, 'Block B', 0.5); block(68, -40, 11, 28, 6, 'Block E');
  m.building({ x: -10, z: -34, w: 22, d: 12, style: 'beton', floors: 2, tier: 2, loot: 6, furn: ['tisch', 'tisch', 'tisch', 'regal', 'regal'], doors: 4, parts: 2, name: 'Schule 14', types: ['schrank', 'spind', 'koffer', 'medi'] });
  m.poi('Schule 14', -10, -34, 13, 2);
  m.building({ x: 24, z: 14, w: 18, d: 12, style: 'halle', tier: 2, loot: 5, furn: ['regal', 'regal', 'regal', 'regal'], doors: 3, parts: 1, name: 'Kaufhalle', types: ['kiste', 'koffer', 'schrank', 'medi'] });
  m.poi('Kaufhalle', 24, 14, 11, 2);
  m.building({ x: 27, z: -28, w: 7, d: 5.6, rot: 0, style: 'kiosk', tier: 1, loot: 2, furn: ['regal'], doors: 2, name: 'Trinkhalle', types: ['koffer', 'kiste'] });
  m.building({ x: -72, z: 84, w: 12, d: 9, rot: 0.1, style: 'beton', tier: 3, loot: 4, furn: ['bett', 'bett', 'regal'], doors: 2, name: 'Poliklinik', types: ['medi', 'medi', 'schrank', 'spind'] });
  m.poi('Poliklinik', -72, 84, 10, 3);
  // substation
  m.poi('Umspannwerk', 74, 82, 14, 3);
  for (const [x, z] of [[68, 78], [74, 78], [80, 78], [68, 88], [80, 88]] as const) m.add('trafo', x, z, 0);
  m.lootAt('technik', 74, 84, 0, 3); m.lootAt('technik', 74.5, 89, 1.5, 3); m.lootAt('waffen', 86, 84, 1.5, 3); m.lamp(74, 81, 4, 0x8fd0ff, true, 10);
  for (let i = 0; i < 6; i++) { m.add('zaun', 60, 74 + i * 3.1, Math.PI / 2); if (i !== 3) m.add('zaun', 63 + i * 3.1, 71.5, 0); }
  m.add('mast', 90, 62, 0.2); m.add('mast', 54, -90, 0.2); m.add('mast', -92, -88, 0.1);
  // the fallen giant
  m.add('wrackriese', 14, 48, 0.5); m.poi('Der Gefallene', 14, 48, 12, 3);
  m.lootAt('technik', 8, 43, 0.5, 3); m.lootAt('wrack', 20, 44, 0, 3); m.lootAt('wrack', 8, 55, 0, 3);
  // streets
  m.add('tram', -16, -14.5, Math.PI / 2); m.add('bus', 50, -8.6, 1.45); m.add('spielplatz', -14, 27, 0.2); m.add('bank', -19, 27, 0); m.add('haltestelle', -30, -18.4, 0); m.add('haltestelle', 58, -18.4, 0);
  m.lootAt('koffer', -16, -17.6, 1.4, 1); m.lootAt('koffer', 50, -5.8, 1.4, 1); m.lootAt('kiste', -90, 0, 0.4, 1); m.lootAt('kiste', 92, -26, 0.4, 1); m.lootAt('kiste', 22, 90, 1, 1); m.lootAt('koffer', -24, 76, 1, 1); m.lootAt('kiste', -88, -74, 1, 1); m.lootAt('medi', 0, 26, 0, 1);
  const cars: [number, number, number][] = [[-47, -30, 0.05], [-41, 4, 3.1], [-47, 20, 0.1], [39, -50, 0], [45, 8, 3.2], [39, 28, 0.1], [-70, -5.5, 1.6], [24, -10.8, 1.5], [82, -5.5, 1.65], [-24, 36, 1.5], [-47, 82, 0], [45, 66, 3.1], [-10, 31.8, 1.6]];
  for (const [x, z, a] of cars) m.car(x, z, a, r.chance(0.2) ? 'transporter' : 'auto', 1, 0.55);
  for (const [x, z] of [[-39, -20], [-49, 8], [37, -20], [47, 24], [-49, 52], [37, 44], [-6, -3], [82, -13], [-86, -3], [-39, -60], [47, -66]] as const) { m.add('laterne', x, z); if (r.chance(0.7)) m.lamp(x, z, 5.6, r.chance(0.6) ? 0xffb765 : 0xcfe2ff, r.chance(0.45), 12); }

  m.exit(-92, 44, 1.57, 'Haltestelle West'); m.exit(92, -60, -1.57, 'Schacht Nordost'); m.exit(-66, -90, 0.2, 'Bunker A'); m.exit(24, 72, 3.14, 'Klärwerk');
  m.exit(8, -58, 0, 'Notschacht Hügel', true); m.exit(92, 42, 0, 'Notschacht Garagen', true);

  m.machines.push({ type: 'steiger', x: 42, z: 44, r: 16, p: 0.8 }, { type: 'steiger', x: -44, z: -30, r: 18, p: 0.7 }, { type: 'brenner', x: 74, z: 70, r: 10, p: 0.8 }, { type: 'brenner', x: 20, z: -2, r: 16, p: 0.7 },
    { type: 'walze', x: -60, z: -8, r: 20, p: 1 }, { type: 'walze', x: 60, z: -8, r: 20, p: 0.9 }, { type: 'nieter', x: 8, z: -72, r: 16, p: 1 }, { type: 'nieter', x: -44, z: 40, r: 18, p: 0.9 }, { type: 'nieter', x: 60, z: 46, r: 16, p: 0.7 },
    { type: 'melder', x: 0, z: 0, r: 26, p: 1 }, { type: 'melder', x: -60, z: -40, r: 26, p: 1 }, { type: 'melder', x: 60, z: 0, r: 28, p: 1 }, { type: 'melder', x: 0, z: 60, r: 28, p: 1 },
    { type: 'posten', x: -4, z: -62, r: 0, p: 1 }, { type: 'posten', x: 64, z: 70, r: 0, p: 1 }, { type: 'posten', x: 8, z: 4, r: 0, p: 0.7 },
    { type: 'assel', x: -20, z: 14, r: 8, p: 1 }, { type: 'assel', x: -72, z: -42, r: 8, p: 0.9 }, { type: 'assel', x: 70, z: 18, r: 8, p: 0.9 }, { type: 'assel', x: -10, z: -34, r: 6, p: 0.9 }, { type: 'assel', x: -74, z: 24, r: 7, p: 0.8 }, { type: 'assel', x: 24, z: 14, r: 4, p: 0.7 });
  m.giant.push({ x: -44, z: 76 }, { x: -44, z: 38 }, { x: -44, z: -8 }, { x: 42, z: -8 }, { x: 42, z: 34 }, { x: 42, z: 80 }, { x: 86, z: -8 }, { x: -86, z: -8 });

  m.scatter(26, FULL, 1.6, (x, z) => m.add(r.pick(['sperre', 'schutt', 'brocken', 'schutthaufen', 'mauer', 'kisten', 'sandsack']), x, z, r.pick([0, Math.PI / 2, r.range(0, 6)])));
  m.scatter(10, FULL, 1.4, (x, z) => m.add('sperre', x, z, r.range(0, 6)), (x, z) => !m.free(x, z, 0.1), true);
  m.scatter(44, FULL, 1.3, (x, z) => m.add(r.pick(['baum', 'birke', 'totbaum', 'totbaum']), x, z, r.range(0, 6), { s: r.range(0.8, 1.2) }));
  m.scatter(54, FULL, 1.9, (x, z) => m.bush(x, z, r.range(1.4, 2.1)));
  m.scatter(10, [-96, 50, 96, 74], 1.4, (x, z) => m.bush(x, z, 1.6, 'schilf'));
  m.scatter(9, FULL, 1, (x, z) => m.barrels.push({ x, z }));
  return m.finish('siedlung');
}

const cache = new Map<MapId, GameMap>();
/** Builds a map. Every raid gets a fresh copy, because raids change doors, bushes and barrels. */
export function buildMap(id: MapId): GameMap {
  cache.clear();
  return id === 'restloch' ? restloch() : id === 'ebbe' ? ebbe() : siedlung();
}
