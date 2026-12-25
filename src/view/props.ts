import { Rng, TAU } from '../core/math';
import type { Bld, LootType, Prop } from '../sim/mapgen';
import { BRICK, CLOTH, GLOW, Geo, METAL, PANE, PANELS, STONE, TILES, WOOD, mixC, rgb, shade, type Col } from './geo';
import { FERN, IVY, TUFT, TWIGS, WEED } from './foliage';

export interface Pal { wall: Col[]; roof: Col; leaf: Col; leaf2: Col; bark: Col; concrete: Col; metal: Col; paint: Col[]; rubble: Col; wood: Col }
type B = (g: Geo, p: Prop, P: Pal, r: Rng) => void;
const M = { m: METAL }, W = { m: WOOD };
const DARK = 0x16181a, GLASS = 0x1b2428, TYRE = 0x141312;

const wheel = (g: Geo, x: number, y: number, z: number, r: number, w = 0.24) => { g.push(x, y, z, 0, 1, 0, Math.PI / 2); g.cyl(0, -w / 2, 0, r, r, w, 14, TYRE, { m: CLOTH }); for (const s of [-1, 1]) g.cyl(0, s * w * 0.5 - 0.015, 0, r * 0.62, r * 0.62, 0.03, 10, 0x6a665c, M); g.cyl(0, -w / 2 - 0.01, 0, r * 0.5, r * 0.5, w + 0.02, 7, 0x4a4742, M); g.pop(); };
/** Grows a tree limb by limb. Thick limbs are round, thin ones carry a fan of fine twigs. */
const branch = (g: Geo, x: number, y: number, z: number, len: number, th: number, yaw: number, lean: number, depth: number, col: Col, r: Rng, leaf?: (x: number, y: number, z: number) => void) => {
  const m: [number, number, number] = [x + Math.sin(yaw) * Math.sin(lean) * len * 0.5 + r.range(-0.06, 0.06) * len, y + Math.cos(lean) * len * 0.5, z + Math.cos(yaw) * Math.sin(lean) * len * 0.5 + r.range(-0.06, 0.06) * len];
  const b: [number, number, number] = [x + Math.sin(yaw) * Math.sin(lean) * len, y + Math.cos(lean) * len, z + Math.cos(yaw) * Math.sin(lean) * len], t = th * 0.5, seg = th > 0.16 ? 7 : 4;
  g.limb([x, y, z], m, t, t * 0.84, seg, col, W); g.limb(m, b, t * 0.84, t * 0.68, seg, col, W);
  if (depth <= 0) { leaf?.(...b); return; }
  const n = 2 + (r.chance(0.55) ? 1 : 0);
  for (let i = 0; i < n; i++) branch(g, b[0], b[1], b[2], len * r.range(0.55, 0.8), th * 0.62, yaw + r.range(-0.7, 0.7) + (i * TAU) / n, Math.min(1.5, lean * 0.6 + r.range(0.25, 0.75)), depth - 1, col, r, leaf);
};
const roots = (g: Geo, th: number, col: Col, r: Rng) => { for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + r.range(-0.4, 0.4), l = th * r.range(1.6, 2.8); g.limb([Math.sin(a) * th * 0.2, th * 0.9, Math.cos(a) * th * 0.2], [Math.sin(a) * l, -0.12, Math.cos(a) * l], th * 0.3, th * 0.1, 4, col, W); } };
/** Bare fine twigs at the end of a limb. */
const twigs = (g: Geo, x: number, y: number, z: number, s: number, col: Col, r: Rng, n = 3) => { const c = rgb(col); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI + r.range(-0.3, 0.3), l = r.range(-0.3, 0.3); g.fol.quad([x + l * s * 0.4, y + s * 0.42, z + r.range(-0.1, 0.1)], [Math.sin(a) * s * 0.55, r.range(-0.12, 0.12), Math.cos(a) * s * 0.55], [l * s * 0.4, s * 0.5, r.range(-0.2, 0.2) * s], [Math.cos(a) * 0.5, 0.8, -Math.sin(a) * 0.5], c, c, TWIGS, 0.2, 0.7); } };
/** Weeds that creep up around things which have stood still for years. */
const weeds = (g: Geo, R: number, n: number, P: Pal, r: Rng, h = 0.6) => { for (let i = 0; i < n; i++) { const a = r.range(0, TAU), d = R * r.range(0.9, 1.15); g.fol.tuft(Math.sin(a) * d, -0.05, Math.cos(a) * d, h * r.range(1, 1.7), h * r.range(0.6, 1.3), shade(r.pick([P.leaf, P.leaf2, 0x8a7c50]), r.range(1, 1.6)), r, r.pick([TUFT, TUFT, WEED, FERN]), 2); } };
const carBody = (g: Geo, c: Col, r: Rng, L = 4.2, w = 1.75) => {
  const wreck = r.chance(0.35), h = L / 2, dk = shade(c, 0.72);
  g.box(0, 0.5, 0, w, 0.34, L * 0.97, c, { ...M, taper: 0.99 }); g.box(0, 0.72, 0, w * 0.97, 0.12, L * 0.96, c, { ...M, taper: 0.96 }); g.box(0, 0.34, 0, w * 0.94, 0.14, L * 0.92, DARK, M);
  g.box(0, 1.02, -0.2, w * 0.9, 0.48, L * 0.5, GLASS, { m: METAL, k: PANE, taper: 0.82, taperZ: 0.72 });
  g.box(0, 1.28, -0.2, w * 0.76, 0.06, L * 0.38, c, { ...M, taper: 0.94 }); for (const s of [-1, 1]) g.bar([s * w * 0.36, 1.33, -0.2 - L * 0.17], [s * w * 0.36, 1.33, -0.2 + L * 0.17], 0.035, DARK, M);
  for (const s of [-1, 1]) {
    for (const z of [-0.95, 0.02, 0.92]) g.bar([s * w * 0.44, 0.78, -0.2 + z * L * 0.26], [s * w * 0.375, 1.27, -0.2 + z * L * 0.185], 0.065, c, M);
    for (const z of [-0.2 - L * 0.26, -0.2, -0.2 + L * 0.25]) g.box(s * w * 0.499, 0.56, z, 0.012, 0.36, 0.022, DARK, M); // door gaps
    for (const z of [-0.45, 0.6]) g.box(s * w * 0.505, 0.66, z, 0.025, 0.03, 0.14, 0x8d8a7c, M);
    g.box(s * w * 0.503, 0.45, 0, 0.02, 0.05, L * 0.55, dk, M);
    for (const z of [-1, 1]) { g.push(s * w * 0.46, 0.33, z * L * 0.31, 0, 1, 0, Math.PI / 2); g.cyl(0, -0.07, 0, 0.41, 0.41, 0.14, 12, DARK, { m: CLOTH }); g.pop(); } // wheel arches
    g.box(s * w * 0.36, 0.62, h * 0.97 + 0.01, 0.32, 0.17, 0.05, r.chance(0.6) ? 0xa8a698 : DARK, { m: METAL, k: PANE }); g.box(s * w * 0.4, 0.62, -h * 0.97 - 0.01, 0.2, 0.15, 0.04, 0x6e2018, { m: METAL, k: PANE });
    if (r.chance(0.7)) { g.box(s * (w * 0.5 + 0.09), 0.92, 0.62, 0.14, 0.1, 0.05, dk, M); }
  }
  for (const s of [-1, 1]) { g.box(0, 0.4, s * h * 0.985, w * 1.0, 0.14, 0.12, 0x6e6c64, M); g.box(0, 0.62, s * (h * 0.97 + 0.005), w * 0.42, s > 0 ? 0.13 : 0.02, 0.03, DARK, M); }
  g.box(0.1, 0.52, -h * 0.985 - 0.02, 0.42, 0.11, 0.02, 0xa8a490, { m: CLOTH }); // number plate
  if (wreck) { g.box(0.1, 0.98, L * 0.31, w * 0.86, 0.04, L * 0.25, dk, { ...M, rx: -0.75 }); g.box(0, 0.74, L * 0.34, w * 0.74, 0.12, L * 0.22, DARK, M); g.box(-0.1, 0.83, L * 0.33, 0.5, 0.2, 0.55, 0x4a4742, M); g.hose([-0.4, 0.86, L * 0.3], [0.3, 0.88, L * 0.4], -0.08, 0.03, 0x15110d, { m: CLOTH }, 4); }
  else { g.box(0, 0.8, L * 0.345, w * 0.9, 0.05, L * 0.26, c, { ...M, taper: 0.94 }); g.box(0, 0.83, L * 0.33, w * 0.3, 0.02, L * 0.2, dk, M); g.box(0, 0.8, -L * 0.4, w * 0.88, 0.05, L * 0.15, c, { ...M, taper: 0.94 }); }
  for (const s of [-1, 1]) for (const z of [-1, 1]) if (!r.chance(0.2)) wheel(g, s * w * 0.46, 0.32, z * L * 0.31, 0.33); else g.cyl(s * w * 0.42, 0.2, z * L * 0.31, 0.14, 0.14, 0.12, 8, 0x4a4742, M);
};
const rubble = (g: Geo, R: number, H: number, n: number, P: Pal, r: Rng) => {
  g.ball(0, -H * 0.15, 0, R, H, R, shade(P.rubble, 0.8), { lump: 0.5, seg: 9 });
  for (let i = 0; i < n; i++) { const a = r.range(0, TAU), d = R * Math.sqrt(r.next()) * 1.15, y = H * (1 - d / R / 1.2); g.box(Math.sin(a) * d, Math.max(0.05, y * 0.9), Math.cos(a) * d, r.range(0.2, 0.9), r.range(0.1, 0.35), r.range(0.2, 0.7), r.pick([P.concrete, P.rubble, P.wall[0]]), { rx: r.range(-0.6, 0.6), ry: r.range(0, 3), rz: r.range(-0.6, 0.6) }); }
  for (let i = 0; i < n / 4; i++) { const a = r.range(0, TAU); g.bar([Math.sin(a) * R * 0.5, H * 0.4, Math.cos(a) * R * 0.5], [Math.sin(a) * R * 0.7, H * 0.4 + r.range(0.5, 1.1), Math.cos(a) * R * 0.7 + 0.2], 0.04, 0x4a2f22, M); }
};

