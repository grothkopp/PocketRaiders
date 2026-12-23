import * as THREE from 'three';
import { Rng, TAU, clamp01, fbm, smooth } from '../core/math';
import { EXT, HALF, type World } from '../sim/world';
import { toWorld, type GameMap, type LootType } from '../sim/mapgen';
import type { Raid } from '../sim/raid';
import type { Barrel, Exit, LootBox } from '../sim/types';
import type { Atmos } from './atmos';
import { CLOTH, GLOW, Geo, LEAF, METAL, rgb } from './geo';
import { U, entMat, patch, staticMat, type EntMat } from './mat';
import { BUILD, buildBox, buildHouse, leaves, type Pal, type Pane } from './props';
import { PALS } from './atmos';

const CH = 45, NC = Math.ceil((EXT * 2) / CH);

/** Two passes of a running average over the red channel. Canvas filters are missing in Safari. */
function soften(a: Uint8ClampedArray, S: number, r: number) {
  const t = new Uint8Array(S);
  for (let pass = 0; pass < 2; pass++) for (const [st, ln] of [[4, S * 4], [S * 4, 4]]) for (let j = 0; j < S; j++) {
    let sum = 0; const o = j * ln, n = r * 2 + 1;
    for (let i = -r; i <= r; i++) sum += a[o + Math.max(0, Math.min(S - 1, i)) * st];
    for (let i = 0; i < S; i++) { t[i] = sum / n; sum += a[o + Math.min(S - 1, i + r + 1) * st] - a[o + Math.max(0, i - r) * st]; }
    for (let i = 0; i < S; i++) a[o + i * st] = t[i];
  }
}

