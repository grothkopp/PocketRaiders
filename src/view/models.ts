import * as THREE from 'three';
import { TAU, Rng } from '../core/math';
import type { MType } from '../data/machines';
import { CLOTH, GLOW, Geo, METAL, PANE, SHEET, WOOD, shade, type Col } from './geo';
import { entMat, type EntMat } from './mat';

const M = { m: METAL }, W = { m: WOOD }, C = { m: CLOTH };
const DARK: Col = 0x1b1d1e, STEEL: Col = 0x5c6262, GUN: Col = 0x2b2e30, WOODC: Col = 0x6a4a2e;

export class Rig {
  geo: Geo; bones: THREE.Bone[] = []; idx: Record<string, number> = {}; abs: [number, number, number][] = [];
  mesh!: THREE.SkinnedMesh; em!: EntMat;
  constructor(seed = 1) { this.geo = new Geo(new Rng(seed)); }
  /** Starts a new bone; geometry that follows is relative to its pivot. */
  bone(name: string, parent: string | null, x: number, y: number, z: number) {
    const b = new THREE.Bone(); b.name = name;
    const p = parent === null ? -1 : this.idx[parent];
    const o = p < 0 ? [0, 0, 0] : this.abs[p];
    b.position.set(x, y, z);
    if (p >= 0) this.bones[p].add(b);
    this.idx[name] = this.bones.length; this.bones.push(b); this.abs.push([o[0] + x, o[1] + y, o[2] + z]);
    this.geo.bone = this.idx[name];
    this.geo.mat.makeTranslation(o[0] + x, o[1] + y, o[2] + z);
    return this;
  }
  b(name: string) { return this.bones[this.idx[name]]; }
  done(shared?: THREE.BufferGeometry) {
    this.em = entMat();
    this.mesh = new THREE.SkinnedMesh(shared ?? this.geo.build(true), this.em.mat);
    const root = new THREE.Group();
    for (const b of this.bones) if (!b.parent) root.add(b);
    this.mesh.add(root); this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    return this;
  }
  dispose() { this.mesh.geometry.dispose(); this.em.mat.dispose(); this.mesh.skeleton.dispose(); }
}

// ---- Weapons: grip at the origin, barrel along +z ---------------------------
export function buildWeapon(g: Geo, id: string, mods: string[] = []) {
  const tube = (x: number, y: number, z: number, r: number, L: number, c: Col = GUN, r1 = r) => { g.push(x, y, z, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, r, r1, L, 7, c, M); g.pop(); };
  let mz = 0.5, my = 0.06, sy = 0.12;
  switch (id) {
    case 'spatz': g.box(0, 0.05, 0.08, 0.045, 0.07, 0.24, GUN, M); g.box(0, -0.05, -0.01, 0.045, 0.14, 0.07, WOODC, { ...W, rx: 0.2 }); tube(0, 0.055, 0.2, 0.015, 0.05); mz = 0.25; sy = 0.1; break;
    case 'ratsche': g.box(0, 0.05, 0.1, 0.06, 0.09, 0.36, GUN, M); tube(0, 0.06, 0.28, 0.026, 0.16, STEEL); g.box(0, -0.12, 0.12, 0.035, 0.26, 0.06, GUN, { ...M, rx: -0.12 }); g.box(0, -0.05, -0.02, 0.045, 0.14, 0.06, WOODC, W); g.bar([0, 0.06, -0.08], [0, 0.0, -0.32], 0.025, STEEL, M); g.box(0, -0.02, -0.33, 0.03, 0.14, 0.03, STEEL, M); g.cyl(0.045, 0.05, 0.05, 0.05, 0.05, 0.015, 9, 0x8a6a26, { ...M, rz: Math.PI / 2 }); mz = 0.44; break;
    case 'besen': tube(-0.022, 0.06, 0.05, 0.024, 0.62, STEEL); tube(0.022, 0.06, 0.05, 0.024, 0.62, STEEL); g.box(0, 0.045, 0, 0.075, 0.08, 0.2, GUN, M); g.box(0, 0.015, 0.3, 0.075, 0.05, 0.24, WOODC, W); g.box(0, -0.03, -0.2, 0.05, 0.1, 0.32, WOODC, { ...W, rx: 0.22 }); mz = 0.68; break;
    case 'kardan': g.box(0, 0.05, 0.05, 0.065, 0.1, 0.42, GUN, M); g.box(0, 0.05, 0.36, 0.06, 0.07, 0.24, WOODC, W); tube(0, 0.065, 0.46, 0.018, 0.28, STEEL); tube(0, 0.105, 0.24, 0.014, 0.24, STEEL); g.box(0, -0.1, 0.12, 0.04, 0.2, 0.09, 0x4a3a28, { ...M, rx: -0.25 }); g.box(0, -0.06, -0.06, 0.045, 0.13, 0.06, WOODC, W); g.box(0, 0.02, -0.3, 0.05, 0.12, 0.3, WOODC, W); mz = 0.74; break;
    case 'nagler': g.box(0, 0.03, 0.1, 0.07, 0.08, 0.6, WOODC, W); g.bar([-0.3, 0.08, 0.3], [0, 0.07, 0.42], 0.03, STEEL, M); g.bar([0.3, 0.08, 0.3], [0, 0.07, 0.42], 0.03, STEEL, M); g.bar([-0.3, 0.08, 0.3], [0, 0.08, 0.02], 0.008, 0xb8b2a0, C); g.bar([0.3, 0.08, 0.3], [0, 0.08, 0.02], 0.008, 0xb8b2a0, C); tube(0, 0.09, 0.02, 0.01, 0.46, 0xa09a88); g.box(0, -0.06, -0.05, 0.045, 0.13, 0.06, WOODC, W); g.box(0, -0.01, -0.3, 0.05, 0.12, 0.26, WOODC, W); g.cyl(0.06, 0.02, -0.02, 0.05, 0.05, 0.02, 8, STEEL, { ...M, rz: Math.PI / 2 }); mz = 0.5; my = 0.09; break;
    case 'langholz': g.box(0, 0.02, 0.05, 0.055, 0.08, 0.86, WOODC, W); tube(0, 0.075, 0.05, 0.02, 0.98, GUN, 0.016); g.box(0, 0.07, 0.02, 0.06, 0.06, 0.2, GUN, M); g.bar([0.03, 0.07, 0], [0.1, 0.04, -0.02], 0.015, STEEL, M); g.box(0, -0.03, -0.36, 0.05, 0.14, 0.26, WOODC, { ...W, rx: 0.15 }); mz = 1.03; my = 0.075; break;
    case 'umspanner': g.box(0, 0.04, 0.02, 0.1, 0.12, 0.36, 0x4c5b5f, M); for (let i = 0; i < 4; i++) g.cyl(0, 0.05, 0.2 + i * 0.075, 0.07 - i * 0.008, 0.07 - i * 0.008, 0.04, 9, 0x7a4a36, { ...M, rx: Math.PI / 2 }); g.ball(0, 0.05, 0.53, 0.04, 0.04, 0.04, 0x8fe8ff, { m: GLOW, k: 1.6, seg: 6 }); g.box(0, 0.14, -0.02, 0.05, 0.06, 0.1, 0x8fe8ff, { m: GLOW, k: 1.1 }); g.box(0, -0.08, -0.04, 0.05, 0.15, 0.07, WOODC, W); g.box(0, 0.02, -0.26, 0.07, 0.11, 0.22, GUN, M); g.bar([0.05, 0, 0.1], [0.05, 0.06, 0.42], 0.018, 0x9a5a2c, M); mz = 0.55; break;
    case 'hammer': g.box(0, 0.05, 0.02, 0.1, 0.13, 0.46, GUN, M); tube(0, 0.07, 0.24, 0.055, 0.46, 0x4d5a3e); tube(0, 0.07, 0.7, 0.02, 0.14, STEEL); g.box(-0.1, -0.02, 0.08, 0.14, 0.15, 0.2, 0x4d5a3e, M); g.box(0, -0.08, -0.12, 0.05, 0.14, 0.07, WOODC, W); g.box(0, 0.03, -0.34, 0.06, 0.13, 0.26, GUN, M); g.bar([-0.03, 0.02, 0.6], [-0.1, -0.16, 0.7], 0.018, STEEL, M); g.bar([0.03, 0.02, 0.6], [0.1, -0.16, 0.7], 0.018, STEEL, M); mz = 0.84; my = 0.07; break;
  }
  if (mods.includes('daempfer')) tube(0, my, mz, 0.034, 0.2, DARK);
  if (mods.includes('visier')) { tube(0, sy + 0.05, -0.02, 0.028, 0.2, DARK); g.box(0, sy + 0.05, 0.185, 0.03, 0.03, 0.01, 0x5a7a88, M); g.box(0, sy + 0.01, 0.08, 0.02, 0.05, 0.05, DARK, M); }
  if (mods.includes('griff')) g.box(0, -0.06, mz * 0.6, 0.035, 0.13, 0.04, DARK, { ...M, rx: 0.15 });
  if (mods.includes('trommel')) g.cyl(0, -0.2, 0.13, 0.075, 0.075, 0.06, 10, DARK, { ...M, rz: Math.PI / 2 });
  return mz;
}