export const BUILD: Record<string, B> = {
  auto: (g, _p, P, r) => { carBody(g, r.pick(P.paint), r); g.push(0, 0, 0); weeds(g, 1.25, 4, P, r, 0.5); g.pop(); },
  transporter: (g, _p, P, r) => { const c = r.pick(P.paint); g.box(0, 1.35, -0.5, 2, 1.9, 3.9, c, M); g.box(0, 1.0, 1.95, 1.95, 1.2, 1.2, c, M); g.box(0, 1.75, 1.75, 1.8, 0.7, 0.9, GLASS, { m: METAL, k: PANE, taperZ: 0.6 }); g.box(0, 0.45, 2.6, 2, 0.3, 0.12, DARK, M); g.box(-0.55, 1.35, -2.6, 0.9, 1.7, 0.05, shade(c, 0.8), { ...M, ry: -0.9 }); g.box(0.4, 1.35, -2.46, 0.9, 1.7, 0.05, DARK, M); for (const s of [-1, 1]) for (const z of [-1.6, 1.7]) wheel(g, s * 0.92, 0.38, z, 0.4); },
  laster: (g, _p, P, r) => { const c = r.pick(P.paint); g.box(0, 1.35, 3.1, 2.3, 1.9, 1.7, c, M); g.box(0, 1.85, 3.96, 2, 0.7, 0.05, GLASS, { m: METAL, k: PANE }); g.box(0, 0.85, -0.8, 2.3, 0.25, 6.2, 0x33302c, M); for (const s of [-1, 1]) g.box(s * 1.12, 1.5, -0.8, 0.08, 1.1, 6, 0x5a5346, M); g.box(0, 1.5, -3.8, 2.3, 1.1, 0.08, 0x5a5346, M); g.box(0.2, 1.2, -1.4, 1.8, 0.5, 3.6, P.rubble, { taper: 0.6 }); for (const s of [-1, 1]) for (const z of [-3, -1.8, 2.9]) wheel(g, s * 1.02, 0.5, z, 0.52, 0.34); },
  bus: (g, _p, P, r) => { const c = r.pick(P.paint); g.box(0, 0.95, 0, 2.55, 0.9, 11, c, M); g.box(0, 1.85, 0, 2.45, 0.95, 10.8, GLASS, { m: METAL, k: PANE }); for (let i = -5; i <= 5; i++) for (const s of [-1, 1]) g.box(s * 1.24, 1.85, i * 1.06, 0.06, 0.95, 0.12, c, M); g.box(0, 2.42, 0, 2.55, 0.24, 11, shade(c, 0.9), M); g.box(0, 2.6, 2, 1.4, 0.2, 1.6, 0x55524a, M); for (const s of [-1, 1]) for (const z of [-3.4, 3.4]) wheel(g, s * 1.1, 0.48, z, 0.5, 0.3); },
  tram: (g, _p, _P, r) => { const c = 0x8c3a26; for (const e of [-1, 1]) { g.push(0, 0, e * 3.85, 0, 1, 0, e < 0 ? 0.05 : -0.02); g.box(0, 1.0, 0, 2.4, 0.95, 7.2, c, M); g.box(0, 1.95, 0, 2.3, 0.95, 7.1, GLASS, { m: METAL, k: PANE }); for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) g.box(s * 1.17, 1.95, i * 1.1, 0.06, 0.95, 0.14, 0xb9ab8c, M); g.box(0, 2.56, 0, 2.4, 0.26, 7.2, 0xa79a80, M); g.pop(); } g.bar([0, 2.7, 0], [0.5, 4.1, 1.4], 0.08, 0x2c2b29, M); g.bar([0.5, 4.1, 1.4], [0, 4.6, -0.2], 0.08, 0x2c2b29, M); void r; },
  waggon: (g, _p, _P, r) => { g.box(0, 0.75, 0, 2.5, 0.3, 10.6, 0x2f2a26, M); for (const s of [-1, 1]) { g.box(s * 1.25, 1.65, 0, 0.1, 1.5, 10.6, 0x5e3524, M); for (let i = -4; i <= 4; i++) g.box(s * 1.33, 1.65, i * 1.25, 0.08, 1.5, 0.12, 0x47281c, M); } for (const s of [-1, 1]) g.box(0, 1.65, s * 5.3, 2.5, 1.5, 0.1, 0x5e3524, M); g.box(0, 1.6, r.range(-1, 1), 2.2, 0.9, 7, 0x1a1816, { taper: 0.7 }); for (const s of [-1, 1]) for (const z of [-4, -3, 3, 4]) wheel(g, s * 0.8, 0.42, z, 0.42, 0.14); },
  container: (g, p, _P, r) => { const cs: Col[] = [0x7a3b2a, 0x2f5560, 0x8a7a3c, 0x3d5a41, 0x6a6a66, 0x54364a]; for (let i = 0; i <= p.a; i++) { const c = cs[(p.b + i * 2) % 6]; g.push(i ? r.range(-0.08, 0.08) : 0, i * 2.6, i ? r.range(-0.15, 0.15) : 0); g.box(0, 1.3, 0, 2.3, 2.5, 5.95, c, M); for (let k = -6; k <= 6; k++) for (const s of [-1, 1]) g.box(s * 1.18, 1.3, k * 0.44, 0.06, 2.3, 0.2, shade(c, 0.86), M); for (const s of [-1, 1]) for (const z of [-1, 1]) g.box(s * 1.16, 1.3, z * 2.98, 0.14, 2.6, 0.14, shade(c, 0.7), M); for (let k = -2; k <= 2; k++) g.box(k * 0.5, 2.58, 0, 0.18, 0.05, 5.8, shade(c, 0.9), M); for (const s of [-0.7, -0.25, 0.25, 0.7]) g.box(s, 1.3, 3, 0.05, 2.2, 0.06, 0x8b8a84, M); g.pop(); } },
  offencontainer: (g, _p, _P, r) => { const c = r.pick<Col>([0x7a3b2a, 0x2f5560, 0x3d5a41]); for (const s of [-1, 1]) { g.box(s * 1.2, 1.3, 0, 0.08, 2.5, 6, c, M); for (let k = -6; k <= 6; k++) g.box(s * 1.25, 1.3, k * 0.44, 0.06, 2.3, 0.2, shade(c, 0.86), M); } g.box(0, 1.3, -3, 2.4, 2.5, 0.08, c, M); g.box(0, 2.58, 0, 2.45, 0.08, 6, c, M); g.box(0, 0.06, 0, 2.4, 0.1, 6, 0x3a2f26, W); g.box(-1.75, 1.3, 3.3, 1.1, 2.4, 0.06, c, { ...M, ry: 0.6 }); g.box(1.6, 1.3, 3.5, 1.1, 2.4, 0.06, c, { ...M, ry: -1.1 }); },
  sperre: (g, _p, P) => { g.box(0, 0.12, 0, 2.4, 0.26, 0.62, P.concrete); g.box(0, 0.55, 0, 2.4, 0.75, 0.36, P.concrete, { taperZ: 0.5 }); g.box(0.6, 0.62, 0.15, 0.5, 0.18, 0.05, 0x9a3b26, { m: CLOTH, rx: -0.2 }); },
  sandsack: (g, _p, _P, r) => { for (let y = 0; y < 3; y++) for (let i = 0; i < 4 - (y % 2); i++) g.ball(-0.95 + i * 0.63 + (y % 2) * 0.3, 0.15 + y * 0.26, r.range(-0.05, 0.05), 0.36, 0.17, 0.28, shade(0x6d6248, r.range(0.85, 1.1)), { m: CLOTH, seg: 6 }); },
  kisten: (g, _p, P, r) => { g.box(-0.3, 0.45, 0, 0.9, 0.9, 0.9, P.wood, { ...W, ry: 0.1 }); g.box(0.5, 0.35, 0.2, 0.65, 0.7, 0.7, shade(P.wood, 0.85), { ...W, ry: -0.3 }); g.box(-0.1, 1.12, -0.05, 0.7, 0.45, 0.6, shade(P.wood, 1.1), { ...W, ry: 0.5 }); for (const y of [0.2, 0.7]) g.box(-0.3, y, 0.46, 0.92, 0.1, 0.05, shade(P.wood, 0.7), { ...W, ry: 0.1 }); void r; },
  paletten: (g, _p, P, r) => { for (let y = 0; y < 5; y++) { g.push(r.range(-0.05, 0.05), y * 0.16, 0, r.range(-0.12, 0.12)); for (let i = 0; i < 5; i++) g.box(-0.5 + i * 0.25, 0.13, 0, 0.18, 0.03, 1.2, P.wood, W); for (const z of [-0.5, 0, 0.5]) g.box(0, 0.06, z, 1.2, 0.09, 0.1, shade(P.wood, 0.7), W); g.pop(); } },
  rohre: (g, _p, P) => { for (const [x, y] of [[-0.55, 0.3], [0, 0.3], [0.55, 0.3], [-0.28, 0.78], [0.28, 0.78]]) { g.push(x, y, -2.2, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, 0.27, 0.27, 4.4, 9, P.metal, { ...M, open: true }); g.pop(); g.box(x, y, 0, 0.3, 0.3, 4.2, DARK, M); } },
  schutt: (g, _p, P, r) => rubble(g, 1.35, 0.7, 12, P, r),
  schutthaufen: (g, _p, P, r) => { rubble(g, 2.5, 1.9, 26, P, r); g.box(r.range(-1, 1), 1.4, 0.3, 2.2, 0.22, 1.4, P.concrete, { rx: 0.5, rz: 0.4, ry: r.range(0, 3) }); },
  fels: (g, _p, P, r) => { const c = mixC(P.concrete, P.rubble, 0.6); g.ball(0, 0.4, 0, 1.25, 1.3, 1.15, c, { lump: 0.3, seg: 10 }); g.ball(0.75, 0.1, 0.55, 0.62, 0.62, 0.55, shade(c, 0.92), { lump: 0.35, seg: 8 }); g.ball(-0.8, 0.05, 0.6, 0.4, 0.36, 0.42, shade(c, 1.05), { lump: 0.35, seg: 7 }); weeds(g, 1.3, 7, P, r, 0.5); },
  brocken: (g, _p, P, r) => { g.ball(0, 0.2, 0, 0.65, 0.55, 0.6, mixC(P.concrete, P.rubble, 0.7), { lump: 0.38, seg: 8 }); g.ball(0.6, 0.02, 0.2, 0.25, 0.2, 0.22, P.rubble, { lump: 0.35, seg: 6 }); weeds(g, 0.65, 3, P, r, 0.38); },
  baum: (g, _p, P, r) => { roots(g, 0.4, P.bark, r); branch(g, 0, -0.2, 0, 2.5, 0.42, r.range(0, 6), 0.06, 2, P.bark, r, (x, y, z) => { twigs(g, x, y - 0.3, z, 1.3, shade(P.bark, 0.9), r, 1); if (r.chance(0.88)) g.fol.crown(x, y + 0.25, z, 1.1, 10, shade(r.chance(0.2) ? P.leaf2 : P.leaf, r.range(1.0, 1.45)), r, 0.62); }); },
  birke: (g, _p, P, r) => { const c: Col = 0x8f8d84; branch(g, 0, -0.2, 0, 3, 0.22, r.range(0, 6), 0.05, 2, c, r, (x, y, z) => { twigs(g, x, y - 0.3, z, 1.2, 0x4a4038, r, 1); g.fol.crown(x, y + 0.05, z, 0.8, 8, shade(P.leaf2, r.range(1.0, 1.5)), r, 0.5, 1.1); }); for (let i = 0; i < 11; i++) { const a = r.range(0, TAU); g.box(Math.sin(a) * 0.08, 0.3 + i * 0.22, Math.cos(a) * 0.08, 0.1, r.range(0.02, 0.06), 0.045, 0x23211f, { ...W, ry: a }); } },
  totbaum: (g, _p, P, r) => { const c = shade(P.bark, 1.15); roots(g, 0.36, c, r); branch(g, 0, -0.2, 0, 2.1, 0.36, r.range(0, 6), 0.12, 3, c, r, (x, y, z) => { if (r.chance(0.75)) twigs(g, x, y, z, r.range(0.8, 1.3), shade(P.bark, 1.1), r, 2); }); },
  stumpf: (g, _p, P, r) => { roots(g, 0.55, P.bark, r); g.cyl(0, -0.2, 0, 0.46, 0.36, 0.75, 9, P.bark, { ...W, top: 0x8a7556 }); g.cyl(0, 0.55, 0, 0.2, 0.2, 0.01, 9, 0x6a5638, W); weeds(g, 0.6, 3, P, r, 0.45); },
  stamm: (g, _p, P, r) => { g.push(0, 0.32, -2.2, 0, 1, Math.PI / 2); g.cyl(0, 0, 0, 0.38, 0.28, 4.4, 10, P.bark, { ...W, top: 0x8a7556 }); g.pop(); for (let i = 0; i < 4; i++) { const z = r.range(-1.4, 1.8), s = r.chance(0.5) ? 1 : -1; g.limb([0, 0.4, z], [s * r.range(0.5, 0.9), r.range(0.7, 1.2), z + 0.4], 0.07, 0.03, 5, P.bark, W); } twigs(g, 0, 0.35, 2.1, 1, P.bark, r, 2); for (let i = 0; i < 5; i++) { const s = r.chance(0.5) ? 1 : -1; g.fol.tuft(s * 0.45, -0.05, r.range(-2, 2), 0.7, 0.5, shade(P.leaf, 1.3), r, r.pick([TUFT, FERN]), 2); } },
  laterne: (g, _p, P) => { g.cyl(0, 0, 0, 0.12, 0.07, 5.6, 6, P.metal, M); g.bar([0, 5.5, 0], [0, 5.75, 1.1], 0.07, P.metal, M); g.box(0, 5.7, 1.25, 0.26, 0.12, 0.55, P.metal, M); },
  zaun: (g, _p, P, r) => { for (const x of [-1.5, 1.5]) g.bar([x, -0.3, 0], [x, 2.1, 0], 0.07, P.metal, M); for (let i = 0; i <= 10; i++) { const x = -1.5 + i * 0.3; g.bar([x, 0.1, 0], [x + 0.3 * (i < 10 ? 1 : 0), 1.95, 0], 0.018, 0x6b6c68, M); g.bar([x, 0.1, 0], [x - 0.3 * (i > 0 ? 1 : 0), 1.95, 0], 0.018, 0x6b6c68, M); } g.bar([-1.5, 2, 0], [1.5, 2 - r.next() * 0.2, 0], 0.03, 0x6b6c68, M); },
  mauer: (g, _p, P, r) => { for (let i = 0; i < 5; i++) g.box(-1.2 + i * 0.6, 0.35 + r.range(0, 0.18), 0, 0.6, 1.0 + r.range(-0.2, 0.35), 0.32, P.wall[0], { jit: 0.12, k: BRICK }); weeds(g, 1, 4, P, r, 0.45); },
  schild: (g, _p, P) => { g.cyl(0, 0, 0, 0.05, 0.05, 2.4, 5, P.metal, M); g.box(0, 2.1, 0.05, 0.9, 0.6, 0.04, 0xa88a2e, { m: CLOTH }); },
  grab: (g, _p, P, r) => { g.box(0, 0.4, 0, 0.7, 0.9, 0.16, P.concrete, { rz: r.range(-0.12, 0.12), rx: r.range(-0.15, 0.1), taper: 0.85 }); g.box(0, 0.05, 0.8, 0.8, 0.12, 1.5, shade(P.rubble, 0.8)); },
  tank: (g, _p, P) => { g.cyl(0, -0.3, 0, 2.8, 2.8, 5, 16, P.metal, M); g.cyl(0, 4.7, 0, 2.8, 0.4, 0.7, 16, shade(P.metal, 0.9), M); for (const y of [0.9, 2.6, 4.3]) g.cyl(0, y, 0, 2.86, 2.86, 0.1, 16, shade(P.metal, 0.7), { ...M, open: true }); for (let i = 0; i < 9; i++) g.bar([2.7, 0.4 + i * 0.5, -0.25], [2.95, 0.4 + i * 0.5, 0.25], 0.04, DARK, M); },
  silo: (g, _p, P, r) => { g.cyl(0, -0.5, 0, 3.8, 3.8, 15, 18, P.concrete); g.cyl(0, 14.5, 0, 3.8, 1, 1.8, 18, P.metal, M); for (let y = 2; y < 14; y += 3) g.cyl(0, y, 0, 3.88, 3.88, 0.16, 18, shade(P.concrete, 0.75), { open: true }); g.box(3.9, 7, 0, 0.5, 14, 0.6, P.metal, M); void r; },
  schornstein: (g, _p, P) => { for (let i = 0; i < 10; i++) g.cyl(0, i * 4 - 0.5, 0, 2.2 - i * 0.12, 2.1 - i * 0.12, 4, 12, i > 7 && i % 2 ? 0x7a3324 : mixC(0x6d4334, P.concrete, 0.3), { open: true, k: BRICK }); },
  trafo: (g, _p, P) => { g.box(0, 1.2, 0, 2, 2, 2.4, 0x5b665f, M); for (const s of [-1, 1]) for (let i = 0; i < 8; i++) g.box(s * 1.2, 1.15, -1 + i * 0.29, 0.4, 1.6, 0.08, 0x4c5751, M); for (const z of [-0.7, 0, 0.7]) { for (let k = 0; k < 4; k++) g.cyl(0, 2.2 + k * 0.2, z, 0.17, 0.12, 0.14, 7, 0x7a4a36, { m: CLOTH }); g.bar([0, 3, z], [0, 4.4, z * 1.6], 0.03, 0x8c5a34, M); } g.box(0, 0.1, 0, 2.8, 0.3, 3.4, P.concrete); },
  mast: (g, p, P) => { const H = 26, n = 9, lean = p.c || 0.03; const at = (k: number, sx: number, sz: number): [number, number, number] => { const w = 1.75 * (1 - k * 0.85); return [sx * w + k * H * lean, k * H - 0.5, sz * w]; }; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.bar(at(0, a, b), at(1, a, b), 0.18, P.metal, M); const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = C[k], b = C[(k + 1) % 4]; g.bar(at(i / n, a[0], a[1]), at((i + 1) / n, b[0], b[1]), 0.09, P.metal, M); g.bar(at((i + 1) / n, a[0], a[1]), at((i + 1) / n, b[0], b[1]), 0.07, P.metal, M); } for (const y of [0.78, 0.95]) { const q = at(y, 0, 0); g.bar([q[0] - 5, q[1], 0], [q[0] + 5, q[1] + (y > 0.9 ? -0.5 : 0), 0], 0.16, P.metal, M); g.bar([q[0] - 5, q[1], 0], [q[0], q[1] + 1.2, 0], 0.09, P.metal, M); g.bar([q[0] + 5, q[1], 0], [q[0], q[1] + 1.2, 0], 0.09, P.metal, M); } g.bar([4.6, 20, 0], [9, 0, 3], 0.03, DARK, M); },
  spielplatz: (g, _p, P) => { g.bar([-2, 2.4, 0], [2, 2.4, 0], 0.1, 0x9a3b26, M); for (const s of [-1, 1]) { g.bar([s * 2, 2.4, 0], [s * 2, 0, 0.9], 0.1, 0x9a3b26, M); g.bar([s * 2, 2.4, 0], [s * 2, 0, -0.9], 0.1, 0x9a3b26, M); } for (const x of [-0.8, 0.7]) { const t = x > 0 ? 0.35 : 0; g.bar([x - 0.2, 2.35, 0], [x - 0.2, 0.6, t], 0.025, DARK, M); g.bar([x + 0.2, 2.35, 0], [x + 0.2, 0.6 + t, t], 0.025, DARK, M); g.box(x, 0.58 + t / 2, t, 0.5, 0.05, 0.22, P.wood, { ...W, rz: t * 0.6 }); } },
  boot: (g, p, P, r) => { const c = r.pick<Col>([0x3a5a68, 0x7a3b2a, 0x8f8a78, 0x46543c]); g.push(0, 0, 0, 0, 1, 0, p.seed % 2 ? 0.22 : -0.26); g.box(0, 0.65, -0.5, 2.1, 1.1, 4.4, c, { ...W, ao: 0.6, taper: 1.2, taperZ: 1.04 }); g.box(0, 0.75, 2.3, 1.25, 1.1, 1.5, c, { ...W, taper: 1.25, taperZ: 1.5 }); g.box(0, 1.22, -0.4, 2.0, 0.06, 4, shade(P.wood, 0.8), W); g.box(0, 1.75, -1.3, 1.3, 1.1, 1.3, 0x9b978a, { ...W, taper: 0.92 }); g.box(0, 1.9, -0.63, 1.0, 0.45, 0.04, GLASS, { m: METAL, k: PANE }); g.bar([0, 1.2, 0.8], [0, 4.2, 0.6], 0.1, P.wood, W); g.bar([0, 3.9, 0.6], [0, 1.9, 2.8], 0.025, DARK, M); g.pop(); },
  boje: (g) => { g.push(0, 0.2, 0, 0, 1, 0.35, 0.2); g.cyl(0, -0.3, 0, 0.8, 0.8, 0.6, 10, 0x8c3a26, M); g.cyl(0, 0.3, 0, 0.55, 0.16, 1.4, 8, 0x8c3a26, M); g.ball(0, 1.8, 0, 0.16, 0.16, 0.16, 0xb8a34e, { m: METAL }); g.pop(); },
  anker: (g) => { g.push(0, 0.2, 0, 0, 1, -0.5); g.bar([0, 0, 0], [0, 2, 0], 0.18, 0x5b3a28, M); g.bar([-0.9, 0.5, 0], [0, 0, 0], 0.2, 0x5b3a28, M); g.bar([0.9, 0.5, 0], [0, 0, 0], 0.2, 0x5b3a28, M); g.bar([-0.5, 1.7, 0], [0.5, 1.7, 0], 0.12, 0x5b3a28, M); g.pop(); },
  zelt: (g, _p, P, r) => { const c = r.pick<Col>([0x7d8458, 0x96683f, 0x6a7c86]); weeds(g, 1.6, 5, P, r, 0.45); for (const s of [-1, 1]) { g.bar([0, 1.5, 1.4], [s * 0.5, 0, 2.3], 0.02, 0x9a968a, { m: CLOTH }); g.bar([s * 0.02, -0.2, s * 1.42], [s * 0.02, 1.6, s * 1.42], 0.05, P.wood, W); for (const z of [-0.5, 0.5]) g.bar([s * 1.31, 0.02, z], [s * 0.02, 1.49, z], 0.035, shade(c, 0.6), { m: CLOTH }); g.box(s * 0.82, 0.62, r.range(-0.9, 0.9), 0.03, 0.42, 0.4, shade(c, 1.35), { m: CLOTH, rz: s * 0.72 }); } const q = (s: number) => g.quad([s * 1.3, 0, -1.5], [s * 1.3, 0, 1.5], [0, 1.5, 1.4], [0, 1.42, -1.5], shade(c, s > 0 ? 1 : 0.75), CLOTH); q(1); g.quad([-1.3, 0, 1.5], [-1.3, 0, -1.5], [0, 1.42, -1.5], [0, 1.5, 1.4], shade(c, 0.75), CLOTH); g.quad([-1.3, 0, -1.45], [1.3, 0, -1.45], [0, 1.4, -1.45], [0, 1.4, -1.45], shade(c, 0.6), CLOTH); g.box(-0.3, 0.1, 0, 0.7, 0.18, 1.9, 0x3a4552, { m: CLOTH }); },
  feuerstelle: (g, _p, P) => { for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.ball(Math.sin(a) * 0.55, 0.08, Math.cos(a) * 0.55, 0.17, 0.14, 0.17, P.concrete, { seg: 5, lump: 0.3 }); } for (let i = 0; i < 4; i++) { const a = i * 0.8; g.bar([Math.sin(a) * 0.4, 0.05, Math.cos(a) * 0.4], [-Math.sin(a) * 0.1, 0.35, -Math.cos(a) * 0.1], 0.09, 0x1c1613, W); } g.ball(0, 0.1, 0, 0.3, 0.08, 0.3, 0xff6a1e, { m: GLOW, k: 2.2, seg: 6 }); },
  bank: (g, _p, P) => { for (const s of [-1, 1]) g.box(s * 0.7, 0.22, 0, 0.12, 0.44, 0.5, P.concrete); for (const z of [-0.15, 0.05, 0.25]) g.box(0, 0.47, z, 1.8, 0.05, 0.15, P.wood, W); for (const y of [0.65, 0.82]) g.box(0, y, -0.28, 1.8, 0.12, 0.05, P.wood, W); },
  haltestelle: (g, _p, P) => { for (const x of [-1.7, 1.7]) for (const z of [-0.7, 0.6]) g.bar([x, 0, z], [x, 2.4, z], 0.08, P.metal, M); g.box(0, 2.45, 0, 3.8, 0.1, 1.7, shade(P.metal, 0.9), { ...M, rx: 0.05 }); g.box(0, 1.2, -0.72, 3.3, 1.6, 0.03, 0x3a4a4c, { m: METAL }); g.box(0, 0.45, -0.4, 2.4, 0.06, 0.4, P.wood, W); g.box(1.72, 1.4, 0, 0.05, 1.2, 0.9, 0x7a7a6a, { m: CLOTH }); },
  band: (g, p, P) => { const L = p.a, H = p.b; const n = Math.max(1, Math.round(L / 9)); g.truss([0, H, -L / 2], [0, H + 0.6, L / 2], 2, 1.3, Math.round(L / 2), 0.13, P.metal); g.box(0, H + 0.75, 0, 1.7, 0.1, L, 0x1d1b19, { m: CLOTH }); for (let i = 0; i <= n; i++) { const z = -L / 2 + (L * i) / n; for (const s of [-1, 1]) g.bar([s * 1.2, -7, z], [s * 0.9, H - 0.6, z], 0.24, P.metal, M); g.bar([-1.2, H * 0.3, z], [1, H * 0.85, z], 0.1, P.metal, M); g.bar([1.2, H * 0.3, z], [-1, H * 0.85, z], 0.1, P.metal, M); } for (let i = 0; i < L / 5; i++) if (i % 3) g.box(0, H + 1.7, -L / 2 + i * 5 + 2, 2.4, 0.06, 4.6, 0x5c4a3c, { ...M, rz: (i % 2) * 0.12 }); },
  portalkran: (g, _p, P) => {
    const c: Col = 0x7c4a2c;
    for (const x of [-7, 7]) for (const z of [-5, 5]) { g.box(x, 0.6, z, 1.4, 1.4, 2.2, DARK, M); g.bar([x, 0, z], [x * 0.86, 23, z * 0.75], 1.1, c, M); }
    for (const z of [-1, 1]) { g.bar([-7, 7, z * 5], [7, 7, z * 5], 0.7, c, M); g.bar([-6.6, 8, z * 4.8], [6.2, 21, z * 4], 0.4, c, M); }
    for (const x of [-1, 1]) { g.bar([x * 6.6, 9, -4.6], [x * 6.2, 9, 4.6], 0.6, c, M); g.bar([x * 6.6, 10, -4.6], [x * 6.2, 21, 4], 0.35, c, M); }
    g.box(0, 23.5, 0, 13.5, 1.6, 9.5, shade(c, 0.85), M); g.truss([0, 25.4, -20], [0, 25.4, 44], 3, 2.4, 20, 0.28, c); g.box(0, 26.5, -14, 4.4, 4, 6, 0x5a5f5c, M);
    g.bar([0, 25, 0], [0, 38, 2], 0.7, c, M); g.bar([0, 38, 2], [0, 26, 40], 0.16, DARK, M); g.bar([0, 38, 2], [0, 26, 24], 0.16, DARK, M); g.bar([0, 38, 2], [0, 26, -18], 0.16, DARK, M);
    for (const x of [-1, 1]) g.bar([x, 25, 19], [x * 0.8, 7, 19.3], 0.06, DARK, M); g.box(0, 6.6, 19.3, 2.6, 0.5, 5.6, 0xa07a28, M);
  },
  bagger: (g, _p, P) => {
    const c: Col = 0x6b5236, y: Col = 0x8a6a26, d: Col = 0x3a3631;
    for (const [x, z, l] of [[-5.5, -3, 12], [5.5, -3, 12], [0, 7.5, 8.8]] as const) { g.box(x, 1.3, z, 3.4, 2.6, l, d, { ...M, taperZ: 0.86 }); for (let i = 0; i < l / 0.9; i++) for (const s of [-1, 1]) g.box(x + s * 1.75, 1.3, z - l / 2 + 0.5 + i * 0.9, 0.14, 2.5, 0.5, 0x25221f, M); g.box(x, 2.9, z, 2.2, 0.8, l * 0.5, c, M); }
    g.box(0, 4.2, 0, 13, 1.5, 9, c, M); g.cyl(0, 4.8, 0, 4.4, 4, 1.4, 20, d, M); g.box(0, 7.2, -1, 7, 2.6, 8, y, M);
    g.box(4, 9.4, 1.4, 2.6, 2.4, 3.2, 0x6e6a5e, M); g.box(4, 9.7, 3.05, 2.2, 1.1, 0.06, GLASS, { m: METAL, k: PANE });
    for (const s of [-1, 1]) { g.bar([s * 3, 8, -1], [s * 1.4, 26, -6], 0.75, c, M); g.bar([s * 3, 8, 3], [s * 1.4, 26, -6], 0.5, c, M); }
    for (let i = 0; i < 6; i++) g.bar([-2.8 + i * 0.27, 10 + i * 2.7, -1.6 - i * 0.7], [2.8 - i * 0.27, 10 + i * 2.7, -1.6 - i * 0.7], 0.3, c, M);
    g.truss([0, 8.5, 3], [0, 7.2, 33], 3.2, 3, 12, 0.36, c); g.box(0, 8.2, 18, 1.8, 0.16, 28, 0x1d1b19, { m: CLOTH });
    g.truss([0, 9, -4], [0, 13, -30], 3, 2.6, 10, 0.34, c); g.box(0, 11.5, -29, 7, 4.4, 5, d, M);
    for (const s of [-1, 1]) { g.bar([s * 1.4, 26, -6], [s * 1.5, 9, 31], 0.13, DARK, M); g.bar([s * 1.4, 26, -6], [s * 1.5, 9.8, 18], 0.13, DARK, M); g.bar([s * 1.4, 26, -6], [s * 1.5, 14.5, -28], 0.13, DARK, M); }
    g.truss([-3, 9, 0], [-28, 12, -8], 2.2, 2, 10, 0.24, c); 
    void P;
  },
  frachter: (g, _p, P, r) => {
    const c: Col = 0x5b2f24, top: Col = 0x2c4048; const HULL = 8;
    const plate = (x: number, z0: number, z1: number) => { const n = Math.max(1, Math.round((z1 - z0) / 3)); for (let i = 0; i < n; i++) { const a = z0 + ((z1 - z0) * i) / n, L = (z1 - z0) / n, q = Math.sign(x); g.box(x, 2, a + L / 2, 0.5, 5, L * 1.01, c, { ...M, jit: 0.12 }); g.box(x + q * 0.1, 6.1, a + L / 2, 0.5, 3.6, L * 1.01, top, { ...M, jit: 0.1 }); g.box(x - q * 0.35, 4, a + 0.1, 0.3, HULL, 0.16, shade(c, 0.6), M); } };
    plate(-6.6, -32, -16); plate(6.6, -32, -16); plate(6.6, -12.5, 7.5); plate(-6.6, -7.5, 12.5); plate(6.6, 12, 30); plate(-6.6, 16, 26);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const t = i / 4, u = (i + 1) / 4; g.bar([s * 6.6 * (1 - t * 0.96), 3.6, 29.5 + t * 9], [s * 6.6 * (1 - u * 0.96), 3.6, 29.5 + u * 9], 0.5, i % 2 ? c : shade(c, 0.9), M, 9); }
    g.box(0, 4, -32, 13.4, 9, 0.5, c, M);
    for (const [x, z] of [[-2.2, -10], [2.4, 12], [3.4, -27]] as const) g.box(x, 3, z, x > 3 ? 5.2 : 8.3, 6, 0.3, 0x4a3a30, M);
    for (let i = 0; i < 10; i++) { const z = -28 + i * 6; if (i === 4 || i === 7) continue; g.box(0, 8.1, z, 13, 0.3, i % 3 ? 1.1 : 3.4, 0x4a4038, { ...M, rz: r.range(-0.03, 0.03) }); }
    g.box(0, 11, -27, 12, 6, 7, 0x8d897c, M); g.box(0, 13.2, -23.4, 11, 1.2, 0.1, GLASS, { m: METAL, k: PANE }); g.box(0, 15.2, -28, 9, 2.6, 5, 0x8d897c, M); g.cyl(0, 16, -29.5, 1.6, 1.4, 5, 10, 0x8c3a26, M);
    for (const z of [-4, 17]) { g.bar([0, 8, z], [0, 21, z], 0.7, 0x8a6a26, M); g.bar([0, 10, z], [2, 19, z + 11], 0.35, 0x8a6a26, M); g.bar([0, 21, z], [2, 19, z + 11], 0.06, DARK, M); }
    for (const [x, y, z] of [[8.2, 0.7, -14], [-8.4, 0.6, 14], [8, 0.5, 9.6]] as const) g.box(x, y, z, 0.3, 3, 2.6, c, { ...M, rx: 0.4, rz: 1.1, ry: r.range(0, 1) }); void P;
  },
  leuchtturm: (g, _p, P) => { for (let i = 0; i < 6; i++) g.cyl(0, i * 4 - 0.5, 0, 3 - i * 0.22, 2.8 - i * 0.22, 4, 14, i % 2 ? 0x8c3a26 : 0xa8a493); g.cyl(0, 23.4, 0, 2.6, 2.6, 0.4, 14, P.metal, M); g.cyl(0, 23.8, 0, 1.3, 1.3, 2, 10, 0xffe0a0, { m: GLOW, k: 1.5 }); g.cyl(0, 25.8, 0, 1.7, 0.2, 1.3, 10, 0x8c3a26, M); g.box(0, 1.1, 2.9, 1.3, 2.4, 0.3, 0x3a2f26, W); },
  schuessel: (g, _p, P) => {
    g.cyl(0, -1, 0, 4.8, 4.2, 6, 14, P.concrete); g.cyl(0, 5, 0, 3.4, 3, 4, 14, shade(P.concrete, 0.9)); for (const s of [-1, 1]) { g.bar([s * 7, -1, 3], [s * 4.6, 13, 0], 0.8, P.metal, M); g.bar([s * 7, 0, 3], [s * 3, 9, -1], 0.4, P.metal, M); }
    g.push(0, 14, 0, 0, 1, 0.85); const R = 18, n = 24, rings = 6; const f = (q: number) => (q * q) / 26;
    for (let k = 0; k < rings; k++) for (let i = 0; i < n; i++) { if ((k > 3 && (i * 7 + k * 5) % 11 < 2) || (k === 5 && (i === 4 || i === 5 || i === 6))) continue; const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, u = (R * k) / rings + 0.6, v = (R * (k + 1)) / rings + 0.6; const V = (t: number, q: number) => [Math.sin(t) * q, f(q), Math.cos(t) * q]; g.quad(V(a, u), V(b, u), V(b, v), V(a, v), shade(0x8f9088, 0.75 + ((i * 13 + k) % 5) * 0.07), METAL); }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.bar([Math.sin(a) * 2, -0.4, Math.cos(a) * 2], [Math.sin(a) * R, f(R) - 0.4, Math.cos(a) * R], 0.22, P.metal, M); }
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; g.bar([Math.sin(a) * 11, f(11), Math.cos(a) * 11], [0, 15, 0], 0.25, P.metal, M); } g.box(0, 15, 0, 2, 2.4, 2, 0x6a6a62, M); g.pop();
  },
  wrackriese: (g, _p, _P, r) => {
    const c: Col = 0x4a4e4c, d: Col = 0x24272a;
    g.push(0, 3.2, 0, 0.3, 1, 0.25, 0.3); g.ball(0, 0, 0, 4.6, 3.1, 5.2, c, { m: METAL, seg: 11, lump: 0.08 }); g.cyl(0, 1.8, 0.6, 3, 2, 1.6, 12, d, M); g.box(0, -0.4, 4.4, 3.2, 1.7, 1.6, d, M); g.ball(0, -0.4, 5.1, 0.9, 0.7, 0.5, 0x0d0f10, { m: METAL }); g.box(2.6, 1.6, 1, 2, 0.2, 3, c, { ...M, rz: 0.6 }); g.pop();
    const leg = (x: number, z: number, a: number, L: number) => { g.push(x, 0.9, z, a); g.box(0, 0, 0, 1.3, 1.5, L, c, M); g.cyl(0, -0.8, L / 2, 1.1, 1.1, 1.7, 9, d, M); g.box(0, 0.1, L * 0.5 + 3, 0.9, 1, 5, d, M); g.pop(); };
    leg(9, 2, 1.75, 9); leg(-7.5, 5.5, -0.85, 9); leg(-5, -9.5, -2.8, 9);
    for (let i = 0; i < 16; i++) { const a = r.range(0, TAU), q = r.range(4, 10); g.box(Math.sin(a) * q, 0.15, Math.cos(a) * q, r.range(0.4, 1.8), 0.14, r.range(0.4, 1.3), r.chance(0.5) ? c : d, { ...M, ry: r.range(0, 3), rx: r.range(-0.4, 0.4) }); }
  },
  kuehlturm: (g, _p, P) => {
    const n = 30, R = (y: number) => 15 - 5.2 * Math.sin(Math.min(1, y / 26) * 1.9), lv = [0, 5, 10, 16, 22, 28, 34];
    for (let k = 0; k < lv.length - 1; k++) for (let i = 0; i < n; i++) {
      if (k === 0 && (i === 2 || i === 3 || i === 17 || i === 18 || i === 10)) { if (i !== 10) { /* gap to walk through */ } continue; }
      if (k === 1 && (i === 2 || i === 17)) continue; if (k === 5 && i > 11 && i < 19) continue; if (k === 4 && i > 13 && i < 17) continue;
      const a = ((i - 0.5) / n) * TAU, b = ((i + 0.5) / n) * TAU, y0 = lv[k] - (k ? 0 : 1.5), y1 = lv[k + 1], r0 = R(lv[k]), r1 = R(y1), c = shade(P.concrete, 0.78 + ((i * 7 + k * 3) % 6) * 0.05);
      const V = (t: number, q: number, y: number) => [Math.sin(t) * q, y, Math.cos(t) * q];
      g.quad(V(a, r0 + 0.3, y0), V(b, r0 + 0.3, y0), V(b, r1 + 0.3, y1), V(a, r1 + 0.3, y1), shade(c, 0.9), STONE, 1, c); g.quad(V(b, r0 - 0.4, y0), V(a, r0 - 0.4, y0), V(a, r1 - 0.4, y1), V(b, r1 - 0.4, y1), shade(c, 0.6), STONE, 1, shade(c, 0.75));
    }
  },
  regal: (g, _p, P, r) => { for (const x of [-1, 1]) for (const z of [-0.25, 0.25]) g.bar([x * 0.95, 0, z], [x * 0.95, 1.9, z], 0.06, P.metal, M); for (const y of [0.3, 0.85, 1.4, 1.88]) { g.box(0, y, 0, 1.95, 0.05, 0.55, P.metal, M); if (y < 1.8) for (let i = 0; i < 4; i++) if (r.chance(0.6)) g.box(-0.7 + i * 0.45, y + 0.17, 0, r.range(0.2, 0.36), r.range(0.2, 0.32), 0.36, r.pick<Col>([0x6d5a40, 0x4c5a58, 0x7a3b2a, 0x8a8470]), { m: CLOTH }); } },
  tisch: (g, _p, P, r) => { g.box(0, 0.74, 0, 1.6, 0.07, 0.85, P.wood, W); for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(x * 0.7, 0.35, z * 0.34, 0.08, 0.72, 0.08, shade(P.wood, 0.75), W); g.box(0.3, 0.83, 0.1, 0.3, 0.12, 0.22, 0x8a8470, { m: CLOTH, ry: 0.4 }); g.push(r.range(-0.4, 0.4), 0, 0.85, r.range(0, 3)); g.box(0, 0.45, 0, 0.42, 0.05, 0.42, shade(P.wood, 0.8), W); g.box(0, 0.75, -0.2, 0.42, 0.55, 0.05, shade(P.wood, 0.8), W); for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) g.box(x, 0.22, z, 0.05, 0.44, 0.05, shade(P.wood, 0.7), W); g.pop(); },
  bett: (g, _p, P, r) => { g.box(0, 0.25, 0, 1.05, 0.12, 2, P.metal, M); g.box(0, 0.4, 0, 1, 0.2, 1.9, 0x7d7a6c, { m: CLOTH }); g.box(0.05, 0.53, 0.3, 1.02, 0.08, 1.2, r.pick<Col>([0x5a3b36, 0x3e4d52, 0x5c5a3c]), { m: CLOTH, ry: 0.08 }); g.box(0, 0.55, -0.7, 0.6, 0.12, 0.36, 0x9a968a, { m: CLOTH }); for (const z of [-1, 1]) g.box(0, 0.45, z, 1.05, 0.7, 0.05, P.metal, M); },
  sofa: (g, _p, _P, r) => { const c = r.pick<Col>([0x5a4a30, 0x4a3b42, 0x3f4a3a]); g.box(0, 0.28, 0, 1.9, 0.4, 0.85, c, { m: CLOTH }); g.box(0, 0.62, -0.34, 1.9, 0.55, 0.22, shade(c, 0.9), { m: CLOTH }); for (const s of [-1, 1]) g.box(s * 0.88, 0.45, 0.03, 0.2, 0.4, 0.85, shade(c, 0.9), { m: CLOTH }); },
  ofen: (g, _p, P) => { g.box(0, 0.5, 0, 0.75, 1, 0.75, 0x35322e, M); g.box(0, 0.45, 0.39, 0.4, 0.3, 0.04, 0x1c1a18, M); g.cyl(0.15, 1, -0.2, 0.09, 0.09, 1.9, 7, P.metal, M); },
  maschine: (g, _p, P, r) => { g.box(0, 0.5, 0, 2.1, 1, 2.5, 0x46504a, M); g.box(-0.3, 1.35, -0.3, 1.3, 0.9, 1.5, 0x3d4742, M); g.push(1.06, 1.1, 0.4, 0, 1, 0, Math.PI / 2); g.cyl(0, -0.1, 0, 0.55, 0.55, 0.2, 12, 0x2a2724, M); g.pop(); g.cyl(-0.6, 1.8, -0.6, 0.14, 0.14, 1.2, 7, P.metal, M); g.box(0.4, 1.1, 1.26, 0.7, 0.4, 0.06, 0x8a7a3c, M); void r; },
  kirchenbank: (g, _p, P) => { g.box(0, 0.42, 0.05, 2.6, 0.06, 0.42, P.wood, W); g.box(0, 0.65, -0.2, 2.6, 0.5, 0.05, P.wood, W); for (const x of [-1.25, 1.25]) g.box(x, 0.4, 0, 0.07, 0.82, 0.5, shade(P.wood, 0.8), W); },
};