/** What happened here before: chain tracks from place to place, burnt craters, oil under wrecks. */
function scars(map: GameMap, g: CanvasRenderingContext2D, r: Rng) {
  const P = map.pois; g.lineCap = 'butt';
  for (let i = 0; i < 16; i++) { // two chains, pressed into the soil link by link
    const a = r.pick(P), b = r.pick(P), n = 7; if (a === b) continue; const px = r.range(-22, 22), pz = r.range(-22, 22), pts: [number, number][] = [];
    for (let k = 0; k <= n; k++) { const t = k / n, w = Math.sin(t * Math.PI); pts.push([a.x + (b.x - a.x) * t + px * w + r.range(-3, 3), a.z + (b.z - a.z) * t + pz * w + r.range(-3, 3)]); }
    const big = r.chance(0.35), gap = big ? 2.1 : 1.05, al = r.range(0.35, 0.8);
    for (const s of [-1, 1]) for (const [w, dash, k] of [[big ? 1.1 : 0.5, [], 0.45], [big ? 1.1 : 0.5, [0.28, 0.34], 1]] as [number, number[], number][]) {
      g.setLineDash(dash); g.lineWidth = w; g.strokeStyle = `rgba(255,255,255,${al * k})`; g.beginPath();
      pts.forEach((p, i) => { const q = pts[Math.min(n, i + 1)], o = pts[Math.max(0, i - 1)], dx = q[0] - o[0], dz = q[1] - o[1], L = Math.hypot(dx, dz) || 1, x = p[0] - (dz / L) * gap * s, z = p[1] + (dx / L) * gap * s; if (i) g.lineTo(x, z); else g.moveTo(x, z); }); g.stroke();
    }
  }
  g.setLineDash([]);
  const blot = (x: number, z: number, R: number, al: number, rays: number) => { const q = g.createRadialGradient(x, z, R * 0.1, x, z, R); q.addColorStop(0, `rgba(255,255,255,${al})`); q.addColorStop(0.55, `rgba(255,255,255,${al * 0.7})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); for (let i = 0; i <= 22; i++) { const a = (i / 22) * TAU, k = R * (i % 22 ? r.range(0.62, 1) : 0.8); g.lineTo(x + Math.sin(a) * k, z + Math.cos(a) * k); } g.fill(); for (let i = 0; i < rays; i++) { const a = r.range(0, TAU), l = R * r.range(1, 1.9); g.strokeStyle = `rgba(255,255,255,${al * 0.5})`; g.lineWidth = r.range(0.15, 0.5); g.beginPath(); g.moveTo(x + Math.sin(a) * R * 0.5, z + Math.cos(a) * R * 0.5); g.lineTo(x + Math.sin(a) * l, z + Math.cos(a) * l); g.stroke(); } };
  for (let i = 0; i < 46; i++) blot(r.range(-96, 96), r.range(-96, 96), r.range(1.2, 4.2), r.range(0.5, 1), 9);
  for (const p of map.props) if (['auto', 'transporter', 'laster', 'bus', 'tram', 'tank', 'trafo', 'bagger', 'wrackriese'].includes(p.t)) for (let i = 0; i < 3; i++) blot(p.x + r.range(-2.5, 2.5), p.z + r.range(-2.5, 2.5), r.range(0.8, 2.4), r.range(0.4, 0.9), 0);
}

/** Packs roads, wetness and contact shadow of the whole map into one texture. */
function splat(map: GameMap) {
  const S = 1024, k = S / (EXT * 2), cv = () => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.setTransform(k, 0, 0, k, S / 2, S / 2); return g; };
  const road = cv(), dirt = cv(), ao = cv(), scar = cv(), r = new Rng(3);
  for (const rd of map.roads) {
    const g = rd.k === 'erde' || rd.k === 'schiene' ? dirt : road;
    g.lineCap = g.lineJoin = 'round';
    for (const [w, a] of [[1.12, 0.35], [1, 1]] as const) { g.strokeStyle = `rgba(255,255,255,${a * (rd.k === 'platten' ? 0.72 : 1)})`; g.lineWidth = rd.w * w; g.beginPath(); rd.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
  }
  // potholes break up the asphalt
  road.globalCompositeOperation = 'destination-out';
  for (const rd of map.roads) if (rd.k === 'asphalt') for (let i = 0; i < rd.pts.length - 1; i++) { const [a, b] = [rd.pts[i], rd.pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let q = 0; q < L / 5; q++) { const t = r.next(), n = r.range(-0.5, 0.5) * rd.w; road.fillStyle = `rgba(0,0,0,${r.range(0.4, 0.95)})`; road.beginPath(); road.ellipse(a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / L) * n, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / L) * n, r.range(0.3, 1.5), r.range(0.3, 1.1), r.range(0, 3), 0, TAU); road.fill(); } }
  road.globalCompositeOperation = 'destination-over'; road.fillStyle = '#000'; road.fillRect(-EXT, -EXT, EXT * 2, EXT * 2);
  ao.fillStyle = '#fff';
  for (const c of map.world.colliders) { if (c.y0 > map.world.h(c.x, c.z) + 1.5) continue; ao.save(); ao.translate(c.x, c.z); if (c.box) { ao.rotate(-Math.atan2(c.s, c.c)); const e = 0.3; ao.fillRect(-c.hx - e, -c.hz - e, (c.hx + e) * 2, (c.hz + e) * 2); } else { ao.beginPath(); ao.arc(0, 0, c.hx + 0.3, 0, TAU); ao.fill(); } ao.restore(); }
  scars(map, scar, new Rng(19));
  const A = road.getImageData(0, 0, S, S).data, B = dirt.getImageData(0, 0, S, S).data, C = ao.getImageData(0, 0, S, S).data, D = scar.getImageData(0, 0, S, S).data, d = new Uint8Array(S * S * 4);
  soften(C, S, 3); soften(A, S, 1); soften(B, S, 2);
  for (let i = 0; i < S * S; i++) { d[i * 4] = A[i * 4]; d[i * 4 + 1] = B[i * 4]; d[i * 4 + 2] = D[i * 4]; d[i * 4 + 3] = C[i * 4]; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const GROUND_HEAD = /* glsl */ `
uniform sampler2D uSplat, uGrit; uniform vec3 uDirt, uDirt2, uGrass, uRock, uAsph; uniform float uGrassK, uSeam; uniform vec3 uSkyC; uniform vec3 uSunD; uniform vec3 uSunC;
vec3 wetSpec;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
`;
const GROUND_MID = /* glsl */ `
vec3 wn = normalize(vWN);
vec4 sp = texture2D(uSplat, vW.xz / ${(EXT * 2).toFixed(1)} + 0.5);
vec2 p = vW.xz, p2 = turn(0.7) * p, p3 = turn(2.1) * p;
vec4 a1 = texture2D(uNoise, p * 0.011), a2 = texture2D(uNoise, p2 * 0.047 + 0.2), a3 = texture2D(uNoise, p3 * 0.17), a4 = texture2D(uNoise, p2 * 0.71);
// loose stones and clods catch the light, which is what makes soil read as soil
vec2 sd = uSunD.xz * 0.035; vec4 g1 = texture2D(uGrit, p3 * 0.21), g1b = texture2D(uGrit, p3 * 0.21 + turn(2.1) * sd * 0.21), g2 = texture2D(uGrit, p2 * 0.075 + 0.4), g2b = texture2D(uGrit, (p2 + turn(0.7) * sd * 2.5) * 0.075 + 0.4);
float pm = mix(0.1, 1.0, smoothstep(0.44, 0.66, texture2D(uNoise, p3 * 0.033 + 0.6).r * 0.75 + a3.r * 0.27)); g1.r *= pm; g1b.r *= pm; // stones lie in patches
float steep = smoothstep(0.86, 0.66, wn.y);
float gr = smoothstep(0.42, 0.6, a1.r * 0.55 + a2.r * 0.5) * (1.0 - steep);
float as = smoothstep(0.38, 0.6, sp.r + (a3.r - 0.5) * 0.55 + (a4.r - 0.5) * 0.25);
float track = sp.g * (1.0 - as);
vec3 c = mix(uDirt2, uDirt, smoothstep(0.25, 0.75, a2.r * 0.5 + a3.r * 0.5));
c = mix(c, uDirt2 * 0.72, smoothstep(0.62, 0.8, a1.r) * 0.6);
c = mix(c, uGrass * (0.55 + 0.9 * a4.r), gr * uGrassK * smoothstep(0.3, 0.55, a3.r + gr * 0.25) * (1.0 - track * 0.85));
c = mix(c, uDirt * (0.7 + 0.45 * a4.r), track * 0.7);
c *= 0.74 + 0.52 * a4.r;
float peb = g1.r * (1.0 - gr * 0.7); c = mix(c, uRock * (0.8 + 0.7 * a4.r), smoothstep(0.12, 0.4, peb) * 0.7);
float relief = (g1.r - g1b.r) * 1.5 * (1.0 - gr * 0.5) + (g2.g - g2b.g) * 1.2 + (g1.g - g1b.g) * 0.5;
vec4 rk = texture2D(uNoise, vec2(vW.x + vW.z, vW.y * 2.2) * 0.07), rk2 = texture2D(uNoise, vec2(vW.x - vW.z, vW.y * 3.0) * 0.23);
c = mix(c, uRock * (0.35 + 0.75 * rk.r + 0.35 * rk2.r) * mix(0.75, 1.0, smoothstep(0.02, 0.2, rk.a)) * (0.88 + 0.2 * sin(vW.y * 4.0 + a2.r * 9.0 + a1.r * 6.0)), steep);
vec3 ac = uAsph * (0.62 + 0.5 * a2.r + 0.34 * a4.r) * mix(0.42, 1.0, smoothstep(0.01, 0.07, texture2D(uNoise, p2 * 0.031).a)) * mix(0.8, 1.0, smoothstep(0.01, 0.12, texture2D(uNoise, p3 * 0.09).a));
ac = mix(ac, uDirt * 0.8, smoothstep(0.55, 0.75, a1.g * 0.05 + a3.r) * 0.45); ac *= 1.0 - g1.b * 0.2;
// the deeper the pit, the more coal lies open
float coal = uSeam * smoothstep(-3.6, -7.5, vW.y + (a2.r - 0.5) * 5.0 + (a3.r - 0.5) * 2.0) * (1.0 - track * 0.55);
c = mix(c, vec3(0.052, 0.049, 0.052) * (0.55 + 1.1 * a4.r + 1.6 * relief), coal * 0.8);
c = mix(c, ac, as);
float sc = sp.b * (0.55 + 0.6 * a4.r) * (1.0 - steep); c = mix(c, c * 0.36 + vec3(0.006, 0.005, 0.004), min(1.0, sc * 1.15));
c *= 1.0 + relief * mix(1.0, 0.16, as) * (1.0 - steep * 0.6) * (1.0 - uWet * 0.3);
c *= 1.0 - sp.a * 0.55;
float pud = smoothstep(0.55, 0.64, a2.r * 0.6 + (1.0 - a1.r) * 0.42 + as * 0.03) * uWet * (1.0 - steep) * (1.0 - sp.a);
c *= 1.0 - uWet * 0.3 - pud * 0.45;
diffuseColor.rgb = c;
{
  vec3 vd = normalize(cameraPosition - vW); vec2 rip = (texture2D(uNoise, vW.xz * 0.35 + uTime * 0.07).rg - 0.5) * 0.16;
  vec3 pn = normalize(vec3(rip.x, 1.0, rip.y)); vec3 h = normalize(vd + uSunD);
  float fr = 0.12 + 0.88 * pow(1.0 - max(0.0, dot(vd, pn)), 4.0);
  wetSpec = pud * (uSkyC * fr * 1.5 + uSunC * pow(max(0.0, dot(pn, h)), 260.0) * 0.5);
  for (int i = 0; i < ${8}; i++) { if (i >= uLn) break; vec3 ld = uLp[i].xyz - vW; float l = length(ld); if (l > uLp[i].w * 1.6 || uLp[i].w < 6.5 || uLd[i].w < -1.5) continue; float cn = uLd[i].w > -0.99 ? smoothstep(uLd[i].w, 1.0, dot(-ld / l, uLd[i].xyz)) : 1.0; vec3 hh = normalize(vd + ld / l); wetSpec += cn * pud * min(uLc[i].rgb, vec3(2.4)) * pow(max(0.0, dot(pn, hh)), 170.0) * 0.8 * (1.0 - l / (uLp[i].w * 1.6)); }
}
`;

export interface ExitView { ex: Exit; door: THREE.Mesh[]; lamp: EntMat | null; cage: THREE.Object3D | null; y: number }

export class World3D {
  group = new THREE.Group();
  pal: Pal;
  chunks: THREE.Object3D[] = [];
  bushMesh: THREE.InstancedMesh[] = []; private bushAt: [number, number][] = [];
  boxes = new Map<number, { mesh: THREE.Mesh; open: boolean }>(); private boxGeo = new Map<string, THREE.BufferGeometry>();
  barrels: { b: Barrel; mesh: THREE.Mesh }[] = [];
  exits: ExitView[] = [];
  mat = staticMat();
  private disposables: { dispose(): void }[] = [];

  constructor(public map: GameMap, public at: Atmos) { this.pal = PALS[map.id]; }

  /** Builds everything in small steps so that a loading bar can move. */
  *build(raid: Raid | null): Generator<number> {
    this.ground(); yield 0.2;
    const m = this.map, w = m.world, P = this.pal;
    const G = new Map<number, Geo>(), F = new Map<number, Geo>(), rng = new Rng(77);
    const geo = (M: Map<number, Geo>, x: number, z: number) => { const k = Math.floor((z + EXT) / CH) * NC + Math.floor((x + EXT) / CH); let g = M.get(k); if (!g) M.set(k, (g = new Geo(new Rng(k + 5)))); return g; };
    let i = 0;
    for (const p of m.props) {
      const g = geo(G, p.x, p.z), r = new Rng(p.seed);
      g.push(p.x, p.y, p.z, p.rot, p.s); BUILD[p.t](g, p, P, r); g.pop();
      if (++i % 60 === 0) yield 0.2 + 0.2 * (i / m.props.length);
    }
    for (const b of m.blds) { buildHouse(geo(G, b.x, b.z), b, P, this.panes); yield 0.4 + 0.2 * (++i / (m.props.length + m.blds.length)); }
    for (const l of m.lamps) if (l.h < 20 && l.h > 1) geo(G, l.x, l.z).push(l.x, l.y + l.h, l.z).box(0, 0, 1.25, 0.2, 0.05, 0.45, l.col, { m: GLOW, k: 2.2 }).pop();
    for (const rd of m.roads) if (rd.k === 'schiene') this.rails(rd.pts, geo.bind(null, G) as any, w);
    // grass and small stones
    const n = Math.round(15000 * this.at.grassN);
    for (let q = 0; q < n; q++) {
      const x = rng.range(-HALF - 6, HALF + 6), z = rng.range(-HALF - 6, HALF + 6), f = fbm(x * 0.05 + 3, z * 0.05 + 8, 2);
      if (w.slope(x, z) > 0.7 || w.waterDepth(x, z) > 0.2) continue;
      if (this.onRoad(x, z) && !rng.chance(0.12)) continue;
      if (raid && raid.inside(x, z) >= 0) continue;
      const g = geo(F, x, z), y = w.h(x, z);
      if (rng.chance(0.86) && f > rng.range(0.28, 0.5)) {
        const c = rgb(rng.pick([this.at.grass, this.at.grass, P.leaf, P.leaf2, 0x8a7c58])), t = rng.range(1.0, 1.9), big = f > 0.56 && rng.chance(0.3), h = rng.range(0.24, 0.6) * (big ? 1.9 : 1), nb = big ? 11 : 6, sp = big ? 0.4 : 0.24;
        for (let b = 0; b < nb; b++) { const a = rng.range(0, TAU), o = rng.range(0, sp), le = rng.range(0.05, 0.42) * h * 1.6, bx = x + Math.sin(a) * o, bz = z + Math.cos(a) * o, k = h * rng.range(0.6, 1.1), wd = 0.03 + h * 0.02, lo: [number, number, number] = [c[0] * t * 0.35, c[1] * t * 0.35, c[2] * t * 0.35], hi: [number, number, number] = [c[0] * t, c[1] * t, c[2] * t]; g.tri([bx - Math.cos(a) * wd, y - 0.03, bz + Math.sin(a) * wd], [bx + Math.cos(a) * wd, y - 0.03, bz - Math.sin(a) * wd], [bx + Math.sin(a) * le, y + k, bz + Math.cos(a) * le], lo, lo, hi, LEAF, 0, [0, 0, 1]); }
      } else if (rng.chance(0.5)) g.ball(x, y + 0.02, z, rng.range(0.07, 0.25), rng.range(0.05, 0.16), rng.range(0.07, 0.22), rng.pick([P.rubble, P.concrete]), { seg: 5, lump: 0.4 });
      if (q % 900 === 0) yield 0.6 + 0.12 * (q / n);
    }
    // things that fell over years ago and never got picked up
    for (let q = 0; q < 520; q++) {
      const cx = rng.range(-HALF, HALF), cz = rng.range(-HALF, HALF); if (w.slope(cx, cz) > 0.6 || w.waterDepth(cx, cz) > 0.1 || (raid && raid.inside(cx, cz) >= 0)) continue;
      const n2 = rng.int(1, 5), kind = rng.int(0, 7);
      for (let j = 0; j < n2; j++) { const x = cx + rng.range(-1.3, 1.3), z = cz + rng.range(-1.3, 1.3), y = w.h(x, z), g = geo(G, x, z); g.push(x, y, z, rng.range(0, 6.3)); this.junk(g, kind, rng); g.pop(); }
      if (q % 80 === 0) yield 0.73;
    }
    // litter around houses
    for (const b of m.blds) for (let q = 0; q < 10; q++) { const p = toWorld(b, rng.range(-1, 1) * (b.w / 2 + 3), rng.range(-1, 1) * (b.d / 2 + 3)); if (raid && raid.inside(p.x, p.z) >= 0) continue; geo(F, p.x, p.z).box(p.x, w.h(p.x, p.z) + 0.04, p.z, rng.range(0.1, 0.5), 0.05, rng.range(0.1, 0.4), rng.pick([0x8a8678, 0x5a4a3a, 0x3d4648, 0x6e3a2a]), { m: CLOTH, ry: rng.range(0, 3) }); }
    const fmat = this.mat;
    for (const [M, sh] of [[G, true], [F, false]] as const) for (const g of M.values()) { const bg = g.build(); const me = new THREE.Mesh(bg, sh ? this.mat : fmat); me.castShadow = sh; me.receiveShadow = true; me.matrixAutoUpdate = false; this.group.add(me); this.chunks.push(me); this.disposables.push(bg); }
    yield 0.8;
    this.bushes(); this.water();
    if (raid) { this.makeExits(raid); this.syncBoxes(raid); for (const b of raid.barrels) this.addBarrel(b); }
    yield 1;
  }
  private junk(g: Geo, k: number, r: Rng) {
    const P = this.pal;
    switch (k) {
      case 0: g.box(0, 0.05, 0, 0.24, 0.1, 0.12, r.pick([0x7a4432, 0x6a3a2c, 0x8a5a44]), { ry: r.range(0, 3), rz: r.range(-0.3, 0.3) }); break;
      case 1: g.box(0, 0.05, 0, 0.14, 0.05, r.range(0.8, 2.2), r.pick([P.wood, 0x5a4836, 0x77654c]), { m: 2, rx: r.range(-0.08, 0.05) }); break;
      case 2: g.push(0, 0.12, 0, 0, 1, r.chance(0.6) ? 0 : 1.2); g.cyl(0, -0.1, 0, 0.33, 0.33, 0.2, 10, 0x1d1d1e, { m: CLOTH, open: true }); g.cyl(0, -0.08, 0, 0.2, 0.2, 0.16, 8, 0x2a2828, { m: CLOTH }); g.pop(); break;
      case 3: g.bar([0, 0.06, -r.range(0.4, 1.4)], [0, 0.06, 0.6], 0.09, r.pick([P.metal, 0x5e4030]), { m: METAL }); break;
      case 4: g.box(0, 0.02, 0, r.range(0.5, 1.3), 0.03, r.range(0.4, 1), r.pick([P.metal, P.paint[0], P.paint[1]]), { m: METAL, rx: r.range(-0.12, 0.12), rz: r.range(-0.12, 0.12) }); break;
      case 5: g.push(0, 0.15, 0, 0, 1, Math.PI / 2 * (r.chance(0.7) ? 1 : 0)); g.cyl(0, -0.16, 0, 0.13, 0.15, 0.32, 8, r.pick([P.paint[1], 0x8a8a80, P.paint[4]]), { m: METAL }); g.pop(); break;
      case 6: for (let i = 0; i < 3; i++) g.ball(r.range(-0.4, 0.4), 0.05, r.range(-0.4, 0.4), r.range(0.12, 0.34), r.range(0.1, 0.24), r.range(0.12, 0.3), P.concrete, { seg: 5, lump: 0.45 }); break;
      default: g.box(0, 0.015, 0, 0.3, 0.02, 0.21, 0x9a9684, { m: CLOTH }); break;
    }
  }
  private onRoad(x: number, z: number) {
    for (const rd of this.map.roads) for (let i = 0; i < rd.pts.length - 1; i++) {
      const [ax, az] = rd.pts[i], [bx, bz] = rd.pts[i + 1], dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < rd.w * 0.5) return true;
    }
    return false;
  }
  private rails(pts: [number, number][], geo: (x: number, z: number) => Geo, w: World) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1.1), yaw = Math.atan2(bx - ax, bz - az);
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (Math.abs(x) > EXT - 3 || Math.abs(z) > EXT - 3) continue; const y = w.h(x, z), g = geo(x, z); g.push(x, y, z, yaw); g.box(0, 0.04, 0, 2.3, 0.12, 0.26, 0x3a3029, { m: 2 }); for (const s of [-0.72, 0.72]) g.box(s, 0.14, 0, 0.08, 0.14, L / n + 0.02, 0x5e4a3a, { m: METAL }); g.pop(); }
    }
  }
  private ground() {
    const w = this.map.world, at = this.at, t = splat(this.map);
    this.disposables.push(t);
    const c = (x: number) => ({ value: new THREE.Color(x) });
    const sun = new THREE.Vector3(...at.sun).normalize();
    const mat = patch(new THREE.MeshLambertMaterial(), {
      noCut: true, hillCut: true, wetSpec: true, key: 'ground', fragHead: 'varying vec3 vWN;\n' + GROUND_HEAD, fragMid: GROUND_MID,
      own: { uSplat: { value: t }, uGrit: U.uGrit, uGrassK: { value: at.grassK }, uSeam: { value: this.map.id === 'restloch' ? 1 : 0 }, uDirt: c(at.dirt), uDirt2: c(at.dirt2), uGrass: c(at.grass), uRock: c(at.rock), uAsph: c(at.asphalt), uSkyC: c(at.fog), uSunD: { value: sun }, uSunC: { value: new THREE.Color(at.sunCol).multiplyScalar(at.sunI * 0.3) } },
    });
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => { prev.call(mat, s, r); s.vertexShader = 'varying vec3 vWN;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWN = objectNormal;'); };
    this.disposables.push(mat);
    const NP = 6, SZ = (EXT * 2) / NP;
    for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) {
      const x0 = -EXT + i * SZ, z0 = -EXT + j * SZ, n = Math.round(SZ), st = SZ / n;
      const p = new Float32Array((n + 1) ** 2 * 3), nr = new Float32Array(p.length), id = new Uint16Array(n * n * 6), am = new Float32Array((n + 1) ** 2 * 2).fill(9);
      for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) {
        const k = (b * (n + 1) + a) * 3, x = x0 + a * st, z = z0 + b * st, hx = w.h(x + 0.5, z) - w.h(x - 0.5, z), hz = w.h(x, z + 0.5) - w.h(x, z - 0.5), l = Math.hypot(hx, 1, hz);
        p[k] = x; p[k + 1] = w.h(x, z); p[k + 2] = z; nr[k] = -hx / l; nr[k + 1] = 1 / l; nr[k + 2] = -hz / l;
      }
      let q = 0;
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * (n + 1) + a; id[q++] = k; id[q++] = k + n + 1; id[q++] = k + 1; id[q++] = k + 1; id[q++] = k + n + 1; id[q++] = k + n + 2; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('aM', new THREE.BufferAttribute(am, 2)); g.setIndex(new THREE.BufferAttribute(id, 1));
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false;
      this.group.add(m); this.chunks.push(m); this.disposables.push(g);
    }
  }
  /** Panes on the upper floors, for the night the power comes back. */
  panes: Pane[] = [];
  private wm: THREE.Material | null = null;
  waterMat() {
    if (this.wm) return this.wm;
    const mat = patch(new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.86 }), { noCut: true, key: 'water', wetSpec: true, own: { uSkyC: { value: new THREE.Color(this.at.fog) } }, fragHead: 'uniform vec3 uSkyC; vec3 wetSpec;\n', fragMid: /* glsl */ `
      diffuseColor.rgb = vec3(0.030, 0.036, 0.030);
      { vec2 r1 = texture2D(uNoise, vW.xz * 0.06 + uTime * 0.012).rg, r2 = texture2D(uNoise, vW.zx * 0.17 - uTime * 0.02).rg; float dep = vW.y - vM.y, wob = r2.x * 0.5 + 0.5 * sin(uTime * 0.7 + r1.y * 9.0) * 0.4;
        diffuseColor.a *= mix(0.35, 1.0, smoothstep(0.0, 0.9, dep)); float foam = smoothstep(0.42, 0.0, abs(dep - 0.16 - wob * 0.3)) * smoothstep(0.42, 0.66, r2.y + r1.x * 0.35); diffuseColor.rgb += foam * 0.32; diffuseColor.a = max(diffuseColor.a, foam * 0.85);
        vec3 pn = normalize(vec3((r1.x + r2.x - 1.0) * 0.32, 1.0, (r1.y + r2.y - 1.0) * 0.32));
      vec3 vd = normalize(cameraPosition - vW); float fr = 0.08 + 0.92 * pow(1.0 - max(0.0, dot(vd, pn)), 3.5); wetSpec = uSkyC * (fr * 1.5 + smoothstep(0.62, 0.72, r1.x * r2.x * 2.0) * 0.12);
      for (int i = 0; i < 8; i++) { if (i >= uLn) break; vec3 ld = uLp[i].xyz - vW; float l = length(ld); if (l > uLp[i].w * 1.6 || uLp[i].w < 6.5 || uLd[i].w < -1.5) continue; float cn = uLd[i].w > -0.99 ? smoothstep(uLd[i].w, 1.0, dot(-ld / l, uLd[i].xyz)) : 1.0; vec3 hh = normalize(vd + ld / l); wetSpec += cn * min(uLc[i].rgb, vec3(2.4)) * pow(max(0.0, dot(pn, hh)), 90.0) * (1.0 - l / (uLp[i].w * 1.6)); } }` });
    this.disposables.push(mat); return (this.wm = mat);
  }
  private water() {
    if (!this.map.world.water.length) return; const mat = this.waterMat();
    for (const q of this.map.world.water) { const g = new THREE.CircleGeometry(q.r + 1.5, 40); g.rotateX(-Math.PI / 2); g.setAttribute('aM', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-50), 2)); const m = new THREE.Mesh(g, mat); m.position.set(q.x, q.y, q.z); this.group.add(m); this.disposables.push(g); }
  }
  private bushes() {
    const P = this.pal, r = new Rng(12), kinds: Geo[] = [];
    for (let v = 0; v < 2; v++) { const g = new Geo(new Rng(v + 40)); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + v, d = i ? 0.5 : 0; leaves(g, Math.sin(a) * d, 0.42 + r.range(0, 0.2), Math.cos(a) * d, 0.52, 30, v ? P.leaf2 : P.leaf, r, 0.2, 0.95); g.bar([0, -0.1, 0], [Math.sin(a) * d * 1.1, 0.7, Math.cos(a) * d * 1.1], 0.03, P.bark, { m: 2 }); } kinds.push(g); }
    { const g = new Geo(new Rng(44)); for (let i = 0; i < 90; i++) { const a = r.range(0, TAU), d = Math.sqrt(r.next()) * 0.85, x = Math.sin(a) * d, z = Math.cos(a) * d, h = r.range(0.6, 1.15), le = r.range(-0.15, 0.15), c = rgb(r.pick([0x8a8050, 0x7a7444, P.leaf])), w = 0.022; const lo: [number, number, number] = [c[0] * 0.4, c[1] * 0.4, c[2] * 0.4]; g.tri([x - w, -0.05, z], [x + w, -0.05, z + 0.02], [x + le, h, z + le], lo, lo, c, LEAF, 0, [0, 0, 1.2]); if (i % 4 === 0) g.box(x + le, h, z + le, 0.035, 0.14, 0.035, 0x4a3524, { m: LEAF, k: 1.2 }); } kinds.push(g); }
    const sets: number[][] = [[], [], []];
    this.map.bushes.forEach((b, i) => { const k = b.kind === 'schilf' ? 2 : b.seed % 2; this.bushAt[i] = [k, sets[k].length]; sets[k].push(i); });
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), C = new THREE.Color(1, 1, 1);
    sets.forEach((s, k) => {
      const bg = kinds[k].build(), me = new THREE.InstancedMesh(bg, this.mat, Math.max(1, s.length));
      s.forEach((bi, j) => { const b = this.map.bushes[bi]; M.compose(new THREE.Vector3(b.x, b.y, b.z), Q.setFromAxisAngle(up, b.seed % 6), new THREE.Vector3(b.r, b.r * (k === 2 ? 1.05 : 0.86), b.r)); me.setMatrixAt(j, M); me.setColorAt(j, C); });
      me.count = s.length; me.castShadow = true; me.receiveShadow = true; me.frustumCulled = false; this.group.add(me); this.bushMesh.push(me); this.disposables.push(bg);
    });
  }
  burnBush(i: number) { const [k, j] = this.bushAt[i], me = this.bushMesh[k], M = new THREE.Matrix4(); me.getMatrixAt(j, M); M.multiply(new THREE.Matrix4().makeScale(0.8, 0.42, 0.8)); me.setMatrixAt(j, M); me.setColorAt(j, new THREE.Color(0.12, 0.09, 0.07)); me.instanceMatrix.needsUpdate = true; me.instanceColor!.needsUpdate = true; }

  private addBarrel(b: Barrel) {
    if (!this.boxGeo.has('fass')) { const g = new Geo(new Rng(3)); g.cyl(0, 0, 0, 0.34, 0.34, 1, 11, 0x8a3522, { m: METAL }); for (const y of [0.02, 0.33, 0.66, 0.96]) g.cyl(0, y, 0, 0.36, 0.36, 0.05, 11, 0x5e2a1c, { m: METAL, open: true }); g.box(0, 0.5, 0.345, 0.26, 0.26, 0.02, 0xb08a2c, { m: CLOTH, rz: Math.PI / 4 }); this.boxGeo.set('fass', g.build()); }
    const m = new THREE.Mesh(this.boxGeo.get('fass')!, this.mat); m.position.set(b.x, b.y, b.z); m.rotation.y = b.x; m.castShadow = m.receiveShadow = true; this.group.add(m); this.barrels.push({ b, mesh: m });
  }
  private boxG(t: LootType, open: boolean, owner?: string) { const k = t + open + (t === 'wrack' && (owner === 'steiger' || owner === 'ober') ? 'x' : ''); let g = this.boxGeo.get(k); if (!g) { const q = new Geo(new Rng(9)); buildBox(q, t, open, this.pal, owner); g = q.build(); this.boxGeo.set(k, g); } return g; }
  syncBoxes(R: Raid) {
    const seen = new Set<number>();
    for (const b of R.boxes) {
      seen.add(b.id);
      const v = this.boxes.get(b.id);
      if (v) { if (v.open !== b.opened) { v.open = b.opened; v.mesh.geometry = this.boxG(b.type, b.opened, b.owner); } if (b.type === 'rucksack' && b.opened && b.owner === '_' && !b.items.some((s) => s)) v.mesh.visible = false; continue; }
      const m = new THREE.Mesh(this.boxG(b.type, b.opened, b.owner), this.mat); m.position.set(b.x, b.y, b.z); m.rotation.y = b.rot; m.castShadow = m.receiveShadow = true;
      if (m.geometry.attributes.position.count === 0) m.visible = false;
      this.group.add(m); this.boxes.set(b.id, { mesh: m, open: b.opened });
    }
    void seen;
  }
  boxMesh(b: LootBox) { return this.boxes.get(b.id)?.mesh; }

  /** Extraction shafts sit under a small winding tower, which makes them readable from afar. */
  private makeExits(R: Raid) {
    const P = this.pal;
    for (const ex of R.exits) {
      const s = ex.spot, g = new Geo(new Rng(8)), M = { m: METAL };
      if (s.hatch) {
        g.cyl(0, 0, 0, 0.85, 0.8, 0.2, 14, P.concrete); g.cyl(0, 0.18, 0, 0.62, 0.62, 0.08, 12, 0x3a3f40, M); g.box(0, 0.28, 0, 0.7, 0.05, 0.08, 0x9c7428, M); g.box(0, 0.28, 0, 0.08, 0.05, 0.7, 0x9c7428, M); g.box(1.1, 0.5, 0, 0.1, 1, 0.1, 0x3a3f40, M); g.box(1.1, 1, 0, 0.4, 0.28, 0.06, 0x2a4a6a, { m: CLOTH });
        const me = new THREE.Mesh(g.build(), this.mat); me.position.set(s.x, s.y, s.z); me.rotation.y = s.rot; me.castShadow = me.receiveShadow = true; this.group.add(me);
        this.exits.push({ ex, door: [], lamp: null, cage: null, y: 0 }); continue;
      }
      g.box(0, -0.42, 0, 6.4, 1, 6.4, P.concrete, { top: 0x5c5a52 });
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.bar([x * 2.35, 0, z * 2.35], [x * 1.2, 12, z * 1.2], 0.3, 0x5a4a38, M); }
      for (let i = 0; i < 4; i++) { const w = 2.35 - i * 0.29, w2 = w - 0.29, y = i * 3; for (const s2 of [-1, 1]) { if (i) { g.bar([-w, y, s2 * w], [w2, y + 3, s2 * w2], 0.1, 0x5a4a38, M); g.bar([w, y, s2 * w], [-w, y, s2 * w], 0.12, 0x5a4a38, M); } g.bar([s2 * w, y, -w], [s2 * w2, y + 3, w2], 0.1, 0x5a4a38, M); } }
      g.bar([-1.2, 12, -3.4], [-2.35, 0, -6.2], 0.3, 0x5a4a38, M); g.bar([1.2, 12, -3.4], [2.35, 0, -6.2], 0.3, 0x5a4a38, M); g.box(0, 12.2, -1, 3, 0.4, 5.4, 0x4a4038, M);
      for (const q of [-0.6, 0.6]) { g.push(q, 13.6, 0.2, 0, 1, 0, Math.PI / 2); g.cyl(0, -0.08, 0, 1.4, 1.4, 0.16, 18, 0x6b3a28, { ...M, open: true }); g.cyl(0, -0.08, 0, 1.25, 1.25, 0.16, 18, 0x3a3029, { ...M, open: true }); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI; g.bar([Math.sin(a) * 1.3, 0, Math.cos(a) * 1.3], [-Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3], 0.07, 0x6b3a28, M); } g.pop(); }
      for (const [x, z, a, L] of [[-2.1, 0, 0, 4], [2.1, 0, 0, 4], [0, -2, Math.PI / 2, 4.2]] as const) { g.push(x, 0, z, a); g.box(0, 0.35, 0, 0.1, 0.7, L, 0x6b5a30, M); for (let i = 0; i <= 10; i++) g.bar([0, 0.6, -L / 2 + (L * i) / 10], [0, 2.4, -L / 2 + (L * i) / 10], 0.035, 0x4a4a44, M); g.box(0, 2.45, 0, 0.12, 0.12, L, 0x6b5a30, M); g.pop(); }
      g.box(0, 0.09, 0, 4, 0.04, 3.8, 0x2c2a28, M); g.box(0, 0.115, 2.5, 4, 0.05, 0.3, 0x9c7428, M);
      g.box(3.2, 0.6, 2.6, 0.5, 1.25, 0.4, 0x4c5b5f, M); g.box(3.2, 1.15, 2.82, 0.34, 0.3, 0.04, INKC, M); g.box(3.2, 0.78, 2.82, 0.16, 0.16, 0.06, 0xb0432a, { m: CLOTH }); g.bar([3.2, 1.2, 2.5], [3.2, 3, 2.5], 0.07, 0x4a4a44, M);
      const me = new THREE.Mesh(g.build(), this.mat); me.position.set(s.x, s.y, s.z); me.rotation.y = s.rot; me.castShadow = me.receiveShadow = true; this.group.add(me);
      const doors: THREE.Mesh[] = [];
      for (const q of [-1, 1]) { const d = new Geo(new Rng(4)); for (let i = 0; i < 6; i++) d.bar([-0.95 + i * 0.38, 0.1, 0], [-0.95 + i * 0.38, 2.3, 0], 0.04, 0x55534a, M); for (const y of [0.15, 1.2, 2.3]) d.box(0, y, 0, 2.05, 0.09, 0.08, 0x9c7428, M); const dm = new THREE.Mesh(d.build(), this.mat); dm.position.set(q * 1.02, 0, 2); dm.castShadow = true; me.add(dm); doors.push(dm); }
      const cg = new Geo(new Rng(6)); cg.box(0, 2.62, 0, 3.7, 0.1, 3.5, 0x4a4038, M); for (const x of [-1, 1]) for (const z of [-1, 1]) cg.bar([x * 1.8, 0.1, z * 1.7], [x * 1.8, 2.6, z * 1.7], 0.12, 0x6b5a30, M); cg.bar([0, 2.6, 0], [0, 12, 0], 0.05, INKC, M);
      const cage = new THREE.Mesh(cg.build(), this.mat); cage.castShadow = true; cage.position.y = -9; me.add(cage);
      const lg = new Geo(); lg.ball(3.2, 3.1, 2.5, 0.14, 0.16, 0.14, 0xffffff, { m: GLOW, k: 2, seg: 8 }); for (const x of [-1.9, 1.9]) lg.ball(x, 2.75, 2.1, 0.1, 0.1, 0.1, 0xffffff, { m: GLOW, k: 2, seg: 7 });
      const em = entMat(false); const lm = new THREE.Mesh(lg.build(), em.mat); me.add(lm);
      this.exits.push({ ex, door: doors, lamp: em, cage, y: -9 });
    }
  }
  update(R: Raid, dt: number, time: number) {
    for (const v of this.exits) {
      if (!v.lamp) continue;
      const st = v.ex.state, open = st === 'open';
      const c = st === 'closed' ? [0.02, 0.02, 0.02] : st === 'idle' ? [0.9, 0.55, 0.2] : st === 'called' ? (Math.sin(time * 7) > 0 ? [1.6, 0.35, 0.12] : [0.1, 0.02, 0.01]) : open ? [0.4, 1.3, 0.7] : [1.4, 0.4, 0.15];
      v.lamp.uGlow.value.setRGB(c[0], c[1], c[2]);
      const want = open ? 1 : 0;
      v.door.forEach((d, i) => { const q = i ? 1 : -1, tx = q * (1.02 + want * 1.7); d.position.x += (tx - d.position.x) * Math.min(1, dt * 3); });
      const cy = open || (st === 'called' && v.ex.t > 16) || (st === 'leaving' && v.ex.t < 1.6) ? 0 : -9;
      v.y += (cy - v.y) * Math.min(1, dt * 1.6); v.cage!.position.y = v.y; v.cage!.visible = v.y > -5;
    }
    for (const b of this.barrels) if (b.b.dead) b.mesh.visible = false;
    void smooth; void R;
  }
  dispose() { for (const d of this.disposables) d.dispose(); for (const g of this.boxGeo.values()) g.dispose(); this.mat.dispose(); this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.group.removeFromParent(); }
}
const INKC = 0x202427;
void U;