// ---- Raiders ----------------------------------------------------------------
interface Outfit { coat: Col; pants: Col; pack: Col; skin: Col; hat: 0 | 1 | 2 | 3; scarf: Col }
const OUTFITS: Outfit[] = [
  { coat: 0x5a5440, pants: 0x35332e, pack: 0x5d4a30, skin: 0xa67c5c, hat: 0, scarf: 0x6e2f22 }, { coat: 0x3f4d4f, pants: 0x3a3428, pack: 0x4b4a3a, skin: 0x7a5238, hat: 1, scarf: 0x8a7a3c },
  { coat: 0x6a4a36, pants: 0x2f3335, pack: 0x3d4436, skin: 0xb98d6d, hat: 2, scarf: 0x3f4a50 }, { coat: 0x4a4f38, pants: 0x40382c, pack: 0x54402c, skin: 0x5a3b28, hat: 3, scarf: 0x7a6a50 },
  { coat: 0x54484e, pants: 0x2e2e2c, pack: 0x5b5138, skin: 0xb08360, hat: 0, scarf: 0x3d5a55 }, { coat: 0x706850, pants: 0x3b3a34, pack: 0x39403c, skin: 0x8a6044, hat: 1, scarf: 0x57283a },
  { coat: 0x33393a, pants: 0x4a4232, pack: 0x6a5436, skin: 0xa67c5c, hat: 2, scarf: 0x84502c }, { coat: 0x5c3c30, pants: 0x34383a, pack: 0x44402f, skin: 0x6a462f, hat: 3, scarf: 0x5e6440 },
];
/** The player: miner's helmet, red-lead scarf, and a canary cage on the pack. */
const PLAYER: Outfit = { coat: 0x4b4a3e, pants: 0x2e2d2a, pack: 0x5a4a32, skin: 0xa67c5c, hat: 3, scarf: 0xb0432a };

