import { clamp } from '../core/math';

/** Size of the playable map (half the edge length) and margin for scenery. */
export const HALF = 100;
export const MARGIN = 34;
export const EXT = HALF + MARGIN;
const GN = EXT * 2 + 1;
const NAV = HALF * 2;

export const MOVE = 1, SIGHT = 2, SHOT = 4;
export type Surf = 'stein' | 'metall' | 'holz' | 'laub';

export interface Collider {
  box: boolean; x: number; z: number; hx: number; hz: number; c: number; s: number;
  y0: number; y1: number; mask: number; surf: Surf;
  /** Bounds for the spatial grid */
  r: number; stamp: number; id: number;
}
export interface Hit { t: number; x: number; y: number; z: number; col: Collider | null; nx: number; nz: number }

const CELL = 5;
const CN = Math.ceil((EXT * 2) / CELL);

export class World {
  heights = new Float32Array(GN * GN);
  colliders: Collider[] = [];
  private cells: Collider[][] = Array.from({ length: CN * CN }, () => []);
  private stamp = 0;
  blocked = new Uint8Array(NAV * NAV);
  /** Distance of each cell to the nearest obstacle, in cells (max. 6) */
  clear = new Uint8Array(NAV * NAV);
  water: { x: number; z: number; r: number; y: number }[] = [];

