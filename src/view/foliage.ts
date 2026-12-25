import * as THREE from 'three';
import { Rng, TAU } from '../core/math';
import { patch } from './mat';

/** Pictures on the plant sheet, in reading order. */
export const SPRAY = 0, TUFT = 1, WEED = 2, TWIGS = 3, REED = 4, FERN = 5, IVY = 6, BLADES = 7;
const COLS = 4, ROWS = 2, T = 256;
type V3 = [number, number, number];

/** Paints all plants once into one sheet: brightness in rgb (the colour comes from the vertices), shape in alpha. */
function plantSheet() {
  const W = COLS * T, H = ROWS * T, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!, r = new Rng(31);
  const tone = (k: number) => { const v = Math.round(Math.max(0, Math.min(1, k)) * 255); return `rgb(${v},${v},${v})`; };
  const tile = (i: number, f: () => void) => { g.save(); g.beginPath(); g.rect((i % COLS) * T, Math.floor(i / COLS) * T, T, T); g.clip(); g.translate((i % COLS) * T, Math.floor(i / COLS) * T); f(); g.restore(); };
  const leaf = (x: number, y: number, a: number, l: number, w: number, k: number) => {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = tone(k); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, -w, l, 0); g.quadraticCurveTo(l * 0.45, w, 0, 0); g.fill();
    g.fillStyle = tone(k * 0.72); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.45, w, l, 0); g.lineTo(0, 0); g.fill(); g.restore();
  };
  const line = (p: number[][], w: number, k: number) => { g.strokeStyle = tone(k); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); };
  const twig = (x: number, y: number, a: number, l: number, w: number, d: number, k: number, end?: (x: number, y: number, a: number, d: number) => void) => {
    const n = 4; const p = [[x, y]]; for (let i = 0; i < n; i++) { a += r.range(-0.24, 0.24); x += Math.cos(a) * l / n; y += Math.sin(a) * l / n; p.push([x, y]); end?.(x, y, a, d); if (d > 0 && r.chance(0.8)) twig(x, y, a + r.range(0.4, 1) * (r.chance(0.5) ? 1 : -1), l * r.range(0.45, 0.7), w * 0.62, d - 1, k * r.range(0.9, 1.1), end); }
    line(p, w, k);
  };
  /** Blade of grass from the lower edge, thick at the foot, dark at the foot. */
  const blade = (x: number, y0: number, lean: number, h: number, w: number, k: number) => {
    const gr = g.createLinearGradient(0, y0, 0, y0 - h); gr.addColorStop(0, tone(k * 0.3)); gr.addColorStop(0.55, tone(k * 0.75)); gr.addColorStop(1, tone(k)); g.fillStyle = gr;
    g.beginPath(); g.moveTo(x - w, y0); g.quadraticCurveTo(x - w * 0.6 + lean * 0.25, y0 - h * 0.6, x + lean, y0 - h); g.quadraticCurveTo(x + w * 0.9 + lean * 0.25, y0 - h * 0.55, x + w, y0); g.fill();
  };
  tile(SPRAY, () => { // the end of a branch, seen from the side
    const L: [number, number, number, number, number][] = [];
    for (let i = 0; i < 7; i++) twig(128, 128, (i / 7) * TAU + r.range(-0.3, 0.3), r.range(60, 88), 4, 1, 0.35, (x, y, a) => { for (let q = 0; q < 3; q++) L.push([x, y, a + r.range(-1.4, 1.4), r.range(17, 32), r.range(5.5, 10)]); });
    for (let i = 0; i < 90; i++) { const a = r.range(0, TAU), d = 92 * Math.sqrt(r.next()); L.push([128 + Math.cos(a) * d, 128 + Math.sin(a) * d, a + r.range(-1.2, 1.2), r.range(17, 30), r.range(5.5, 10)]); }
    L.forEach((l, i) => { const x = l[0] + Math.cos(l[2]) * l[3], y = l[1] + Math.sin(l[2]) * l[3]; if (Math.hypot(x - 128, y - 128) < 124) leaf(...l, 0.42 + 0.5 * (i / L.length) + r.range(-0.12, 0.12)); });
  });
  tile(TUFT, () => { for (let i = 0; i < 58; i++) { const u = r.range(-1, 1), k = 0.55 + 0.45 * (i / 58); blade(128 + u * 62, 256, u * 52 + r.range(-26, 26), r.range(90, 235) * (1 - Math.abs(u) * 0.35), r.range(2.6, 4.6), k * r.range(0.8, 1.05)); } });
  tile(WEED, () => { // dry umbels and grass ears
    for (let i = 0; i < 16; i++) blade(128 + r.range(-46, 46), 256, r.range(-50, 50), r.range(50, 130), 3, r.range(0.5, 0.8));
    for (let i = 0; i < 7; i++) { const x = 128 + r.range(-36, 36), tx = x + r.range(-60, 60), ty = r.range(16, 100); line([[x, 256], [(x + tx) / 2 + r.range(-8, 8), (256 + ty) / 2], [tx, ty]], 3, 0.5); if (i % 2) for (let q = 0; q < 9; q++) { const a = -Math.PI / 2 + (q / 8 - 0.5) * 2.2, l = r.range(15, 25), ex = tx + Math.cos(a) * l, ey = ty + Math.sin(a) * l; line([[tx, ty], [ex, ey]], 1.8, 0.5); g.fillStyle = tone(r.range(0.7, 0.95)); g.beginPath(); g.arc(ex, ey, r.range(3, 5.5), 0, TAU); g.fill(); } else for (let q = 0; q < 14; q++) { const t = q / 14; leaf(tx + (x - tx) * t * 0.22, ty + (256 - ty) * t * 0.3, -Math.PI / 2 + (q % 2 ? 0.6 : -0.6), 13, 3.6, r.range(0.7, 1)); } }
  });
  tile(TWIGS, () => { for (let i = 0; i < 5; i++) twig(128 + r.range(-6, 6), 254, -Math.PI / 2 + (i - 2) * 0.33 + r.range(-0.1, 0.1), r.range(160, 215), 5.5, 2, r.range(0.55, 0.85)); });
  tile(REED, () => { for (let i = 0; i < 40; i++) { const u = r.range(-1, 1); blade(128 + u * 90, 256, u * 22 + r.range(-24, 24), r.range(130, 236), r.range(2.6, 4.2), r.range(0.55, 0.95)); } for (let i = 0; i < 9; i++) { const x = 128 + r.range(-84, 84), tx = x + r.range(-16, 16), ty = r.range(8, 52); line([[x, 256], [tx, ty]], 2.4, 0.6); line([[tx, ty + 4], [tx + r.range(-2, 2), ty + 34]], 9, 0.32); } });
  tile(FERN, () => { for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i / 8 - 0.5) * 2.5, L = r.range(120, 200), b = r.range(-0.5, 0.5); let x = 128, y = 250, q = a; const n = 22; for (let k = 0; k < n; k++) { const nx = x + Math.cos(q) * L / n, ny = y + Math.sin(q) * L / n; line([[x, y], [nx, ny]], 3, 0.45); const s = Math.sin((k / n) * 2.7 + 0.35) * 34; for (const e of [-1, 1]) leaf(nx, ny, q + e * 1.15, s, 5, r.range(0.55, 0.95) * (0.6 + 0.4 * k / n)); x = nx; y = ny; q += b / n + (a < -Math.PI / 2 ? -0.03 : 0.03); } } });
  tile(IVY, () => { const L: number[][] = []; for (let i = 0; i < 9; i++) twig(20 + i * 27, 254, -Math.PI / 2 + r.range(-0.2, 0.2), r.range(110, 235), 3.2, 1, 0.3, (x, y) => { for (let q = 0; q < 4; q++) L.push([x + r.range(-13, 13), y + r.range(-13, 13)]); }); L.forEach((p, i) => { const a = r.range(0, TAU), k = 0.4 + 0.5 * (i / L.length) + r.range(-0.12, 0.12); for (const e of [-0.8, 0, 0.8]) leaf(p[0], p[1], a + e, r.range(12, 19), 6, k * (e ? 0.9 : 1)); }); });
  tile(BLADES, () => { // short growth seen from above
    for (let i = 0; i < 300; i++) { const a = r.range(0, TAU), d = 100 * Math.sqrt(r.next()), b = a + r.range(-0.9, 0.9); leaf(128 + Math.cos(a) * d * 0.8, 128 + Math.sin(a) * d * 0.8, b, r.range(16, 40) * (1 - d / 220), r.range(1.6, 3), 0.35 + 0.6 * (i / 300) * r.range(0.8, 1.1)); } });
  const I = g.getImageData(0, 0, W, H), d = I.data;
  // the empty parts take the mean brightness of their picture, so that far away edges do not turn black
  for (let t = 0; t < COLS * ROWS; t++) {
    const x0 = (t % COLS) * T, y0 = Math.floor(t / COLS) * T; let s = 0, n = 1;
    for (let y = y0; y < y0 + T; y++) for (let x = x0; x < x0 + T; x++) { const k = (y * W + x) * 4; if (d[k + 3] > 128) { s += d[k]; n++; } }
    const m = s / n; for (let y = y0; y < y0 + T; y++) for (let x = x0; x < x0 + T; x++) { const k = (y * W + x) * 4; if (d[k + 3] < 90) d[k] = d[k + 1] = d[k + 2] = m; if (x < x0 + 2 || x > x0 + T - 3 || y < y0 + 2) d[k + 3] = 0; }
  }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), W, H, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true;
  return t;
}
let sheet: THREE.Texture | null = null;
/** Material for everything that is a picture of a plant on a small plane. Casts shadows in the shape of the plant. */
export function plantMat() {
  sheet ??= plantSheet();
  return patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: sheet, alphaTest: 0.42 }), { sway: true, card: true });
}