export function raiderRig(player: boolean, outfit: number, pack: number, shield: number): Rig {
  const o = player ? PLAYER : OUTFITS[outfit % OUTFITS.length], R = new Rig(outfit + 3), g = R.geo;
  const belt: Col = 0x3a2a1c, patch = shade(o.scarf, 0.8);
  R.bone('hips', null, 0, 0.92, 0); g.cyl(0, -0.1, 0, 0.165, 0.18, 0.2, 10, o.pants, { ...C, oval: 0.72 }); g.cyl(0, 0.05, 0, 0.192, 0.192, 0.07, 10, belt, { ...C, oval: 0.72 }); g.box(0, 0.085, 0.145, 0.07, 0.055, 0.02, 0x9a8648, M);
  for (const [x, z, h] of [[0.17, 0.07, 0.13], [-0.18, 0.05, 0.15], [-0.12, 0.13, 0.1], [0.19, -0.05, 0.11]] as const) { g.box(x, 0.01, z, 0.085, h, 0.085, o.pack, { ...C, taper: 0.92, ry: x * 2 }); g.box(x, 0.01 + h / 2, z, 0.095, 0.03, 0.095, shade(o.pack, 0.75), { ...C, ry: x * 2 }); }
  // coat tails
  for (const s of [-1, 1]) g.box(s * 0.09, -0.12, -0.115, 0.17, 0.3, 0.035, shade(o.coat, 0.85), { ...C, taper: 0.88, rx: 0.12, rz: s * 0.06 });
  g.cyl(0, -0.08, 0, 0.225, 0.19, 0.16, 10, shade(o.coat, 0.9), { ...C, oval: 0.76, open: true, a0: 0.6, a1: TAU - 0.6 });
  R.bone('chest', 'hips', 0, 0.14, 0); g.cyl(0, -0.03, 0, 0.18, 0.215, 0.38, 12, o.coat, { ...C, oval: 0.68 }); g.cyl(0, 0.35, 0, 0.215, 0.1, 0.11, 12, o.coat, { ...C, oval: 0.68 });
  g.box(0.02, 0.18, 0.14, 0.03, 0.36, 0.02, shade(o.coat, 0.6), C); for (const s of [-1, 1]) { g.box(s * 0.1, 0.1, 0.135, 0.09, 0.1, 0.025, shade(o.coat, 0.78), C); g.box(s * 0.1, 0.155, 0.142, 0.1, 0.03, 0.025, shade(o.coat, 0.65), C); }
  g.box(0.1, 0.27, 0.142, 0.08, 0.07, 0.015, patch, { ...C, rz: 0.15 }); g.bar([-0.17, 0.43, 0.1], [0.13, 0.02, 0.15], 0.045, belt, C, 0.02); g.bar([-0.17, 0.43, -0.1], [0.13, 0.02, -0.14], 0.045, belt, C, 0.02);
  if (shield) { g.box(0, 0.24, 0.165, 0.27, 0.27, 0.05, shield > 1 ? 0x4b565a : 0x5c6156, { ...M, taper: 0.85 }); g.box(0, 0.26, 0.195, 0.06, 0.06, 0.02, 0x6fd6e6, { m: GLOW, k: 0 }); for (const x of [-0.1, 0.1]) for (const y of [0.15, 0.33]) g.box(x, y, 0.193, 0.02, 0.02, 0.015, STEEL, M); if (shield > 1) for (const s of [-1, 1]) { g.box(s * 0.27, 0.43, 0, 0.17, 0.07, 0.22, 0x4b565a, { ...M, rz: -s * 0.35 }); g.box(s * 0.31, 0.36, 0, 0.12, 0.05, 0.19, 0x3d474a, { ...M, rz: -s * 0.8 }); } }
  g.cyl(0, 0.395, 0.005, 0.165, 0.15, 0.06, 10, o.scarf, C); g.cyl(0, 0.445, -0.005, 0.15, 0.105, 0.07, 10, shade(o.scarf, 1.12), C); g.box(player ? 0.1 : -0.1, 0.3, -0.165, 0.11, 0.3, 0.025, o.scarf, { ...C, rz: 0.2, taper: 0.8 }); g.box(player ? 0.03 : -0.03, 0.33, -0.17, 0.09, 0.22, 0.025, shade(o.scarf, 0.85), { ...C, rz: -0.1 });
  const ps = [0, 0.8, 1, 1.22][pack] ?? 1;
  if (pack) {
    g.push(0, 0.2, -0.24, 0, ps); g.box(0, 0.02, 0, 0.35, 0.42, 0.2, o.pack, { ...C, taper: 0.88 }); g.box(0, 0.25, -0.01, 0.35, 0.08, 0.24, shade(o.pack, 0.78), { ...C, rx: -0.08 }); g.box(0, -0.06, -0.125, 0.24, 0.2, 0.08, shade(o.pack, 1.15), { ...C, taper: 0.9 }); g.box(0, 0.05, -0.13, 0.25, 0.04, 0.09, shade(o.pack, 0.8), C);
    for (const s of [-1, 1]) { g.box(s * 0.1, 0.06, -0.125, 0.03, 0.44, 0.015, belt, C); g.cyl(s * 0.2, -0.17, 0, 0.055, 0.05, 0.22, 7, shade(o.pack, 0.9), C); }
    g.push(-0.23, 0.345, 0, 0, 1, 0, -Math.PI / 2); g.cyl(0, 0, 0, 0.08, 0.08, 0.46, 10, shade(o.scarf, 0.75), C); for (const q of [0.09, 0.34]) g.cyl(0, q, 0, 0.086, 0.086, 0.03, 10, belt, { ...C, open: true }); g.pop();
    g.cyl(-0.23, -0.05, -0.06, 0.04, 0.045, 0.08, 8, STEEL, M); g.pop();
    for (const s of [-1, 1]) g.bar([s * 0.13, 0.44, -0.12], [s * 0.14, 0.12, 0.13], 0.045, belt, C, 0.02);
  }
  if (player) { // canary cage
    const cx = 0.27, cy = 0.2, cz = -0.32; for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; g.bar([cx + Math.sin(a) * 0.08, cy - 0.1, cz + Math.cos(a) * 0.08], [cx + Math.sin(a) * 0.08, cy + 0.07, cz + Math.cos(a) * 0.08], 0.01, 0xa58a4a, M); g.bar([cx + Math.sin(a) * 0.08, cy + 0.07, cz + Math.cos(a) * 0.08], [cx, cy + 0.15, cz], 0.01, 0xa58a4a, M); }
    g.cyl(cx, cy - 0.12, cz, 0.09, 0.09, 0.03, 8, 0x8a6a34, M); g.ball(cx, cy - 0.02, cz, 0.04, 0.045, 0.05, 0xe8c23a, { ...C, seg: 6 }); g.ball(cx, cy + 0.03, cz + 0.03, 0.027, 0.027, 0.027, 0xf0cf4a, { ...C, seg: 5 });
  }
  R.bone('head', 'chest', 0, 0.5, 0); g.ball(0, 0.11, 0, 0.115, 0.145, 0.13, o.skin, { ...C, seg: 8 }); g.box(0, 0.05, 0.09, 0.15, 0.1, 0.08, player ? 0x2a2b2a : o.scarf, C); g.box(0, 0.13, 0.115, 0.18, 0.05, 0.04, DARK, M);
  if (o.hat === 0) { g.ball(0, 0.17, -0.02, 0.15, 0.13, 0.17, o.coat, { ...C, seg: 8 }); g.cyl(0, 0.0, -0.06, 0.16, 0.13, 0.14, 8, shade(o.coat, 0.85), C); }
  else if (o.hat === 1) { g.cyl(0, 0.17, 0, 0.14, 0.13, 0.1, 9, o.scarf, C); g.box(0, 0.18, 0.14, 0.2, 0.02, 0.12, shade(o.scarf, 0.7), C); }
  else if (o.hat === 2) { g.cyl(0, 0.17, 0, 0.27, 0.25, 0.02, 10, 0x5a4a34, C); g.cyl(0, 0.18, 0, 0.14, 0.11, 0.12, 9, 0x5a4a34, C); }
  else { g.ball(0, 0.18, 0, 0.16, 0.12, 0.18, player ? 0xa88a4c : 0x7c7a6c, { ...M, seg: 10 }); g.cyl(0, 0.155, 0.01, 0.185, 0.18, 0.02, 10, player ? 0x8c7440 : 0x6a685c, M); g.box(0, 0.22, 0.16, 0.07, 0.07, 0.06, DARK, M); g.box(0, 0.22, 0.195, 0.05, 0.05, 0.01, 0xffe9b8, { m: GLOW, k: 1 }); }
  for (const [n, s] of [['L', 1], ['R', -1]] as const) {
    R.bone('arm' + n, 'chest', s * 0.24, 0.38, 0); g.ball(0, 0, 0, 0.082, 0.085, 0.085, shade(o.coat, 0.92), { ...C, seg: 8 }); g.cyl(0, -0.28, 0, 0.056, 0.074, 0.28, 8, o.coat, C); if (s > 0) g.box(0.06, -0.12, 0, 0.02, 0.08, 0.08, patch, C);
    R.bone('fore' + n, 'arm' + n, 0, -0.27, 0); g.ball(0, 0, 0, 0.058, 0.058, 0.058, shade(o.coat, 0.85), { ...C, seg: 7 }); g.cyl(0, -0.22, 0, 0.049, 0.057, 0.22, 8, shade(o.coat, 0.94), C); g.cyl(0, -0.225, 0, 0.058, 0.056, 0.05, 8, shade(o.coat, 0.7), C); g.ball(0, -0.27, 0.01, 0.046, 0.06, 0.05, 0x2e241a, { ...C, seg: 7 }); g.box(-s * 0.035, -0.27, 0.04, 0.025, 0.06, 0.03, 0x2e241a, C);
    R.bone('leg' + n, 'hips', s * 0.1, -0.06, 0); g.cyl(0, -0.41, 0, 0.066, 0.095, 0.43, 8, o.pants, C); if (s < 0) g.box(-0.085, -0.2, 0.0, 0.05, 0.13, 0.1, shade(o.pack, 0.9), C); g.cyl(0, -0.2, 0, 0.088, 0.09, 0.03, 8, belt, { ...C, open: true });
    R.bone('shin' + n, 'leg' + n, 0, -0.41, 0); g.ball(0, 0, 0.005, 0.068, 0.07, 0.07, o.pants, { ...C, seg: 7 }); g.box(0, 0, 0.06, 0.1, 0.12, 0.04, 0x4a4030, { ...C, taper: 0.8 }); g.cyl(0, -0.22, 0, 0.06, 0.066, 0.22, 8, shade(o.pants, 0.9), C); g.cyl(0, -0.4, 0, 0.066, 0.074, 0.22, 8, 0x2c231b, C); g.cyl(0, -0.2, 0, 0.078, 0.078, 0.035, 8, 0x3b2f24, C); g.box(0, -0.39, 0.055, 0.115, 0.09, 0.24, 0x2c231b, { ...C, taperZ: 0.8, taper: 0.9 }); g.box(0, -0.435, 0.05, 0.13, 0.03, 0.27, 0x15110d, C);
  }
  return R.done();
}