/** Things one can search. `open` shows the searched state. */
export function buildBox(g: Geo, type: LootType, open: boolean, P: Pal, owner?: string) {
  const g1: Col = 0x4d5a3e, m1: Col = 0x59625f;
  switch (type) {
    case 'kiste': g.box(0, 0.27, 0, 1.1, 0.54, 0.75, P.wood, W); for (const x of [-0.45, 0.45]) g.box(x, 0.28, 0, 0.1, 0.58, 0.79, 0x4a4640, M); if (open) { g.box(0, 0.55, 0, 1, 0.02, 0.66, DARK, W); g.box(0, 0.85, -0.45, 1.1, 0.06, 0.75, P.wood, { ...W, rx: 1.3 }); } else g.box(0, 0.58, 0, 1.12, 0.08, 0.78, shade(P.wood, 1.1), W); break;
    case 'waffen': g.box(0, 0.22, 0, 1.6, 0.44, 0.62, g1, M); for (const x of [-0.6, 0.6]) g.box(x, 0.24, 0.32, 0.12, 0.2, 0.04, 0x8b8a84, M); if (open) { g.box(0, 0.45, 0, 1.5, 0.02, 0.54, DARK, M); g.box(0, 0.75, -0.36, 1.6, 0.05, 0.62, g1, { ...M, rx: 1.25 }); } else g.box(0, 0.48, 0, 1.62, 0.08, 0.64, shade(g1, 1.15), M); g.box(0, 0.3, 0.315, 0.5, 0.14, 0.02, 0xb9b29a, { m: CLOTH }); break;
    case 'spind': g.box(0, 0.92, -0.04, 0.7, 1.84, 0.5, m1, M); if (open) { g.box(0, 0.95, 0.22, 0.58, 1.7, 0.01, DARK, M); g.box(-0.5, 0.95, 0.45, 0.62, 1.74, 0.03, m1, { ...M, ry: 1.1 }); } else { g.box(0, 0.95, 0.23, 0.6, 1.74, 0.03, shade(m1, 1.15), M); for (const y of [1.5, 1.58, 1.66]) g.box(0, y, 0.25, 0.3, 0.02, 0.01, DARK, M); } break;
    case 'schrank': g.box(0, 0.95, -0.03, 1.2, 1.9, 0.55, P.wood, W); if (open) { g.box(0, 0.95, 0.25, 1.06, 1.7, 0.01, DARK, W); g.box(-0.78, 0.95, 0.45, 0.58, 1.75, 0.04, P.wood, { ...W, ry: 0.9 }); g.box(0.8, 0.95, 0.42, 0.58, 1.75, 0.04, P.wood, { ...W, ry: -0.8 }); } else for (const s of [-1, 1]) { g.box(s * 0.3, 0.95, 0.27, 0.56, 1.75, 0.04, shade(P.wood, 1.12), W); g.box(s * 0.06, 0.95, 0.3, 0.04, 0.16, 0.03, 0x8b8a84, M); } break;
    case 'medi': g.box(0, 0.6, 0, 0.8, 1.2, 0.42, 0xa9aaa2, M); g.box(0, 0.75, 0.215, 0.36, 0.12, 0.02, 0x9a2f22, { m: CLOTH }); g.box(0, 0.75, 0.215, 0.12, 0.36, 0.02, 0x9a2f22, { m: CLOTH }); if (open) g.box(-0.55, 0.6, 0.4, 0.7, 1.1, 0.03, 0xa9aaa2, { ...M, ry: 0.9 }); break;
    case 'koffer': g.box(0, 0.17, 0, 0.8, 0.32, 0.5, 0x5e4230, { m: CLOTH }); if (open) { g.box(0, 0.33, 0, 0.72, 0.02, 0.42, DARK, { m: CLOTH }); g.box(0, 0.5, -0.32, 0.8, 0.06, 0.5, 0x5e4230, { m: CLOTH, rx: 1.3 }); } else g.box(0, 0.36, 0, 0.12, 0.06, 0.2, DARK, M); for (const x of [-0.25, 0.25]) g.box(x, 0.18, 0, 0.05, 0.34, 0.52, 0x3a2a20, { m: CLOTH }); break;
    case 'technik': g.box(0, 0.65, 0, 1, 1.3, 0.75, 0x4c5b5f, M); for (let i = 0; i < 4; i++) g.box(-0.2, 0.35 + i * 0.25, 0.38, 0.5, 0.12, 0.02, 0x23292b, M); g.box(0.3, 1.05, 0.385, 0.08, 0.08, 0.02, open ? 0x222222 : 0x63d2c0, { m: open ? METAL : GLOW, k: 1.6 }); if (open) g.box(0.7, 0.65, 0.6, 0.9, 1.2, 0.03, 0x4c5b5f, { ...M, ry: -1 }); break;
    case 'rucksack': g.box(0, 0.22, 0, 0.55, 0.42, 0.4, 0x5b5138, { m: CLOTH, taper: 0.8, rz: 0.15 }); g.box(0.05, 0.42, 0.05, 0.5, 0.12, 0.4, 0x453d2b, { m: CLOTH, rz: 0.15 }); g.box(0, 0.2, 0.24, 0.3, 0.2, 0.1, 0x6b6044, { m: CLOTH }); break;
    case 'wrack': if (owner === 'steiger' || owner === 'ober') break; for (let i = 0; i < 4; i++) g.box(Math.sin(i * 1.7) * 0.4, 0.12, Math.cos(i * 1.7) * 0.4, 0.5, 0.2, 0.35, i % 2 ? 0x3c4142 : 0x6b5530, { ...M, ry: i, rx: 0.3 }); break;
    case 'auto': break;
  }
}