  // ---- Terrain ------------------------------------------------------------
  setHeights(f: (x: number, z: number) => number) {
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) this.heights[j * GN + i] = f(i - EXT, j - EXT);
  }
  h(x: number, z: number) {
    const fx = clamp(x + EXT, 0, GN - 1.001), fz = clamp(z + EXT, 0, GN - 1.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * GN + i, H = this.heights;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + GN] * (1 - u) + H[k + GN + 1] * u) * v;
  }
  slope(x: number, z: number) {
    return Math.hypot(this.h(x + 0.5, z) - this.h(x - 0.5, z), this.h(x, z + 0.5) - this.h(x, z - 0.5));
  }
  /** Level of the open sea, far below everything while it is away. */
  tide = -99;
  waterDepth(x: number, z: number) {
    if (this.tide > -7) { const d = this.tide - this.h(x, z); if (d > 0) return d; }
    for (const w of this.water) if (Math.hypot(x - w.x, z - w.z) < w.r) { const d = w.y - this.h(x, z); if (d > 0) return d; }
    return 0;
  }

  // ---- Collision ----------------------------------------------------------
  addBox(x: number, z: number, hx: number, hz: number, rot: number, y0: number, y1: number, mask: number, surf: Surf = 'stein') {
    return this.add({ box: true, x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot), y0, y1, mask, surf, r: Math.hypot(hx, hz), stamp: 0, id: 0 });
  }
  addCircle(x: number, z: number, r: number, y0: number, y1: number, mask: number, surf: Surf = 'stein') {
    return this.add({ box: false, x, z, hx: r, hz: r, c: 1, s: 0, y0, y1, mask, surf, r, stamp: 0, id: 0 });
  }
  private add(c: Collider) {
    c.id = this.colliders.length;
    this.colliders.push(c);
    this.eachCell(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r, (l) => { l.push(c); });
    return c;
  }
  remove(c: Collider) {
    this.eachCell(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r, (l) => { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); });
    const i = this.colliders.indexOf(c);
    if (i >= 0) this.colliders.splice(i, 1);
  }
  private eachCell(x0: number, z0: number, x1: number, z1: number, f: (l: Collider[]) => void) {
    const a = clamp(Math.floor((x0 + EXT) / CELL), 0, CN - 1), b = clamp(Math.floor((x1 + EXT) / CELL), 0, CN - 1);
    const c = clamp(Math.floor((z0 + EXT) / CELL), 0, CN - 1), d = clamp(Math.floor((z1 + EXT) / CELL), 0, CN - 1);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) f(this.cells[j * CN + i]);
  }
  near(x: number, z: number, r: number, out: Collider[] = []) {
    out.length = 0;
    const st = ++this.stamp;
    this.eachCell(x - r, z - r, x + r, z + r, (l) => {
      for (const c of l) {
        if (c.stamp === st) continue;
        c.stamp = st;
        if (Math.hypot(c.x - x, c.z - z) < r + c.r) out.push(c);
      }
    });
    return out;
  }
  private tmp: Collider[] = [];
  /**
   * Pushes a circle out of obstacles and reports whether it touched one.
   * Obstacles whose top is less than `step` above the feet are stepped over.
   */
  resolve(p: { x: number; z: number }, r: number, y: number, step: number, head = 1.7): Collider | null {
    let hit: Collider | null = null;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const c of this.near(p.x, p.z, r + 0.1, this.tmp)) {
        if (!(c.mask & MOVE) || c.y1 < y + step || c.y0 > y + head) continue;
        const dx = p.x - c.x, dz = p.z - c.z;
        if (c.box) {
          const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
          const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz);
          let ex = lx - qx, ez = lz - qz;
          const d = Math.hypot(ex, ez);
          if (d >= r) continue;
          if (d > 1e-5) { ex = (ex / d) * (r - d); ez = (ez / d) * (r - d); }
          else {
            const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
            if (px < pz) { ex = (lx < 0 ? -1 : 1) * (px + r); ez = 0; } else { ez = (lz < 0 ? -1 : 1) * (pz + r); ex = 0; }
          }
          p.x += ex * c.c + ez * c.s; p.z += -ex * c.s + ez * c.c;
        } else {
          const d = Math.hypot(dx, dz);
          if (d >= r + c.hx) continue;
          const k = d > 1e-5 ? (r + c.hx - d) / d : 0;
          p.x += d > 1e-5 ? dx * k : r; p.z += dz * k;
        }
        moved = true; hit = c;
      }
      if (!moved) break;
    }
    const lim = HALF - 1;
    p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim);
    return hit;
  }
  /** Ray against an obstacle in plan view, returns the entry t or -1. */
  private rayCol(c: Collider, ox: number, oz: number, dx: number, dz: number, n: { nx: number; nz: number }) {
    const rx = ox - c.x, rz = oz - c.z;
    if (c.box) {
      const lx = rx * c.c - rz * c.s, lz = rx * c.s + rz * c.c, ux = dx * c.c - dz * c.s, uz = dx * c.s + dz * c.c;
      let t0 = 0, t1 = 1, ax = 0, az = 0;
      if (Math.abs(ux) < 1e-9) { if (Math.abs(lx) > c.hx) return -1; }
      else {
        let a = (-c.hx - lx) / ux, b = (c.hx - lx) / ux, s = -1;
        if (a > b) { const t = a; a = b; b = t; s = 1; }
        if (a > t0) { t0 = a; ax = s; az = 0; } if (b < t1) t1 = b;
      }
      if (Math.abs(uz) < 1e-9) { if (Math.abs(lz) > c.hz) return -1; }
      else {
        let a = (-c.hz - lz) / uz, b = (c.hz - lz) / uz, s = -1;
        if (a > b) { const t = a; a = b; b = t; s = 1; }
        if (a > t0) { t0 = a; ax = 0; az = s; } if (b < t1) t1 = b;
      }
      if (t0 > t1) return -1;
      n.nx = ax * c.c + az * c.s; n.nz = -ax * c.s + az * c.c;
      return t0;
    }
    const a = dx * dx + dz * dz, b = rx * dx + rz * dz, q = rx * rx + rz * rz - c.hx * c.hx;
    if (q < 0) return 0;
    const D = b * b - a * q;
    if (D < 0 || a < 1e-12) return -1;
    const t = (-b - Math.sqrt(D)) / a;
    if (t < 0 || t > 1) return -1;
    n.nx = (rx + dx * t) / c.hx; n.nz = (rz + dz * t) / c.hx;
    return t;
  }
  private rayStamp: Collider[] = [];
  /** 3D ray against obstacles and terrain. t = 1 means a clear path. */
  ray(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mask: number, ground = true): Hit {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const h: Hit = { t: 1, x: x1, y: y1, z: z1, col: null, nx: 0, nz: 0 };
    const n = { nx: 0, nz: 0 };
    const st = ++this.stamp;
    // search the grid cells along the way
    const steps = Math.max(1, Math.ceil(len / (CELL * 0.5)));
    let lastI = -1, lastJ = -1;
    this.rayStamp.length = 0;
    for (let k = 0; k <= steps; k++) {
      const px = x0 + (dx * k) / steps, pz = z0 + (dz * k) / steps;
      const i = Math.floor((px + EXT) / CELL), j = Math.floor((pz + EXT) / CELL);
      if (i === lastI && j === lastJ) continue;
      for (let jj = lastJ < 0 ? j : Math.min(j, lastJ); jj <= (lastJ < 0 ? j : Math.max(j, lastJ)); jj++)
        for (let ii = lastI < 0 ? i : Math.min(i, lastI); ii <= (lastI < 0 ? i : Math.max(i, lastI)); ii++) {
          if (ii < 0 || jj < 0 || ii >= CN || jj >= CN) continue;
          for (const c of this.cells[jj * CN + ii]) {
            if (c.stamp === st) continue;
            c.stamp = st;
            if (!(c.mask & mask)) continue;
            const t = this.rayCol(c, x0, z0, dx, dz, n);
            if (t < 0 || t >= h.t) continue;
            const y = y0 + dy * t;
            if (y < c.y0) continue;
            if (y > c.y1) {
              // entering from above? Only matters for steep rays
              if (dy >= 0) continue;
              const ty = (c.y1 - y0) / dy;
              if (ty > 1 || ty <= t || ty >= h.t) continue;
              const px2 = x0 + dx * ty - c.x, pz2 = z0 + dz * ty - c.z;
              if (c.box ? Math.abs(px2 * c.c - pz2 * c.s) > c.hx || Math.abs(px2 * c.s + pz2 * c.c) > c.hz : Math.hypot(px2, pz2) > c.hx) continue;
              h.t = ty; h.col = c; h.nx = 0; h.nz = 0;
              continue;
            }
            h.t = t; h.col = c; h.nx = n.nx; h.nz = n.nz;
          }
        }
      lastI = i; lastJ = j;
    }
    if (ground) {
      const gs = Math.max(1, Math.ceil(len * h.t / 0.9));
      for (let k = 1; k <= gs; k++) {
        const t = (h.t * k) / gs;
        if (y0 + dy * t < this.h(x0 + dx * t, z0 + dz * t)) {
          if (t < h.t || !h.col) { h.t = t; h.col = null; h.nx = 0; h.nz = 0; if (t >= 1) h.t = 0.9999; }
          break;
        }
      }
    }
    h.x = x0 + dx * h.t; h.y = y0 + dy * h.t; h.z = z0 + dz * h.t;
    return h;
  }
  los(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    return this.ray(x0, y0, z0, x1, y1, z1, SIGHT).t >= 0.999;
  }

  /** Sight all around: out[i] = distance in direction i/n · 2π (yaw). */
  visibility(x: number, y: number, z: number, maxR: number, out: Float32Array) {
    const n = out.length, TA = Math.PI * 2;
    out.fill(maxR);
    const nn = { nx: 0, nz: 0 };
    for (const c of this.near(x, z, maxR, this.tmp)) {
      if (!(c.mask & SIGHT) || c.y1 < y || c.y0 > y) continue;
      const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
      let a0 = 0, cnt = n;
      if (d > c.r + 0.05) {
        const half = Math.asin(Math.min(1, c.r / d)), a = Math.atan2(dx, dz);
        a0 = Math.floor(((a - half) / TA) * n) - 1; cnt = Math.ceil((half * 2 / TA) * n) + 3;
      }
      for (let k = 0; k < cnt && k < n; k++) {
        const i = (((a0 + k) % n) + n) % n, an = (i / n) * TA;
        const t = this.rayCol(c, x, z, Math.sin(an) * maxR, Math.cos(an) * maxR, nn);
        if (t >= 0 && t * maxR < out[i]) out[i] = t * maxR;
      }
    }
    // terrain: an edge hides what lies lower behind it
    for (let i = 0; i < n; i += 2) {
      const an = (i / n) * TA, sx = Math.sin(an), sz = Math.cos(an);
      const lim = Math.min(maxR, Math.max(out[i], out[(i + 1) % n]));
      let slope = -99, blocked = maxR;
      for (let r = 2; r < lim; r += 1.6) {
        const g = this.h(x + sx * r, z + sz * r);
        const top = (g + 1.2 - y) / r;
        if (top < slope - 0.02) { blocked = r - 0.8; break; }
        slope = Math.max(slope, (g - y) / r);
      }
      if (blocked < out[i]) out[i] = blocked;
      if (blocked < out[i + 1]) out[i + 1] = blocked;
    }
  }

  // ---- Path finding ---------------------------------------------------------
  bakeNav() {
    const p: Collider[] = [];
    for (let j = 0; j < NAV; j++) for (let i = 0; i < NAV; i++) {
      const x = i - HALF + 0.5, z = j - HALF + 0.5, y = this.h(x, z);
      let b = i < 1 || j < 1 || i >= NAV - 1 || j >= NAV - 1 || this.slope(x, z) > 0.95 || this.waterDepth(x, z) > 1.1;
      if (!b) for (const c of this.near(x, z, 0.52, p)) {
        if (!(c.mask & MOVE) || c.y1 < y + 0.35 || c.y0 > y + 1.7) continue;
        const dx = x - c.x, dz = z - c.z;
        const d = c.box ? Math.hypot(Math.max(0, Math.abs(dx * c.c - dz * c.s) - c.hx), Math.max(0, Math.abs(dx * c.s + dz * c.c) - c.hz)) : Math.hypot(dx, dz) - c.hx;
        if (d < (c.box && Math.min(c.hx, c.hz) < 0.12 ? 0.5 : 0.4)) { b = true; break; } // thin fences must not slip between two cells
      }
      this.blocked[j * NAV + i] = b ? 1 : 0;
    }
    this.clear.fill(6);
    const q: number[] = [];
    this.areas.clear();
    for (let k = 0; k < NAV * NAV; k++) if (this.blocked[k]) { this.clear[k] = 0; q.push(k); }
    for (let qi = 0; qi < q.length; qi++) {
      const k = q[qi], d = this.clear[k] + 1, i = k % NAV, j = (k / NAV) | 0;
      if (d >= 6) continue;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= NAV || b >= NAV) continue;
        const m = b * NAV + a;
        if (this.clear[m] > d) { this.clear[m] = d; q.push(m); }
      }
    }
  }
  /** Closes ground that the tide has taken. Cheap enough to be called while a raid is running. */
  flood() {
    for (let k = 0; k < NAV * NAV; k++) if (!this.blocked[k] && this.waterDepth((k % NAV) - HALF + 0.5, ((k / NAV) | 0) - HALF + 0.5) > 1.1) { this.blocked[k] = 1; this.clear[k] = 0; }
    this.areas.clear();
  }
  /** Marks the largest connected area where every spot can be reached. */
  mainArea(): (x: number, z: number, r: number) => boolean {
    const lab = new Int32Array(NAV * NAV), size = [0];
    const st: number[] = [];
    for (let k = 0; k < NAV * NAV; k++) {
      if (this.blocked[k] || lab[k]) continue;
      const id = size.length; size.push(0); lab[k] = id; st.push(k);
      while (st.length) {
        const q = st.pop()!, i = q % NAV; size[id]++;
        for (const m of [i > 0 ? q - 1 : -1, i < NAV - 1 ? q + 1 : -1, q - NAV, q + NAV]) if (m >= 0 && m < lab.length && !this.blocked[m] && !lab[m]) { lab[m] = id; st.push(m); }
      }
    }
    let main = 1;
    for (let i = 1; i < size.length; i++) if (size[i] > size[main]) main = i;
    return (x, z, r) => {
      for (let j = Math.floor(z - r); j <= z + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++)
        if (Math.hypot(i + 0.5 - x, j + 0.5 - z) <= r && lab[this.idx(i + 0.5, j + 0.5)] === main) return true;
      return false;
    };
  }
  private idx(x: number, z: number) {
    return clamp(Math.floor(z + HALF), 0, NAV - 1) * NAV + clamp(Math.floor(x + HALF), 0, NAV - 1);
  }
  walkable(x: number, z: number, clear = 1) { return this.clear[this.idx(x, z)] >= clear; }
  nearestFree(x: number, z: number, clear = 1): { x: number; z: number } | null {
    if (this.walkable(x, z, clear)) return { x, z };
    for (let r = 1; r < 14; r++) {
      let best: { x: number; z: number } | null = null, bd = 1e9;
      for (let k = 0; k < r * 8; k++) {
        const a = (k / (r * 8)) * Math.PI * 2, px = Math.floor(x + Math.sin(a) * r) + 0.5, pz = Math.floor(z + Math.cos(a) * r) + 0.5;
        const d = Math.hypot(px - x, pz - z);
        if (d < bd && this.walkable(px, pz, clear)) { bd = d; best = { x: px, z: pz }; }
      }
      if (best) return best;
    }
    return null;
  }
  /** Can the straight line be walked? */
  walkLine(x0: number, z0: number, x1: number, z1: number, clear = 1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.45);
    // shoulders need room as well: a line that only just clears the end of a wall gets people stuck on it
    const sx = clear > 1 || d < 0.01 ? 0 : ((z1 - z0) / d) * 0.3, sz = clear > 1 || d < 0.01 ? 0 : ((x0 - x1) / d) * 0.3;
    for (let k = 1; k < n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n;
      if (!this.walkable(x, z, clear) || (clear === 1 && (!this.walkable(x + sx, z + sz, 1) || !this.walkable(x - sx, z - sz, 1)))) return false;
    }
    return true;
  }
  private g = new Float32Array(NAV * NAV);
  private from = new Int32Array(NAV * NAV);
  private seen = new Uint32Array(NAV * NAV);
  private run = 0;
  private heapK = new Int32Array(NAV * NAV * 2);
  private heapF = new Float32Array(NAV * NAV * 2);
  private areas = new Map<number, Int32Array>();
  /** Labels connected ground for a given width, so that nobody searches the whole map for a way that does not exist. */
  private area(clear: number): Int32Array {
    let L = this.areas.get(clear); if (L) return L;
    L = new Int32Array(NAV * NAV); this.areas.set(clear, L); const st: number[] = []; let id = 0;
    for (let k = 0; k < L.length; k++) {
      if (L[k] || this.clear[k] < clear) continue;
      L[k] = ++id; st.push(k);
      while (st.length) { const q = st.pop()!, i = q % NAV; for (const m of [i > 0 ? q - 1 : -1, i < NAV - 1 ? q + 1 : -1, q - NAV, q + NAV]) if (m >= 0 && m < L.length && !L[m] && this.clear[m] >= clear) { L[m] = id; st.push(m); } }
    }
    return L;
  }
  /** The spot closest to (x, z) that can be reached from `from`. */
  private reachable(from: { x: number; z: number }, to: { x: number; z: number }, clear: number): { x: number; z: number } | null {
    const L = this.area(clear), id = L[this.idx(from.x, from.z)]; if (!id || L[this.idx(to.x, to.z)] === id) return to;
    for (let r = 1; r < 40; r++) { let b: { x: number; z: number } | null = null, bd = 1e9; for (let k = 0; k < r * 8; k++) { const a = (k / (r * 8)) * Math.PI * 2, x = Math.floor(to.x + Math.sin(a) * r) + 0.5, z = Math.floor(to.z + Math.cos(a) * r) + 0.5, d = Math.hypot(x - to.x, z - to.z); if (d < bd && Math.abs(x) < HALF && Math.abs(z) < HALF && L[this.idx(x, z)] === id) { bd = d; b = { x, z }; } } if (b) return b; }
    return null;
  }
  /** Someone pressed against a wall stands off the grid: the closest cell on their own side, not the one behind the wall. */
  private stepOff(x: number, z: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, bd = 9; const i0 = Math.floor(x), j0 = Math.floor(z), y = this.h(x, z);
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const px = i0 + i + 0.5, pz = j0 + j + 0.5, d = Math.hypot(px - x, pz - z);
      if (d < bd && this.walkable(px, pz, 1) && !this.ray(x, y + 0.45, z, px, this.h(px, pz) + 0.45, pz, MOVE, false).col) { bd = d; best = { x: px, z: pz }; }
    }
    return best;
  }
  path(x0: number, z0: number, x1: number, z1: number, clear = 1, cost?: (x: number, z: number) => number): { x: number; z: number }[] | null {
    if (!this.walkable(x0, z0, 1)) { const s = this.stepOff(x0, z0); if (s) { const p = this.path(s.x, s.z, x1, z1, clear, cost); return p && [s, ...p]; } }
    const a = this.nearestFree(x0, z0, clear) ?? this.nearestFree(x0, z0, 1), b1 = this.nearestFree(x1, z1, clear);
    if (!a || !b1) return null;
    const b = this.reachable(a, b1, clear); if (!b) return null;
    if (!cost && this.walkLine(a.x, a.z, b.x, b.z, clear)) return [b];
    const S = this.idx(a.x, a.z), T = this.idx(b.x, b.z), run = ++this.run, K = this.heapK, F = this.heapF;
    const ti = T % NAV, tj = (T / NAV) | 0;
    let hn = 0, pops = 0;
    const push = (k: number, f: number) => {
      let i = hn++;
      while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= f) break; K[i] = K[p]; F[i] = F[p]; i = p; }
      K[i] = k; F[i] = f;
    };
    const est = (k: number) => {
      const di = Math.abs((k % NAV) - ti), dj = Math.abs(((k / NAV) | 0) - tj);
      return (Math.max(di, dj) + 0.41 * Math.min(di, dj)) * 1.08;
    };
    this.g[S] = 0; this.from[S] = -1; this.seen[S] = run; push(S, est(S));
    let best = S, bestE = est(S), found = false;
    while (hn > 0 && pops++ < 140000) {
      const k = K[0], kf = F[0];
      hn--;
      if (hn > 0) {
        const lk = K[hn], lf = F[hn];
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= hn) break;
          if (c + 1 < hn && F[c + 1] < F[c]) c++;
          if (F[c] >= lf) break;
          K[i] = K[c]; F[i] = F[c]; i = c;
        }
        K[i] = lk; F[i] = lf;
      }
      if (k === T) { best = k; found = true; break; }
      const gk = this.g[k], e = est(k);
      if (kf > gk + e + 0.01) continue;
      if (e < bestE) { bestE = e; best = k; }
      const i = k % NAV, j = (k / NAV) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= NAV || jj >= NAV) continue;
        const m = jj * NAV + ii;
        if (this.clear[m] < clear && !(k === S && this.clear[m] > 0)) continue;
        if (di && dj && (this.blocked[j * NAV + ii] || this.blocked[jj * NAV + i])) continue;
        let w = di && dj ? 1.414 : 1;
        if (this.clear[m] === clear) w += 0.35;
        if (cost) w += cost(ii - HALF + 0.5, jj - HALF + 0.5);
        const ng = gk + w;
        if (this.seen[m] === run && this.g[m] <= ng) continue;
        this.seen[m] = run; this.g[m] = ng; this.from[m] = k;
        if (hn < K.length - 1) push(m, ng + est(m));
      }
    }
    if (!found && best === S) return null;
    const pts: { x: number; z: number }[] = [];
    for (let k = best; k >= 0 && k !== S; k = this.from[k]) pts.push({ x: (k % NAV) - HALF + 0.5, z: ((k / NAV) | 0) - HALF + 0.5 });
    pts.reverse();
    // smooth the path
    const out: { x: number; z: number }[] = [];
    let cx = x0, cz = z0, i = 0;
    while (i < pts.length) {
      let j = Math.min(pts.length - 1, i + 24);
      while (j > i && !this.walkLine(cx, cz, pts[j].x, pts[j].z, clear)) j = j - i > 6 ? j - 3 : j - 1;
      out.push(pts[j]); cx = pts[j].x; cz = pts[j].z; i = j + 1;
    }
    return out;
  }
}