// ---- Machines -----------------------------------------------------------------
const HULL: Col = 0x767a70, HULL2: Col = 0x4d5552, OCHRE: Col = 0x9c7428, RED: Col = 0x8a3522, INK: Col = 0x202427;
const EYE = { m: GLOW, k: 1.7 };
const RUB: Col = 0x17181a;
/** Ring of bolts around the y axis. */
const bolts = (g: Geo, y: number, r: number, n: number, s = 0.05) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU; g.cyl(Math.sin(a) * r, y, Math.cos(a) * r, s * 0.6, s * 0.5, s * 0.7, 6, STEEL, M); } };
const stripes = (g: Geo, x: number, y: number, z: number, w: number, h: number, n: number, front = true) => { for (let i = 0; i < n; i++) g.box(x - w / 2 + (w * (i + 0.5)) / n, y, z, w / n + 0.002, h, 0.025, i % 2 ? INK : OCHRE, { m: METAL, ry: front ? 0 : Math.PI / 2 }); };

export function machineRig(t: MType): Rig {
  const R = new Rig(t.length * 7 + t.charCodeAt(0)), g = R.geo; g.metalK = SHEET;
  switch (t) {
    case 'melder':
      R.bone('body', null, 0, 0, 0); g.ball(0, 0.05, 0, 0.36, 0.26, 0.42, HULL, { ...M, seg: 9 }); g.cyl(0, 0.18, 0, 0.3, 0.1, 0.16, 8, HULL2, M); g.bar([0, 0.3, -0.1], [0, 0.75, -0.3], 0.03, INK, M); g.bar([0, 0, -0.35], [0, 0.12, -0.85], 0.07, HULL2, M); g.box(0, 0.2, -0.88, 0.04, 0.3, 0.2, OCHRE, M); g.ball(0, 0.77, -0.31, 0.035, 0.035, 0.035, 0xff5030, { m: GLOW, k: 1.4, seg: 6 }); for (const s of [-1, 1]) { g.box(s * 0.2, 0.16, 0.24, 0.12, 0.1, 0.16, OCHRE, { ...M, ry: s * 0.5 }); g.hose([s * 0.25, 0.2, -0.1], [s * 0.6, 0.18, -0.05], -0.05, 0.02, RUB, C, 4); g.bar([s * 0.2, -0.15, 0.1], [s * 0.3, -0.36, 0.2], 0.025, STEEL, M); g.bar([s * 0.3, -0.36, -0.25], [s * 0.3, -0.36, 0.35], 0.03, STEEL, M); }
      for (const s of [-1, 1]) { g.bar([s * 0.3, 0.08, 0], [s * 0.68, 0.16, 0], 0.08, HULL2, M); g.cyl(s * 0.78, 0.1, 0, 0.36, 0.36, 0.1, 12, HULL2, { ...M, open: true }); }
      R.bone('rotL', 'body', 0.78, 0.16, 0); for (let i = 0; i < 3; i++) g.box(Math.sin(i * 2.09) * 0.16, 0, Math.cos(i * 2.09) * 0.16, 0.06, 0.015, 0.32, INK, { ...M, ry: i * 2.09 });
      R.bone('rotR', 'body', -0.78, 0.16, 0); for (let i = 0; i < 3; i++) g.box(Math.sin(i * 2.09) * 0.16, 0, Math.cos(i * 2.09) * 0.16, 0.06, 0.015, 0.32, INK, { ...M, ry: i * 2.09 });
      R.bone('eye', 'body', 0, -0.12, 0.36); g.ball(0, 0, 0, 0.2, 0.2, 0.16, INK, { ...M, seg: 8 }); g.ball(0, -0.03, 0.08, 0.14, 0.14, 0.12, 0xffffff, { ...EYE, k: 2.4, seg: 8 }); break;
    case 'nieter':
      R.bone('body', null, 0, 0, 0); g.ball(0, 0.02, -0.25, 0.46, 0.4, 0.75, HULL2, { ...M, seg: 9 }); g.box(0, 0.36, -0.45, 0.12, 0.35, 0.6, OCHRE, { ...M, taperZ: 0.5 }); g.box(0, -0.35, 0.35, 0.2, 0.2, 0.7, INK, M); g.push(0, -0.36, 0.65, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, 0.07, 0.05, 0.45, 7, INK, M); g.pop(); g.box(0.16, -0.32, 0.1, 0.18, 0.26, 0.3, 0x6b4a2c, M); g.hose([0.18, -0.25, 0.25], [0.03, -0.3, 0.55], 0.1, 0.03, RUB, C, 5); for (const s of [-1, 1]) { g.hose([s * 0.25, 0.3, -0.5], [s * 0.85, 0.2, -0.3], 0.02, 0.035, RUB, C, 5); for (let i = 0; i < 4; i++) g.box(s * 0.43, 0.02, -0.55 + i * 0.12, 0.05, 0.26, 0.05, INK, { ...M, rz: s * 0.15 }); } g.box(0, 0.42, 0.0, 0.3, 0.12, 0.34, HULL, { ...M, taper: 0.7 }); g.bar([-0.12, 0.45, -0.1], [-0.18, 0.95, -0.35], 0.022, INK, M);
      for (const s of [-1, 1]) g.bar([s * 0.3, 0.05, -0.15], [s * 0.85, 0.08, -0.1], 0.16, INK, M);
      R.bone('plate', 'body', 0, -0.05, 0.55); g.box(0, 0, 0, 0.95, 0.72, 0.12, HULL, { ...M, taper: 0.7 }); g.box(0, 0.02, 0.07, 0.6, 0.09, 0.03, 0xffffff, EYE); for (const x of [-0.36, 0.36]) for (const y of [-0.25, 0.2]) g.box(x * (y > 0 ? 0.75 : 1), y, 0.08, 0.06, 0.06, 0.04, INK, M); stripes(g, 0, -0.27, 0.07, 0.6, 0.09, 6);
      for (const [n, s] of [['jetL', -1], ['jetR', 1]] as const) { R.bone(n, 'body', s * 1.05, 0.05, -0.1); g.push(0, 0, -0.45, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, 0.28, 0.34, 0.8, 10, HULL, M); g.cyl(0, 0.7, 0, 0.34, 0.2, 0.2, 10, RED, M); g.cyl(0, -0.12, 0, 0.18, 0.26, 0.14, 10, INK, M); g.pop(); g.ball(0, 0, -0.55, 0.17, 0.17, 0.08, 0xffffff, { m: GLOW, k: 1.2, seg: 7 }); g.box(s * 0.3, 0, -0.2, 0.05, 0.12, 0.5, RED, M); } break;
    case 'assel': {
      R.bone('root', null, 0, 0.28, 0); g.box(0, -0.04, 0, 0.4, 0.14, 0.5, INK, M); g.ball(0, -0.12, 0, 0.16, 0.08, 0.2, 0xffffff, { ...EYE, k: 1.2, seg: 6 });
      for (let i = 0; i < 5; i++) { const w = [0.5, 0.74, 0.84, 0.74, 0.52][i], z = (i - 2) * 0.2; R.bone('seg' + i, 'root', 0, 0.02, z); for (let k = 0; k < 5; k++) { const a = -1.2 + (k * 2.4) / 4; g.box(Math.sin(a) * w * 0.46, Math.cos(a) * w * 0.42 - 0.05, 0, w * 0.32, 0.06, 0.24, (i + k) % 3 ? HULL2 : OCHRE, { ...M, rz: -a }); } if (i === 4) { for (const s of [-1, 1]) g.box(s * 0.1, 0.05, 0.14, 0.07, 0.05, 0.04, 0xffffff, EYE); g.bar([0, -0.05, 0.1], [0, -0.05, 0.4], 0.06, STEEL, M); for (const s of [-1, 1]) g.bar([s * 0.12, 0.08, 0.1], [s * 0.28, 0.24, 0.42], 0.018, STEEL, M); } for (const s of [-1, 1]) g.cyl(s * w * 0.3, w * 0.34, 0, 0.022, 0.018, 0.03, 6, STEEL, { ...M, rz: -s * 0.7 }); if (i === 1 || i === 3) g.box(0, w * 0.42 + 0.02, 0, 0.1, 0.05, 0.12, INK, M); }
      for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, z = (Math.floor(i / 2) - 1) * 0.26; R.bone('leg' + i, 'root', s * 0.24, -0.06, z); g.bar([0, 0, 0], [s * 0.24, 0.06, 0], 0.05, INK, M); g.bar([s * 0.24, 0.06, 0], [s * 0.36, -0.22, 0], 0.045, STEEL, M); } break; }
    case 'walze':
      for (const [n, s] of [['half0', -1], ['half1', 1]] as const) { R.bone(n, null, 0, 1, 0); g.push(s * 0.04, 0, 0, 0, 1, 0, -s * Math.PI / 2); g.cyl(0, 0, 0, 1.02, 0.96, 0.62, 18, HULL2, M); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.push(Math.sin(a) * 1.02, 0.3, Math.cos(a) * 1.02, a); g.box(0, 0, 0, 0.26, 0.6, 0.14, i % 3 ? INK : OCHRE, M); g.pop(); } g.cyl(0, 0.62, 0, 0.92, 0.7, 0.14, 18, HULL, M); bolts(g, 0.7, 0.62, 10, 0.08); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.2; g.push(0, 0.72, 0, a); g.box(0, 0.02, 0.58, 0.1, 0.07, 0.34, HULL2, M); g.pop(); } for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU; g.cyl(Math.sin(a) * 1.03, 0.12, Math.cos(a) * 1.03, 0.045, 0.045, 0.08, 6, STEEL, M); } g.pop(); }
      for (const [n, s] of [['hubL', -1], ['hubR', 1]] as const) { R.bone(n, null, s * 0.8, 1, 0); g.push(0, 0, 0, 0, 1, 0, -s * Math.PI / 2); g.cyl(0, 0, 0, 0.42, 0.34, 0.2, 10, RED, M); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; g.box(Math.sin(a) * 0.28, 0.2, Math.cos(a) * 0.28, 0.08, 0.06, 0.08, INK, M); } g.cyl(0, 0.18, 0, 0.13, 0.1, 0.06, 8, 0xffffff, EYE); g.pop(); }
      R.bone('core', null, 0, 1, 0); g.push(-0.3, 0, 0, 0, 1, 0, -Math.PI / 2); g.cyl(0, 0, 0, 0.5, 0.5, 0.6, 12, 0xffffff, { ...EYE, k: 2 }); g.pop(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.bar([-0.35, Math.sin(a) * 0.62, Math.cos(a) * 0.62], [0.35, Math.sin(a) * 0.62, Math.cos(a) * 0.62], 0.08, INK, M); } break;
    case 'posten':
      R.bone('base', null, 0, 0, 0); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; g.bar([0, 0.75, 0], [Math.sin(a) * 0.75, -0.05, Math.cos(a) * 0.75], 0.12, INK, M); g.box(Math.sin(a) * 0.78, 0.03, Math.cos(a) * 0.78, 0.26, 0.08, 0.26, HULL2, { ...M, ry: a }); } g.cyl(0, 0.5, 0, 0.19, 0.14, 1.15, 10, HULL2, M); g.cyl(0, 1.5, 0, 0.24, 0.24, 0.12, 12, INK, M); bolts(g, 0.74, 0.2, 8, 0.05); g.hose([0.15, 0.7, -0.1], [0.12, 1.55, -0.15], -0.05, 0.03, RUB, C, 4); g.box(0, 0.95, 0.17, 0.16, 0.24, 0.06, OCHRE, M);
      R.bone('head', null, 0, 1.75, 0); g.box(0, 0.35, 0.12, 0.62, 0.5, 0.7, HULL, { ...M, taper: 0.8 }); stripes(g, 0, 0.16, 0.475, 0.5, 0.1, 6); g.box(0, 0.42, 0.45, 0.34, 0.12, 0.06, 0xffffff, EYE); for (const s of [-1, 1]) { g.box(s * 0.4, 0.3, 0.15, 0.16, 0.22, 0.5, INK, M); g.push(s * 0.4, 0.3, 0.38, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, 0.05, 0.045, 0.62, 7, INK, M); g.pop(); } g.bar([0.2, 0.55, -0.1], [0.24, 1.1, -0.2], 0.025, INK, M); g.box(0, 0.63, 0.2, 0.34, 0.1, 0.4, HULL2, { ...M, taper: 0.8 }); g.box(-0.14, 0.74, 0.3, 0.12, 0.12, 0.18, INK, M); g.box(-0.14, 0.74, 0.395, 0.08, 0.08, 0.02, 0x3a4a55, { m: METAL, k: PANE }); for (const s of [-1, 1]) { g.hose([s * 0.42, 0.22, -0.1], [s * 0.22, 0.1, -0.45], 0.12, 0.035, 0x8a6a2c, M, 5); for (let i = 0; i < 3; i++) g.box(s * 0.485, 0.3, 0.0 + i * 0.12, 0.02, 0.16, 0.05, STEEL, M); }
      R.bone('gen', 'head', 0, 0.05, -0.5); g.box(0, 0, 0, 0.5, 0.55, 0.34, RED, M); for (let i = 0; i < 4; i++) g.box(-0.18 + i * 0.12, 0, -0.2, 0.05, 0.46, 0.08, INK, M); g.box(0, 0.33, 0, 0.12, 0.12, 0.12, 0xffffff, { ...EYE, k: 1 }); break;
    case 'brenner':
      R.bone('body', null, 0, 1.1, 0); g.push(0, 0, -0.9, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, 0.66, 0.74, 1.6, 12, HULL2, M); g.cyl(0, 0.3, 0, 0.76, 0.76, 0.1, 12, INK, { ...M, open: true }); g.cyl(0, 1.1, 0, 0.77, 0.77, 0.1, 12, INK, { ...M, open: true }); g.pop(); g.box(0, 0.68, 0.1, 0.5, 0.2, 0.9, INK, M); g.cyl(0.3, 0.6, -0.3, 0.09, 0.12, 0.6, 9, INK, M); g.cyl(0.3, 1.18, -0.3, 0.15, 0.15, 0.06, 9, STEEL, M); for (let i = 0; i < 5; i++) g.box(0, 0.79, -0.2 + i * 0.15, 0.42, 0.03, 0.06, STEEL, M); for (const s of [-1, 1]) { g.hose([s * 0.4, 0.55, -0.8], [s * 0.45, 0.35, 0.85], -0.12, 0.05, s > 0 ? 0x8a5a2c : RUB, s > 0 ? M : C, 7); g.box(s * 0.72, 0.1, -0.1, 0.1, 0.4, 0.7, HULL, { ...M, taper: 0.85 }); for (let i = 0; i < 3; i++) g.box(s * 0.78, 0.1, -0.32 + i * 0.22, 0.03, 0.26, 0.08, INK, M); }
      R.bone('plate', 'body', 0, 0, 0.9); g.box(0, -0.05, 0, 1.6, 1.15, 0.16, HULL, { ...M, taper: 0.72, rx: -0.12 }); g.box(0, 0.26, 0.08, 0.7, 0.12, 0.06, 0xffffff, EYE); g.box(0, 0.36, 0.1, 0.86, 0.05, 0.16, INK, M); for (const x of [-0.62, -0.5, 0.5, 0.62]) for (const y of [-0.25, 0.05]) g.box(x * (y > 0 ? 0.88 : 1), y, 0.1 - y * 0.12, 0.06, 0.06, 0.04, STEEL, M); stripes(g, 0, -0.45, 0.14, 1.3, 0.14, 8); g.push(0, -0.12, 0.05, 0, 1, Math.PI / 2 + 0.1); g.cyl(0, 0, 0, 0.13, 0.19, 0.55, 9, INK, M); g.pop();
      R.bone('tank', 'body', 0, 0.4, -0.95); g.push(-0.45, 0, 0, 0, 1, 0, -Math.PI / 2); g.cyl(0, 0, 0, 0.42, 0.42, 0.9, 12, RED, M); for (const q of [0.2, 0.7]) g.cyl(0, q, 0, 0.45, 0.45, 0.07, 12, INK, { ...M, open: true }); g.pop(); g.bar([0.2, 0.2, 0.2], [0.25, 0.3, 0.9], 0.07, 0x9a5a2c, M); g.box(0, 0.44, 0, 0.14, 0.1, 0.14, 0xffffff, { ...EYE, k: 1 });
      legs(R, 4, 0.75, 0.8, 0.2); break;
    case 'steiger':
      R.bone('body', null, 0, 3.3, 0); g.box(0, 0, 0, 2.0, 1.15, 2.6, HULL, { ...M, taper: 0.72, taperZ: 0.8 }); g.box(0, -0.62, 0, 1.6, 0.3, 2.2, INK, M); g.box(0, 0.62, 0.1, 1.1, 0.2, 1.5, HULL2, M); stripes(g, 0, -0.3, 1.31, 1.7, 0.2, 10); for (const s of [-1, 1]) { g.box(s * 1.05, 0.05, 0.1, 0.22, 0.7, 1.6, HULL2, M); g.box(s * 0.75, -0.6, 1.2, 0.34, 0.36, 0.9, INK, M); for (const q of [-0.08, 0.08]) { g.push(s * 0.75 + q, -0.6, 1.6, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, 0.055, 0.05, 0.6, 6, INK, M); g.pop(); } } g.cyl(-0.5, 0.6, -0.5, 0.2, 0.22, 0.7, 8, INK, M); g.bar([0.7, 0.6, -0.6], [0.9, 2.2, -1], 0.05, INK, M); g.ball(0.9, 2.2, -1, 0.06, 0.06, 0.06, 0xff5030, { m: GLOW, k: 1.6, seg: 6 }); g.cyl(-0.5, 1.28, -0.5, 0.28, 0.28, 0.07, 10, STEEL, M); g.cyl(0.15, 0.7, 0.35, 0.34, 0.3, 0.12, 14, INK, M); bolts(g, 0.8, 0.26, 8, 0.05); for (const s of [-1, 1]) { g.bar([s * 0.62, 0.6, -0.7], [s * 0.62, 0.95, -0.7], 0.035, STEEL, M); g.bar([s * 0.62, 0.6, 0.8], [s * 0.62, 0.95, 0.8], 0.035, STEEL, M); g.bar([s * 0.62, 0.95, -0.7], [s * 0.62, 0.95, 0.8], 0.035, STEEL, M); g.hose([s * 0.95, -0.3, -0.9], [s * 0.75, -0.55, 0.9], 0.18, 0.06, RUB, C, 6); g.hose([s * 0.5, -0.55, 0.9], [s * 0.3, -0.5, 1.4], 0.1, 0.05, 0x8a6a2c, M, 4); for (let i = 0; i < 5; i++) g.box(s * 1.17, 0.05, -0.45 + i * 0.26, 0.03, 0.46, 0.1, INK, M); g.box(s * 0.62, 0.35, 1.2, 0.3, 0.2, 0.1, OCHRE, { ...M, rx: -0.2 }); g.box(s * 0.62, 0.35, 1.26, 0.2, 0.1, 0.03, 0xfff0c8, { m: GLOW, k: 0.9 }); }
      R.bone('head', 'body', 0, -0.4, 1.5); g.box(0, 0, 0, 0.85, 0.55, 0.6, HULL2, { ...M, taper: 0.7 }); g.box(0, 0.05, 0.31, 0.55, 0.16, 0.05, 0xffffff, { ...EYE, k: 2.2 }); g.box(0.28, -0.16, 0.3, 0.12, 0.12, 0.08, 0xffffff, EYE); g.box(0, 0.32, 0.05, 0.5, 0.08, 0.5, OCHRE, M);
      R.bone('vent', 'body', 0, 0.35, -1.25); g.box(0, 0, 0, 0.95, 0.75, 0.25, 0xffffff, { ...EYE, k: 1.8 }); for (let i = 0; i < 4; i++) g.box(0, -0.28 + i * 0.19, -0.14, 0.95, 0.05, 0.1, INK, M);
      R.bone('lidL', 'body', -0.5, 0.35, -1.42); g.box(0.24, 0, 0, 0.5, 0.85, 0.08, HULL, M); R.bone('lidR', 'body', 0.5, 0.35, -1.42); g.box(-0.24, 0, 0, 0.5, 0.85, 0.08, HULL, M);
      R.bone('belly', 'body', 0, -0.75, -0.2); g.ball(0, 0, 0, 0.5, 0.25, 0.6, 0xffffff, { ...EYE, k: 2, seg: 8 });
      legs(R, 4, 2.1, 2.5, 0.42); break;
    case 'ober': {
      R.bone('body', null, 0, 13, 0); g.ball(0, 0, 0, 4.6, 2.2, 5.2, HULL2, { ...M, seg: 14 }); g.cyl(0, 1.2, 0, 3.6, 1.8, 1.4, 14, HULL, M); g.cyl(0, -0.5, 0, 5.1, 5.1, 0.7, 18, INK, M); for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; g.push(Math.sin(a) * 5.15, -0.15, Math.cos(a) * 5.15, a); g.box(0, 0, 0, 0.9, 0.5, 0.2, i % 2 ? OCHRE : INK, M); g.pop(); } for (let i = 0; i < 5; i++) g.bar([-1.6 + i * 0.8, 2, -1], [-2.2 + i * 1.1, 5 + (i % 3) * 1.4, -2], 0.14, INK, M);
      for (let i = 0; i < 9; i++) { const a = i * 0.7; g.bar([Math.sin(a) * 2.5, -1.6, Math.cos(a) * 2.5], [Math.sin(a) * 2.6, -3.4 - (i % 3) * 1.3, Math.cos(a) * 2.6], 0.07, INK, M); }
      R.bone('head', 'body', 0, -2.1, 2.6); g.cyl(0, 0, 0, 1.3, 1.0, 1.1, 12, INK, M); g.ball(0, -0.1, 0, 0.95, 0.6, 0.95, 0xffffff, { ...EYE, k: 3, seg: 10 });
      for (let i = 0; i < 3; i++) {
        R.bone('up' + i, null, 0, 0, 0); g.cyl(0, 0, 0, 0.75, 0.5, 9, 9, HULL2, M); g.cyl(0, 0.2, 0, 1.0, 0.9, 1.4, 9, INK, M); g.box(0.75, 4.5, 0, 0.3, 6.6, 0.4, HULL, M); g.box(0, 6.5, 0.6, 0.5, 2, 0.3, OCHRE, M);
        R.bone('lo' + i, null, 0, 0, 0); g.ball(0, 0, 0, 1.05, 0.95, 1.05, INK, { ...M, seg: 9 }); g.cyl(0, 0.2, 0, 0.55, 0.62, 7.4, 9, HULL2, M); for (const s of [-1, 1]) g.bar([s * 0.8, 0.4, 0.2], [s * 0.5, 6.4, 0.2], 0.2, STEEL, M); for (let k = 0; k < 3; k++) g.box(0, 5 + k * 0.9, 0.55, 1.25, 0.5, 0.3, k % 2 ? HULL : OCHRE, M);
        R.bone('foot' + i, null, 0, 0, 0); g.cyl(0, 0, 0, 1.55, 1.0, 0.7, 10, INK, M); for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU; g.box(Math.sin(a) * 1.5, 0.22, Math.cos(a) * 1.5, 0.7, 0.45, 1.3, HULL2, { ...M, ry: a }); }
        R.bone('vent' + i, null, 0, 0, 0); g.cyl(0, -0.7, 0, 0.72, 0.72, 1.4, 9, 0xffffff, { ...EYE, k: 2.4 }); for (let k = 0; k < 4; k++) g.cyl(0, -0.6 + k * 0.36, 0, 0.8, 0.8, 0.09, 9, INK, { ...M, open: true });
      } break; }
  }
  return R.done();
}
/** Leg segments are free bones that get stretched between hip, knee and foot. */
function legs(R: Rig, n: number, up: number, lo: number, th: number) {
  const g = R.geo;
  for (let i = 0; i < n; i++) {
    R.bone('up' + i, null, 0, 0, 0); g.cyl(0, 0, 0, th * 0.75, th * 0.6, up, 7, HULL2, M); g.box(0, up * 0.5, th * 0.5, th * 0.9, up * 0.6, th * 0.5, HULL, M); g.bar([th * 0.6, up * 0.15, -th * 0.3], [th * 0.5, up * 0.9, -th * 0.4], th * 0.22, STEEL, M); g.hose([-th * 0.6, up * 0.1, 0], [-th * 0.5, up * 0.95, 0], 0, th * 0.12, RUB, C, 2);
    R.bone('knee' + i, null, 0, 0, 0); g.push(-th * 0.85, 0, 0, 0, 1, 0, -Math.PI / 2); g.cyl(0, 0, 0, th * 0.95, th * 0.95, th * 1.7, 12, RED, M); g.cyl(0, -th * 0.08, 0, th * 0.6, th * 0.6, th * 1.86, 10, INK, M); bolts(g, th * 1.68, th * 0.75, 6, th * 0.2); g.pop();
    R.bone('lo' + i, null, 0, 0, 0); g.cyl(0, 0, 0, th * 0.55, th * 0.34, lo, 7, INK, M); g.box(0, lo * 0.4, th * 0.4, th * 0.5, lo * 0.5, th * 0.3, HULL2, M); g.bar([0, lo * 0.05, -th * 0.55], [0, lo * 0.6, -th * 0.4], th * 0.2, STEEL, M); g.cyl(0, lo * 0.72, 0, th * 0.5, th * 0.48, th * 0.2, 8, OCHRE, M);
    R.bone('foot' + i, null, 0, 0, 0); g.cyl(0, 0, 0, th * 1.1, th * 0.6, th * 0.8, 7, INK, M);
  }
}