/** Ruined building from the same wall list the simulation uses. */
/** The bucket wheel of the excavator, lying on its axle: it still turns now and then. */
export function buildWheel(g: Geo) {
  const y: Col = 0x8a6a26, d: Col = 0x3a3631;
  g.cyl(0, -1, 0, 5.6, 5.6, 2, 22, y, M); g.cyl(0, -1.25, 0, 2, 2, 2.5, 12, d, M);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; for (const q of [-1.04, 1.04]) g.bar([Math.sin(a) * 1.6, q, Math.cos(a) * 1.6], [Math.sin(a) * 5.2, q, Math.cos(a) * 5.2], 0.42, d, M); }
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; g.push(Math.sin(a) * 6.3, 0, Math.cos(a) * 6.3, a); g.box(0, 0, 0, 1.7, 2.5, 1.7, 0x57422c, { ...M, taperZ: 1 }); g.box(0.9, 0, 0.55, 0.35, 2.6, 0.5, d, M); g.pop(); }
}
/** A window pane on an upper floor, in world coordinates. */
export interface Pane { x: number; y: number; z: number; rot: number; w: number }
export function buildHouse(g: Geo, b: Bld, P: Pal, panes?: Pane[]) {
  const r = new Rng(b.seed), H = b.h, hw = b.w / 2, hd = b.d / 2;
  const wc = b.style === 'platte' ? shade(P.concrete, 1.05) : b.style === 'beton' ? shade(P.concrete, 0.95) : b.style === 'halle' || b.style === 'schuppen' ? P.metal : r.pick(P.wall), m = b.style === 'halle' || b.style === 'schuppen' ? METAL : STONE;
  const inner = mixC(wc, 0x8a8468, 0.45), sf = m !== STONE ? 1 : b.style === 'platte' || b.style === 'beton' ? PANELS : BRICK; // what shows under the plaster
  const fl: Col = b.style === 'halle' || b.style === 'beton' ? shade(P.concrete, 0.6) : shade(P.wood, 0.85);
  g.push(b.x, b.y, b.z, b.rot);
  g.box(0, -0.7, 0, b.w + 0.5, 1.5, b.d + 0.5, shade(P.concrete, 0.62), { top: fl, jit: 0.02 });
  // gaps between the boards, then stains and paper
  if (b.style !== 'halle' && b.style !== 'beton') for (let x = -hw + 0.5; x < hw - 0.3; x += 0.34) g.quad([x, 0.056, hd - 0.2], [x + 0.035, 0.056, hd - 0.2], [x + 0.035, 0.056, -hd + 0.2], [x, 0.056, -hd + 0.2], shade(fl, 0.4), WOOD);
  for (let i = 0; i < (b.w * b.d) / 5; i++) g.box(r.range(-hw + 0.7, hw - 0.7), 0.065, r.range(-hd + 0.7, hd - 0.7), r.range(0.15, 0.9), 0.02, r.range(0.1, 0.6), r.pick<Col>([shade(fl, 0.7), shade(fl, 1.3), P.rubble, 0x77736a]), { ry: r.range(0, 3), m: CLOTH });
  for (const w of b.walls) {
    const c = w.k === 'innen' ? inner : wc;
    if (w.k === 'schutt') { for (let i = 0; i < 6; i++) g.box(w.x + r.range(-1, 1) * w.hx * 1.0, w.y1 * 0.4, w.z + r.range(-1, 1) * w.hz, r.range(0.3, 0.7), w.y1 * r.range(0.8, 1.6), r.range(0.3, 0.6), shade(wc, r.range(0.7, 1)), { ry: r.range(0, 3), rx: r.range(-0.3, 0.3) }); continue; }
    // walls broken off at uneven height
    const L = Math.max(w.hx, w.hz) * 2, full = w.y1 >= H - 0.01, n = !full && w.y0 === 0 && w.y1 > 1.2 && L > 1 ? 4 : 1;
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n - 0.5, y1 = n > 1 ? w.y1 * r.range(0.75, 1.05) : w.y1; g.box(w.x + (w.hx > w.hz ? f * L : 0), (w.y0 + y1) / 2, w.z + (w.hx > w.hz ? 0 : f * L), (w.hx > w.hz ? L / n : w.hx * 2), y1 - w.y0, (w.hx > w.hz ? w.hz * 2 : L / n), c, { m: w.k === 'innen' ? STONE : m, k: w.k === 'innen' ? BRICK : sf, ao: w.y0 > 0 ? 1 : 0.7 }); }
    if (m === METAL && full && w.y0 === 0) { const k = Math.floor(L / 0.5); for (let i = 0; i < k; i++) { const f = (i + 0.5) / k - 0.5; g.box(w.x + (w.hx > w.hz ? f * L : Math.sign(w.x) * 0.18), (w.y0 + w.y1) / 2, w.z + (w.hx > w.hz ? Math.sign(w.z) * 0.18 : f * L), w.hx > w.hz ? 0.16 : 0.06, w.y1 - w.y0, w.hx > w.hz ? 0.06 : 0.16, shade(c, 0.85), { m }); } }
    if (w.k === 'sockel' && r.chance(0.7)) { const y = 1.55; for (const s of [-1, 1]) g.box(w.x + (w.hx > w.hz ? s * w.hx * 0.95 : 0), y, w.z + (w.hx > w.hz ? 0 : s * w.hz * 0.95), 0.08, 1.3, 0.08, 0xa09c8c, W); g.box(w.x, 0.98, w.z, w.hx * 2 + 0.16, 0.06, w.hz * 2 + 0.16, 0x8c887a); }
  }
  // upper storeys are only facade
  for (let f = 1; f < b.floors; f++) {
    const y = H + (f - 1) * 3, gone = r.chance(b.ruin * 0.25 * f * 0.4);
    if (gone && f === b.floors - 1) break;
    for (const [ax, o, L] of [[1, hd, b.w], [1, -hd, b.w], [0, hw, b.d], [0, -hw, b.d]] as const) {
      const n = Math.max(1, Math.round(L / 2.8)), bw = L / n;
      for (let i = 0; i < n; i++) {
        const q = -L / 2 + bw * (i + 0.5);
        if (r.chance(b.ruin * 0.16 * f)) continue;
        const put = (u: number, y0: number, w: number, h: number, c: Col, t = 0.3, mm = m) => (ax ? g.box(q + u, y + y0 + h / 2, o, w, h, t, c, { m: mm, k: mm === STONE ? sf : c === GLASS ? PANE : 1 }) : g.box(o, y + y0 + h / 2, q + u, t, h, w, c, { m: mm, k: mm === STONE ? sf : c === GLASS ? PANE : 1 }));
        put(0, 0, bw, 0.9, wc); put(0, 2.2, bw, 0.8, shade(wc, 0.95)); put(-bw * 0.36, 0.9, bw * 0.28, 1.3, wc); put(bw * 0.36, 0.9, bw * 0.28, 1.3, wc); put(0, 0.86, bw * 0.5, 0.08, shade(wc, 1.12), 0.44); if (r.chance(0.7)) { for (const u of [-0.21, 0, 0.21]) put(bw * u, 0.94, 0.07, 1.26, 0x9c9888, 0.12, WOOD); put(0, 1.72, bw * 0.44, 0.06, 0x9c9888, 0.12, WOOD); put(0, 2.14, bw * 0.44, 0.07, 0x9c9888, 0.12, WOOD); }
        if (r.chance(0.55)) { put(0, 0.9, bw * 0.44, 1.3, r.chance(0.3) ? 0x8a8270 : GLASS, 0.08, METAL); if (panes) { const lx = ax ? q : o, lz = ax ? o : q, cs = Math.cos(b.rot), sn = Math.sin(b.rot); panes.push({ x: b.x + lx * cs + lz * sn, y: b.y + y + 1.55, z: b.z - lx * sn + lz * cs, rot: b.rot + (ax ? 0 : Math.PI / 2), w: bw * 0.42 }); } }
        if (b.style === 'platte') { put(0, -0.06, bw, 0.12, shade(wc, 0.6), 0.36); if (ax && o > 0 && i % 2 === 0 && r.chance(0.8)) { g.box(q, y + 0.1, o + 0.7, bw * 0.9, 0.14, 1.3, shade(wc, 0.8)); g.box(q, y + 0.55, o + 1.3, bw * 0.9, 0.85, 0.08, r.pick<Col>([0x6a4a34, 0x4c5c58, 0x7a7450, wc]), { m: CLOTH }); } }
      }
    }
    if (f < b.floors - 1 || r.chance(0.5)) g.box(0, y + 0.02, 0, b.w - 0.4, 0.2, b.d - 0.4, shade(P.concrete, 0.55));
  }
  // roof
  const top = H + (b.floors - 1) * 3;
  if (b.style === 'haus' || b.style === 'kirche') {
    const rise = b.style === 'kirche' ? 4.2 : 2.4, long = b.w >= b.d, L = (long ? b.w : b.d) + 0.8, D = (long ? b.d : b.w) / 2 + 0.5, n = Math.round(L / 1.1);
    const V = (u: number, y: number, v: number): number[] => (long ? [u, y, v] : [v, y, -u]);
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      if (r.chance(b.ruin * 0.42) || (b.ruin > 0.6 && i > n * 0.55)) continue;
      const u0 = -L / 2 + (L * i) / n, u1 = u0 + L / n - 0.02, a = k / 4, e = (k + 1) / 4, y0 = top + rise * a - 0.15, y1 = top + rise * e - 0.15 + 0.03, d0 = s * D * (1 - a), d1 = s * D * (1 - e), c = shade(P.roof, r.range(0.75, 1.15));
      if (s > 0) g.quad(V(u0, y0, d0), V(u1, y0, d0), V(u1, y1, d1), V(u0, y1, d1), c, STONE, TILES); else g.quad(V(u1, y0, d0), V(u0, y0, d0), V(u0, y1, d1), V(u1, y1, d1), c, STONE, TILES);
    }
    for (let i = 0; i <= n; i += 2) for (const s of [-1, 1]) { const u = -L / 2 + 0.3 + ((L - 0.6) * i) / n; g.bar(V(u, top - 0.2, s * D * 0.94) as any, V(u, top + rise - 0.25, 0) as any, 0.12, shade(P.wood, 0.7), W); }
    for (const s of [-1, 1]) { const u = s * (L / 2 - 0.45); if (s > 0 && b.ruin > 0.6) continue; const A = V(u, top - 0.05, -D + 0.5), Bb = V(u, top - 0.05, D - 0.5), C = V(u, top + rise - 0.3, 0); g.tri(A, Bb, C, shade(wc, 0.9), shade(wc, 0.9), shade(wc, 1), STONE, BRICK); g.tri(Bb, A, C, shade(inner, 0.6), shade(inner, 0.6), shade(inner, 0.7), STONE); }
    if (b.style === 'kirche') { g.push(long ? -hw - 1.6 : 0, 0, long ? 0 : hd + 1.6); g.box(0, 6.5, 0, 4, 13.5, 4, wc, { ao: 0.65, k: BRICK }); for (const s of [-1, 1]) { g.box(s * 2.02, 11, 0, 0.06, 2, 1.1, DARK); g.box(0, 11, s * 2.02, 1.1, 2, 0.06, DARK); } g.cyl(0, 13.2, 0, 2.9, 0.05, 8, 4, P.roof, { ry: Math.PI / 4 }); g.bar([0, 21, 0], [0.3, 23, 0], 0.09, 0x8a7a3c, M); g.pop(); }
    else g.box(L * 0.2, top + rise * 0.8, 0, 0.7, 1.7, 0.7, wc, { k: BRICK });
  } else {
    const nx = Math.round(b.w / 2), nz = Math.round(b.d / 2), cx = r.int(1, nx - 1), cz = r.int(1, nz - 1), hole = b.ruin * 3.2;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      if (Math.hypot(i - cx, k - cz) < hole * r.range(0.7, 1.1)) { if (r.chance(0.4)) g.bar([-hw + (i + 0.5) * (b.w / nx), top + 0.1, -hd + k * (b.d / nz)], [-hw + (i + 0.5) * (b.w / nx), top - 0.2, -hd + (k + 1) * (b.d / nz)], 0.05, 0x4a2f22, M); continue; }
      g.box(-hw + (i + 0.5) * (b.w / nx), top + 0.1, -hd + (k + 0.5) * (b.d / nz), b.w / nx + 0.01, 0.24, b.d / nz + 0.01, shade(b.style === 'schuppen' || b.style === 'halle' ? P.metal : P.concrete, 0.7), { m, jit: 0.1 });
      if (m === METAL) for (const q of [-0.3, 0.2]) g.box(-hw + (i + 0.5 + q) * (b.w / nx), top + 0.24, -hd + (k + 0.5) * (b.d / nz), 0.12, 0.06, b.d / nz, shade(P.metal, 0.8), M);
    }
    if (b.style !== 'schuppen') for (const [x, z, w, d] of [[0, hd, b.w, 0.3], [0, -hd, b.w, 0.3], [hw, 0, 0.3, b.d], [-hw, 0, 0.3, b.d]]) if (!r.chance(b.ruin * 0.4)) g.box(x, top + 0.45, z, w, 0.6, d, shade(wc, 0.85), { m });
    if (b.style === 'halle') for (let i = 1; i < 4; i++) g.bar([-hw + (b.w * i) / 4, H - 0.3, -hd], [-hw + (b.w * i) / 4, H - 0.3, hd], 0.26, 0x4a4038, M);
    if (b.w > 9) { g.box(hw * 0.4, top + 0.8, hd * 0.2, 1.6, 1.2, 1.2, P.metal, M); g.cyl(-hw * 0.5, top, -hd * 0.3, 0.25, 0.25, 1.6, 7, P.metal, M); }
  }
  // what grows at the foot of the walls, and up some of them
  for (let i = 0; i < (b.w + b.d) * 1.3; i++) {
    const s = r.int(0, 3), u = r.range(-1, 1), ax = s < 2, L = ax ? hw : hd, o = (ax ? hd : hw) + 0.3, e = s % 2 ? -1 : 1, x = ax ? u * L : e * o, z = ax ? e * o : u * L, q = r.next();
    if (q < 0.72) g.fol.tuft(x + (ax ? 0 : e * r.range(0, 0.4)), -0.1, z + (ax ? e * r.range(0, 0.4) : 0), r.range(0.6, 1.2), r.range(0.35, 0.95), shade(r.pick([P.leaf, P.leaf2, 0x8a7c50]), r.range(0.9, 1.5)), r, r.pick([TUFT, TUFT, WEED, FERN]), 2);
    else if (m === STONE && b.ruin < 0.7 && b.walls.some((w) => w.k !== 'schutt' && w.y0 === 0 && w.y1 > 1.8 && Math.abs(w.x - (ax ? x : e * hw)) < w.hx + 0.3 - (ax ? 0.7 : 0) && Math.abs(w.z - (ax ? e * hd : z)) < w.hz + 0.3 - (ax ? 0 : 0.7))) {
      const h = r.range(0.9, 1.35), wd = r.range(0.7, 1.1), n: [number, number, number] = ax ? [0, 0.3, e] : [e, 0.3, 0], off = (ax ? hd : hw) + 0.2, c = shade(P.leaf, r.range(0.9, 1.3));
      for (let k = 0; k < 2; k++) g.fol.quad(ax ? [x + k * 0.5, h * (0.95 + k * 0.1), e * (off + k * 0.05)] : [e * (off + k * 0.05), h * (0.95 + k * 0.1), z + k * 0.5], ax ? [wd * e, 0, 0] : [0, 0, -wd * e], [n[0] * -0.08, h, n[2] * -0.08], n, shade(c, 0.7), c, IVY, 0, 0.15);
    }
  }
  // debris along the walls
  for (let i = 0; i < b.ruin * 26; i++) { const s = r.int(0, 3), u = r.range(-1, 1), o = r.range(0.2, 1.5); const x = s < 2 ? u * hw : (s === 2 ? 1 : -1) * (hw + o), z = s < 2 ? (s ? -1 : 1) * (hd + o) : u * hd; g.box(x, 0.02, z, r.range(0.15, 0.7), r.range(0.1, 0.4), r.range(0.15, 0.6), shade(wc, r.range(0.6, 1)), { m, rx: r.range(-0.5, 0.5), ry: r.range(0, 3), rz: r.range(-0.4, 0.4) }); }
  if (b.style === 'kiosk') { g.box(0, 3.7, hd + 0.05, b.w * 0.8, 0.7, 0.12, 0x8c3a26, { m: CLOTH }); g.box(0, 2.6, hd + 0.7, b.w * 0.9, 0.06, 1.3, 0x7a6a3a, { m: CLOTH, rx: 0.3 }); }
  g.pop();
}