/** Collects such planes. Follows the matrix of the Geo it hangs on. */
export class Cards {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private u: number[] = []; private m: number[] = []; count = 0;
  private A = new THREE.Vector3(); private N = new THREE.Vector3();
  constructor(private mat: THREE.Matrix4 | null = null) {}
  at(m: THREE.Matrix4) { this.mat = m; return this; }
  /** Plane around `o` spanned by half vectors r and u. `nr` is the direction the light sees. */
  quad(o: V3, r: V3, u: V3, nr: V3, lo: number[], hi: number[], tile: number, swLo = 0, swHi = 1) {
    const U0 = (tile % COLS) / COLS, V0 = Math.floor(tile / COLS) / ROWS, M = this.mat;
    this.N.set(...nr); if (M) this.N.transformDirection(M); else this.N.normalize();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.A.set(o[0] + r[0] * a + u[0] * b, o[1] + r[1] * a + u[1] * b, o[2] + r[2] * a + u[2] * b); if (M) this.A.applyMatrix4(M);
      this.p.push(this.A.x, this.A.y, this.A.z); this.n.push(this.N.x, this.N.y, this.N.z);
      const k = b < 0 ? lo : hi; this.c.push(k[0], k[1], k[2]); this.u.push(U0 + (a * 0.5 + 0.5) / COLS, V0 + (0.5 - b * 0.5) / ROWS); this.m.push(3, b < 0 ? swLo : swHi);
    }
    this.count++;
  }
  /** Ball of foliage. The light treats it as one round body, which is what gives a crown volume. */
  crown(x: number, y: number, z: number, R: number, n: number, col: number[], r: Rng, size = 0.6, flat = 0.75, tile = SPRAY, sway = 1) {
    const d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const t = r.range(0, TAU), ph = Math.acos(r.range(-0.75, 1)), q = R * Math.pow(r.next(), 0.35), ox = Math.sin(t) * Math.sin(ph), oy = Math.cos(ph), oz = Math.cos(t) * Math.sin(ph);
      d.set(ox + r.range(-0.7, 0.7), oy + 0.55 + r.range(-0.6, 0.6), oz + 0.3 + r.range(-0.7, 0.7)).normalize(); a.set(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).cross(d).normalize(); b.crossVectors(d, a);
      const s = size * r.range(0.75, 1.25), k = (0.5 + 0.62 * ((oy * q) / R * 0.5 + 0.5)) * (0.72 + 0.34 * (q / R)) * r.range(0.82, 1.18), c = [col[0] * k, col[1] * k, col[2] * k];
      this.quad([x + ox * q, y + oy * q * flat, z + oz * q], [a.x * s, a.y * s, a.z * s], [b.x * s, b.y * s, b.z * s], [ox, oy + 0.35, oz], c, c, tile, sway, sway);
    }
  }
  /** Upright plant: `n` planes through one axis, turned towards the camera, which always looks north. */
  tuft(x: number, y: number, z: number, w: number, h: number, col: number[], r: Rng, tile = TUFT, n = 2, sway = 1, up: V3 = [0, 1, 0]) {
    const e = this.mat?.elements, a0 = Math.PI / 2 + r.range(-0.75, 0.35) - (e ? Math.atan2(e[8], e[10]) : 0), lo = [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55];
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 0.95 + r.range(-0.2, 0.2), s = Math.sin(a), c = Math.cos(a), l = r.range(-0.22, 0.22) * h; this.quad([x - c * l * 0.5, y + h / 2 - 0.03, z + s * l * 0.5], [s * w / 2, 0, c * w / 2], [-c * l / 2, h / 2, s * l / 2], up, lo, col, tile, 0, sway); }
  }
  build() {
    const g = new THREE.BufferGeometry(), nv = this.p.length / 3, id = new Uint32Array(this.count * 6);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    const N = new Int8Array(nv * 3), C = new Uint16Array(nv * 3), T2 = new Uint16Array(nv * 2);
    for (let i = 0; i < nv * 3; i++) { N[i] = Math.round(this.n[i] * 127); C[i] = Math.max(0, Math.min(1, this.c[i])) * 65535; }
    for (let i = 0; i < nv * 2; i++) T2[i] = this.u[i] * 65535;
    for (let i = 0; i < this.count; i++) id.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setAttribute('color', new THREE.BufferAttribute(C, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(T2, 2, true)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 2));
    g.setIndex(new THREE.BufferAttribute(id, 1)); this.p = this.n = this.c = this.u = this.m = []; return g;
  }
}
