import * as THREE from 'three';
import { Rng, TAU } from '../core/math';
import { Cards } from './foliage';

export type Col = number | [number, number, number];
const tmpC = new THREE.Color();
export const rgb = (c: Col): [number, number, number] => { if (typeof c !== 'number') return c; tmpC.setHex(c); return [tmpC.r, tmpC.g, tmpC.b]; };
export const shade = (c: Col, k: number): [number, number, number] => { const a = rgb(c); return [a[0] * k, a[1] * k, a[2] * k]; };
export const mixC = (a: Col, b: Col, t: number): [number, number, number] => { const p = rgb(a), q = rgb(b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; };
/** Surfaces the shader draws on top of a material, given as `k`. */
export const BRICK = 2, PANELS = 3, TILES = 4, SHEET = 2, PANE = 5;
export const STONE = 0, METAL = 1, WOOD = 2, LEAF = 3, GLOW = 4, CLOTH = 5;

export interface Opt { m?: number; k?: number; rx?: number; ry?: number; rz?: number; ao?: number; top?: Col; taper?: number; taperZ?: number; jit?: number; /** depth of a cylinder relative to its width */ oval?: number }

/** Collects simple solids into one flat-shaded geometry with colour and material per vertex. */
export class Geo {
  p: number[] = []; n: number[] = []; c: number[] = []; m: number[] = []; b: number[] = [];
  mat = new THREE.Matrix4(); private st: THREE.Matrix4[] = [];
  bone = 0; /** surface of plain metal parts, SHEET for riveted plates */ metalK = 1; private leafy: Cards | null = null;
  /** Plants that belong to this geometry; they need their own mesh. */
  get fol() { return (this.leafy ??= new Cards()).at(this.mat); }
  get plants() { return this.leafy; }
  constructor(public rng = new Rng(1)) {}
  push(x: number, y: number, z: number, ry = 0, s = 1, rx = 0, rz = 0) {
    this.st.push(this.mat.clone());
    this.mat.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)));
    return this;
  }
  pop() { this.mat = this.st.pop()!; return this; }
  private va = new THREE.Vector3(); private vb = new THREE.Vector3(); private vc = new THREE.Vector3(); private e1 = new THREE.Vector3(); private e2 = new THREE.Vector3();
  /** `ns` are normals per corner for round things; without them the triangle is flat. */
  tri(a: number[], b: number[], c: number[], ca: number[], cb: number[], cc: number[], m = 0, k = 1, ks?: [number, number, number], ns?: number[][]) {
    const A = this.va.set(a[0], a[1], a[2]).applyMatrix4(this.mat), B = this.vb.set(b[0], b[1], b[2]).applyMatrix4(this.mat), C = this.vc.set(c[0], c[1], c[2]).applyMatrix4(this.mat);
    this.e1.subVectors(B, A); this.e2.subVectors(C, A); this.e1.cross(this.e2).normalize();
    this.p.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
    for (let i = 0; i < 3; i++) { if (ns) this.e1.set(ns[i][0], ns[i][1], ns[i][2]).transformDirection(this.mat); this.n.push(this.e1.x, this.e1.y, this.e1.z); this.m.push(m, ks ? ks[i] : k); this.b.push(this.bone); }
    this.c.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  }
  quad(a: number[], b: number[], c: number[], d: number[], col: Col, m = 0, k = 1, colB?: Col) {
    const u = rgb(col), v = colB === undefined ? u : rgb(colB);
    this.tri(a, b, c, u, u, v, m, k); this.tri(a, c, d, u, v, v, m, k);
  }
  private loc(x: number, y: number, z: number, o: Opt) { if (o.rx || o.ry || o.rz) { this.push(x, y, z, o.ry ?? 0, 1, o.rx ?? 0, o.rz ?? 0); return [0, 0, 0, 1]; } return [x, y, z, 0]; }
  /** Box around its centre. */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: Col, o: Opt = {}) {
    const [cx, cy, cz, pd] = this.loc(x, y, z, o);
    const a = sx / 2, b = sy / 2, c = sz / 2, t = o.taper ?? 1, tz = o.taperZ ?? t, m = o.m ?? 0, k = o.k ?? (m === METAL ? this.metalK : 1), j = o.jit ?? 0.06, ao = o.ao ?? 0.78;
    const V = (i: number, q: number, w: number) => [cx + i * a * (q > 0 ? t : 1), cy + q * b, cz + w * c * (q > 0 ? tz : 1)];
    const f = () => 1 + (this.rng.next() - 0.5) * 2 * j;
    const side = (A: number[], B: number[], C: number[], D: number[]) => { const g = f(), hi = shade(col, g), lo = shade(col, g * ao); this.tri(A, B, C, lo, lo, hi, m, k); this.tri(A, C, D, lo, hi, hi, m, k); };
    side(V(-1, -1, 1), V(1, -1, 1), V(1, 1, 1), V(-1, 1, 1)); side(V(1, -1, -1), V(-1, -1, -1), V(-1, 1, -1), V(1, 1, -1));
    side(V(1, -1, 1), V(1, -1, -1), V(1, 1, -1), V(1, 1, 1)); side(V(-1, -1, -1), V(-1, -1, 1), V(-1, 1, 1), V(-1, 1, -1));
    const tc = shade(o.top ?? col, f() * 1.06);
    this.quad(V(-1, 1, 1), V(1, 1, 1), V(1, 1, -1), V(-1, 1, -1), tc, m, k);
    this.quad(V(-1, -1, -1), V(1, -1, -1), V(1, -1, 1), V(-1, -1, 1), shade(col, ao * 0.8), m, k);
    if (pd) this.pop();
    return this;
  }
  /** Cylinder or cone along y, standing on (x,y,z). */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, col: Col, o: Opt & { open?: boolean; a0?: number; a1?: number } = {}) {
    const [cx, cy, cz, pd] = this.loc(x, y, z, o);
    const m = o.m ?? 0, k = o.k ?? (m === METAL ? this.metalK : 1), ov = o.oval ?? 1, ao = o.ao ?? 0.8, j = o.jit ?? 0.05, a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU;
    const top = shade(o.top ?? col, 1.05);
    for (let i = 0; i < seg; i++) {
      const p = a0 + ((a1 - a0) * i) / seg, q = a0 + ((a1 - a0) * (i + 1)) / seg;
      const A = [cx + Math.sin(p) * r0, cy, cz + Math.cos(p) * r0 * ov], B = [cx + Math.sin(q) * r0, cy, cz + Math.cos(q) * r0 * ov];
      const C = [cx + Math.sin(q) * r1, cy + h, cz + Math.cos(q) * r1 * ov], D = [cx + Math.sin(p) * r1, cy + h, cz + Math.cos(p) * r1 * ov];
      const g = 1 + (this.rng.next() - 0.5) * 2 * j, hi = shade(col, g), lo = shade(col, g * ao);
      const sl = (r0 - r1) / h, P = seg > 5 ? [Math.sin(p), sl, Math.cos(p) / ov] : null, Q = P && [Math.sin(q), sl, Math.cos(q) / ov];
      if (r0 > 1e-4) this.tri(A, B, C, lo, lo, hi, m, k, undefined, P && Q ? [P, Q, Q] : undefined);
      if (r1 > 1e-4) this.tri(A, C, D, lo, hi, hi, m, k, undefined, P && Q ? [P, Q, P] : undefined);
      if (!o.open) { if (r1 > 1e-4) this.tri([cx, cy + h, cz], D, C, top, top, top, m, k); if (r0 > 1e-4) this.tri([cx, cy, cz], B, A, lo, lo, lo, m, k); }
    }
    if (pd) this.pop();
    return this;
  }
  /** Lumpy low-poly ball. */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, col: Col, o: Opt & { seg?: number; lump?: number } = {}) {
    const s = o.seg ?? 7, r = Math.max(3, Math.round(s * 0.6)), m = o.m ?? 0, k = o.k ?? (m === METAL ? this.metalK : 1), L = o.lump ?? 0;
    const [cx, cy, cz, pd] = this.loc(x, y, z, o);
    const V: number[][][] = [];
    for (let i = 0; i <= r; i++) {
      const row: number[][] = [], b = (i / r) * Math.PI;
      for (let j = 0; j < s; j++) { const a = (j / s) * TAU + (i % 2) * 0.3, q = i === 0 || i === r ? 1 : 1 + (this.rng.next() - 0.5) * L; row.push([cx + Math.sin(b) * Math.sin(a) * rx * q, cy - Math.cos(b) * ry * q, cz + Math.sin(b) * Math.cos(a) * rz * q]); }
      V.push(row);
    }
    const ao = o.ao ?? 0.72;
    for (let i = 0; i < r; i++) for (let j = 0; j < s; j++) {
      const g = 1 + (this.rng.next() - 0.5) * 0.12, lo = shade(col, g * (ao + (1 - ao) * (i / r))), hi = shade(col, g * (ao + (1 - ao) * ((i + 1) / r)));
      const A = V[i][j], B = V[i][(j + 1) % s], C = V[i + 1][(j + 1) % s], D = V[i + 1][j];
      const nr = (v: number[]) => [(v[0] - cx) / (rx * rx), (v[1] - cy) / (ry * ry), (v[2] - cz) / (rz * rz)], sm = L < 0.1;
      if (i > 0) this.tri(A, B, C, lo, lo, hi, m, k, undefined, sm ? [nr(A), nr(B), nr(C)] : undefined);
      if (i < r - 1) this.tri(A, C, D, lo, hi, hi, m, k, undefined, sm ? [nr(A), nr(C), nr(D)] : undefined);
    }
    if (pd) this.pop();
    return this;
  }
  /** Tells the shader which way the grain of a lying beam runs. */
  private grain(d: THREE.Vector3, o: Opt): Opt { if (o.m !== WOOD || o.k) return o; const w = d.clone().transformDirection(this.mat); return Math.abs(w.y) > 0.75 ? o : { ...o, k: 10 + ((Math.atan2(w.x, w.z) + TAU) % Math.PI) }; }
  /** Square bar between two points. */
  bar(a: [number, number, number], b: [number, number, number], w: number, col: Col, o: Opt = {}, d = w) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return this;
    const dir = new THREE.Vector3(dx / L, dy / L, dz / L), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); o = this.grain(dir, o);
    this.st.push(this.mat.clone());
    this.mat.multiply(new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1)));
    this.box(0, 0, 0, w, L, d, col, { ao: 0.92, ...o });
    this.pop();
    return this;
  }
  /** Round, tapering limb between two points. */
  limb(a: [number, number, number], b: [number, number, number], r0: number, r1: number, seg: number, col: Col, o: Opt = {}) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 1e-4) return this;
    d.divideScalar(L); o = this.grain(d, o);
    this.st.push(this.mat.clone()); this.mat.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d), new THREE.Vector3(1, 1, 1)));
    this.cyl(0, 0, 0, r0, r1, L, seg, col, { ao: 0.95, open: true, ...o }); this.pop(); return this;
  }
  /** Hose or cable that hangs between two points. */
  hose(a: [number, number, number], b: [number, number, number], sag: number, r: number, col: Col, o: Opt = {}, n = 5) {
    const at = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) this.limb(at(i / n), at((i + 1) / n), r, r, 6, col, o); return this;
  }
  /** Lattice girder with four chords and diagonals. */
  truss(a: [number, number, number], b: [number, number, number], w: number, h: number, n: number, t: number, col: Col, o: Opt = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
    const yaw = Math.atan2(dx, dz), pit = -Math.asin(dy / L);
    this.push(a[0], a[1], a[2], yaw, 1, pit);
    const m = { m: METAL, ...o };
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) this.bar([sx * w / 2, sy * h / 2, 0], [sx * w / 2, sy * h / 2, L], t, col, m);
    for (let i = 0; i < n; i++) {
      const z0 = (L * i) / n, z1 = (L * (i + 1)) / n, f = i % 2 ? 1 : -1;
      for (const sx of [-1, 1]) this.bar([sx * w / 2, (-f * h) / 2, z0], [sx * w / 2, (f * h) / 2, z1], t * 0.7, col, m);
      for (const sy of [-1, 1]) this.bar([(-f * w) / 2, sy * h / 2, z0], [(f * w) / 2, sy * h / 2, z1], t * 0.7, col, m);
    }
    this.pop();
    return this;
  }
  get tris() { return this.p.length / 9; }
  build(skin = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), nv = this.p.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    const N = new Int8Array(nv * 3); for (let i = 0; i < N.length; i++) N[i] = Math.round(this.n[i] * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true));
    const C = new Uint16Array(nv * 3); for (let i = 0; i < C.length; i++) C[i] = Math.min(65535, Math.max(0, this.c[i] * 65535));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3, true));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 2));
    if (skin) {
      const si = new Uint8Array(nv * 4), sw = new Float32Array(nv * 4);
      for (let i = 0; i < nv; i++) { si[i * 4] = this.b[i]; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    this.p = this.n = this.c = this.m = this.b = [];
    return g;
  }
}
