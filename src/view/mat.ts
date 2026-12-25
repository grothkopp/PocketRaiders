import * as THREE from 'three';
import { Rng } from '../core/math';

export const VIS_N = 512;
export const MAX_L = 8;

/** Tileable helper texture: r = clouds, g = grain, b = vertical streaks, a = cracks. */
function noiseTex() {
  const N = 256, d = new Uint8Array(N * N * 4), r = new Rng(5);
  const lat = (n: number) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r.next(); return a; };
  const per = (a: Float32Array, nx: number, u: number, v: number) => {
    const x = u * nx, y = v * nx, i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const g = (p: number, q: number) => a[(((q % nx) + nx) % nx) * nx + (((p % nx) + nx) % nx)];
    return (g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy;
  };
  /** Periodic gradient noise, 0..1. Unlike value noise it shows no grid. */
  const grad = (a: Float32Array, nx: number, u: number, v: number) => {
    const x = u * nx, y = v * nx, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const g = (p: number, q: number, dx: number, dy: number) => { const t = a[(((q % nx) + nx) % nx) * nx + (((p % nx) + nx) % nx)] * 6.2831853; return Math.cos(t) * dx + Math.sin(t) * dy; };
    return 0.5 + 0.75 * ((g(i, j, fx, fy) * (1 - sx) + g(i + 1, j, fx - 1, fy) * sx) * (1 - sy) + (g(i, j + 1, fx, fy - 1) * (1 - sx) + g(i + 1, j + 1, fx - 1, fy - 1) * sx) * sy);
  };
  const L = [4, 8, 16, 32, 64, 128].map((n) => [n, lat(n)] as const);
  const cells: [number, number][] = [];
  for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) cells.push([(i + r.next()) / 9, (j + r.next()) / 9]);
  const st = lat(64), st2 = lat(8);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, k = (y * N + x) * 4;
    let f = 0, a = 0.5, s = 0;
    for (let o = 0; o < 6; o++) { f += grad(L[o][1], L[o][0], u, v) * a; s += a; a *= 0.6; }
    const wu = u + (per(L[3][1], 32, u, v) - 0.5) * 0.05, wv = v + (per(L[3][1], 32, v, u) - 0.5) * 0.05;
    let d1 = 9, d2 = 9;
    const ci = Math.floor(wu * 9), cj = Math.floor(wv * 9);
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const c = cells[(((cj + q) % 9 + 9) % 9) * 9 + (((ci + p) % 9 + 9) % 9)];
      let dx = Math.abs(c[0] - wu), dy = Math.abs(c[1] - wv); dx = Math.min(dx, Math.abs(1 - dx)); dy = Math.min(dy, Math.abs(1 - dy));
      const e = Math.hypot(dx, dy); if (e < d1) { d2 = d1; d1 = e; } else if (e < d2) d2 = e;
    }
    d[k] = Math.max(0, Math.min(1, 0.5 + (f / s - 0.5) * 1.7)) * 255;
    d[k + 1] = (per(L[5][1], 128, u, v) * 0.5 + r.next() * 0.5) * 255;
    const sx = Math.floor(u * 64), fx = u * 64 - sx;
    d[k + 2] = (st[sx] * (1 - fx) + st[(sx + 1) % 64] * fx) * (0.45 + 0.55 * per(st2, 8, u, v)) * 255;
    d[k + 3] = Math.min(1, (d2 - d1) * 42) * 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Loose stones and clods as a height field, used for relief on the ground. r = stones, g = clods, b = scratches, a = short turf from above. */
function gritTex() {
  const N = 512, h = new Float32Array(N * N), c = new Float32Array(N * N), l = new Float32Array(N * N), f = new Float32Array(N * N), r = new Rng(17), d = new Uint8Array(N * N * 4);
  const stamp = (n: number, r0: number, r1: number, to: Float32Array, a: number) => { for (let i = 0; i < n; i++) { const x = r.next() * N, y = r.next() * N, q = r0 + (r1 - r0) * r.next() ** 3, sq = r.range(0.6, 1), an = r.range(0, 3.14), cs = Math.cos(an), sn = Math.sin(an), k = Math.ceil(q); for (let b = -k; b <= k; b++) for (let e = -k; e <= k; e++) { const u = (e * cs + b * sn) / q, v = (b * cs - e * sn) / (q * sq), w = u * u + v * v; if (w >= 1) continue; const id = ((Math.floor(y + b) + N) % N) * N + ((Math.floor(x + e) + N) % N); to[id] = Math.max(to[id], Math.sqrt(1 - w) * a * (0.5 + q / r1)); } } };
  stamp(3400, 1.1, 3, h, 0.5); stamp(900, 2.4, 11, h, 0.75); stamp(260, 10, 30, c, 0.5); stamp(1500, 4, 10, c, 0.22); stamp(5200, 1.2, 2.6, c, 0.2);
  for (let i = 0; i < 15000; i++) { // blades lie over each other, the last ones are the brightest
    let x = r.next() * N, y = r.next() * N, a = r.range(0, 6.28); const n = r.int(7, 17), k = (0.25 + 0.6 * (i / 15000)) * r.range(0.7, 1.15), b = r.range(-0.09, 0.09);
    for (let j = 0; j < n; j++) { a += b; x += Math.cos(a); y += Math.sin(a); const v = k * (0.55 + 0.45 * (j / n)), X = Math.floor(x) & (N - 1), Y = Math.floor(y) & (N - 1); f[Y * N + X] = v; if (j < n * 0.6) f[Y * N + ((X + 1) & (N - 1))] = v * 0.86; }
  }
  for (let i = 0; i < 240; i++) { let x = r.next() * N, y = r.next() * N, a = r.range(0, 6.28); const n = r.int(16, 92), k = r.range(0.25, 0.9); for (let j = 0; j < n; j++) { a += r.range(-0.12, 0.12); x += Math.cos(a); y += Math.sin(a); l[((Math.floor(y) % N) + N) % N * N + (((Math.floor(x) % N) + N) % N)] = k; } }
  for (let i = 0; i < N * N; i++) { d[i * 4] = Math.min(1, h[i]) * 255; d[i * 4 + 1] = Math.min(1, c[i] + r.next() * 0.06) * 255; d[i * 4 + 2] = l[i] * 255; d[i * 4 + 3] = Math.min(1, f[i]) * 255; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** What the player can see as a picture: angle to the right, distance upwards. Painted and blurred here, so that a pixel needs a single look-up. */
const VIS_R = 80, VIS_FAR = 40, visPic = new Uint8Array(VIS_N * VIS_R).fill(255), visRow = new Float32Array(VIS_N), visTmp = new Float32Array(VIS_N);
export const visTex = new THREE.DataTexture(visPic, VIS_N, VIS_R, THREE.RedFormat, THREE.UnsignedByteType);
visTex.wrapS = THREE.RepeatWrapping; visTex.magFilter = visTex.minFilter = THREE.LinearFilter; visTex.needsUpdate = true;
/** Turns the free distance per direction into that picture. The further away, the wider the soft edge. */
export function paintSight(free: Float32Array) {
  const N = VIS_N;
  for (let j = 0; j < VIS_R; j++) {
    const r = ((j + 0.5) / VIS_R) * VIS_FAR, o = j * N; let lo = 1;
    for (let i = 0; i < N; i++) { let q = (r - free[i] - 0.2) / 1.5; q = q < 0 ? 0 : q > 1 ? 1 : q; const v = 1 - q * q * (3 - 2 * q); visRow[i] = v; if (v < lo) lo = v; }
    if (lo === 1) { visPic.fill(255, o, o + N); continue; }
    const w = Math.max(1, Math.min(22, Math.round(((0.42 + r * 0.022) / (6.2831853 * r)) * N))), k = 1 / (w * 2 + 1);
    for (let pass = 0; pass < 2; pass++) { // two running averages make a smooth ramp
      const a = pass ? visTmp : visRow, b = pass ? visRow : visTmp; let s = 0;
      for (let i = -w; i <= w; i++) s += a[(i + N) % N];
      for (let i = 0; i < N; i++) { b[i] = s * k; s += a[(i + w + 1) % N] - a[(i - w + N) % N]; }
    }
    for (let i = 0; i < N; i++) visPic[o + i] = visRow[i] * 255 + 0.5;
  }
  visTex.needsUpdate = true;
}

const v3 = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());
const v4 = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
/** Uniforms shared by every material in the scene. */
export const U = {
  uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3() }, uVis: { value: visTex }, uVisOn: { value: 1 }, uNoise: { value: null as THREE.Texture | null }, uGrit: { value: null as THREE.Texture | null },
  uFogCol: { value: new THREE.Color(0x555555) }, uFog: { value: new THREE.Vector4(14, 40, -99, 0.1) }, uCine: { value: 0 },
  uDust: { value: new THREE.Color(0x8a7a60) }, uDustA: { value: 0.3 }, uWet: { value: 0 },
  uIn: { value: new THREE.Vector4() }, uInCS: { value: new THREE.Vector4(1, 0, 0, 0) },
  uCut: { value: new THREE.Vector4(0, 0, 1, 0) }, uRes: { value: new THREE.Vector2(1, 1) },
  uLp: { value: v4(MAX_L) }, uLc: { value: v4(MAX_L) }, uLd: { value: v4(MAX_L) }, uLn: { value: 0 },
  uDetail: { value: 1 }, uWind: { value: 1 }, uPush: { value: v4(6) },
};
/** Reads the cloud channel of the noise texture the way the shader does, so that plants grow where the ground is green. */
export function cloudAt(u: number, v: number) {
  const t = U.uNoise.value!.image as unknown as { data: Uint8Array; width: number }, N = t.width, x = u * N - 0.5, y = v * N - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, g = (p: number, q: number) => t.data[((q & (N - 1)) * N + (p & (N - 1))) * 4] / 255;
  return (g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy;
}
export function initShared() { if (!U.uNoise.value) { U.uNoise.value = noiseTex(); U.uGrit.value = gritTex(); } }

const VERT_HEAD = /* glsl */ `
varying vec3 vW; varying vec3 vP; varying vec2 vM;
attribute vec2 aM;
uniform float uTime; uniform float uWind; uniform vec4 uPush[6];
`;
// aM.x: 0 stone 1 metal 2 wood 3 foliage 4 glow 5 cloth 6 glass, aM.y: amount of sway or glow
const VERT_SWAY = /* glsl */ `
vM = aM; vP = position;
#ifdef SWAY
if (aM.x > 2.5 && aM.x < 3.5) {
  #ifdef USE_INSTANCING
  vec3 sw = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
  vec3 sw = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif
  float g = sin(uTime * 1.3 + sw.x * 0.35 + sw.z * 0.2) * 0.6 + sin(uTime * 3.1 + sw.x * 1.7 + sw.z * 1.1) * 0.25;
  vec2 off = vec2(g, g * 0.4) * 0.10 * uWind * aM.y;
  for (int i = 0; i < 6; i++) { vec2 d = sw.xz - uPush[i].xz; float l = length(d); if (uPush[i].w > 0.0 && l < 1.3) off += normalize(d + 0.001) * (1.3 - l) * 0.45 * aM.y * uPush[i].w; }
  transformed.xz += off; transformed.y -= length(off) * 0.3;
}
#endif
`;
const VERT_POS = /* glsl */ `
{ vec4 w4 = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
w4 = instanceMatrix * w4;
#endif
vW = (modelMatrix * w4).xyz; }
`;
export const FRAG_LIB = /* glsl */ `
varying vec3 vW; varying vec3 vP; varying vec2 vM;
uniform float uTime; uniform vec3 uPlayer; uniform sampler2D uVis; uniform float uVisOn; uniform sampler2D uNoise; uniform vec3 uFogCol; uniform vec4 uFog; uniform float uCine;
uniform vec3 uDust; uniform float uDustA; uniform float uWet; uniform vec4 uIn; uniform vec4 uInCS; uniform vec4 uCut; uniform vec2 uRes; uniform float uDetail;
uniform vec4 uLp[${MAX_L}]; uniform vec4 uLc[${MAX_L}]; uniform vec4 uLd[${MAX_L}]; uniform int uLn;
float bayer(vec2 p) { vec2 q = floor(mod(p, 4.0)); float a = mod(q.x + q.y * 2.0, 4.0); float b = mod(floor(q.x * 0.5) + q.y + q.x * 3.0, 4.0); return fract((a * 4.0 + b) / 16.0 + 0.03); }
float hash1(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float visAt(vec3 w) {
  vec2 d = w.xz - uPlayer.xz; float r = length(d);
  return texture2D(uVis, vec2(atan(d.x, d.y) / 6.2831853 + ${(0.5 / VIS_N).toFixed(6)}, r / ${VIS_FAR}.0)).r;
}
vec3 dynLight(vec3 w, vec3 n, float seen) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${MAX_L}; i++) {
    if (i >= uLn) break;
    vec3 d = uLp[i].xyz - w; float l = length(d); float R = uLp[i].w;
    if (l > R) continue;
    float k = 1.0 - l / R; k *= k; d /= l;
    if (uLd[i].w > -0.99) { float c = dot(-d, uLd[i].xyz); k *= smoothstep(uLd[i].w, mix(uLd[i].w, 1.0, 0.6), c); }
    k *= 0.35 + 0.65 * max(0.0, dot(n, d));
    s += uLc[i].rgb * k * mix(1.0, seen, uLc[i].w);
  }
  return s;
}
`;
const FRAG_CUT = /* glsl */ `
#ifndef NOCUT
{
  float by = bayer(gl_FragCoord.xy);
  vec2 q = vW.xz - uIn.xy; vec2 l = vec2(q.x * uInCS.x - q.y * uInCS.y, q.x * uInCS.y + q.y * uInCS.x);
  if (uInCS.w > 0.01 && abs(l.x) < uIn.z && abs(l.y) < uIn.w && vW.y > uInCS.z && uInCS.w > by) discard;
  if (uCut.w > 0.0 && vW.y > uPlayer.y + 2.1) {
    float dep = 1.0 / gl_FragCoord.w; float t = dep / uCut.z;
    if (t < 0.97) { vec2 s = (gl_FragCoord.xy - uCut.xy) / uRes.y; float rad = mix(1.6, 0.17, smoothstep(0.42, 0.86, t)); if (!gl_FrontFacing) rad = max(rad, 0.75); float e = smoothstep(rad, rad * 0.72, length(s * vec2(0.85, 1.0))); if (e * uCut.w > by) discard; }
  }
}
#endif
#ifdef HILLCUT
if (uCut.w > 0.0 && vW.y > uPlayer.y + 0.7) { // a ridge between the camera and the player opens up
  float t = 1.0 / gl_FragCoord.w / uCut.z; vec2 s = (gl_FragCoord.xy - uCut.xy) / uRes.y;
  if (t < 0.965 && smoothstep(0.2, 0.13, length(s * vec2(0.85, 1.0))) * uCut.w > bayer(gl_FragCoord.xy)) discard;
}
#endif
#ifdef FADE
if (uFade < 0.99 && uFade <= bayer(gl_FragCoord.xy)) discard;
#endif
`;
const FRAG_DETAIL = /* glsl */ `
#ifdef LOCAL
#define DUSTK 0.3
#else
#define DUSTK 1.0
#endif
#ifdef FLAT_SHADED
vec3 wn = normalize(cross(dFdx(vW), dFdy(vW)));
#else
vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix) * (gl_FrontFacing ? 1.0 : -1.0);
#endif
#ifdef LOCAL
vec3 tp = vP * 1.7 + 3.0, tn = normalize(cross(dFdx(vP), dFdy(vP))); // painted onto the body, so it does not swim when the body turns
#else
vec3 tp = vW, tn = wn;
#endif
vec2 tuv = abs(tn.y) > 0.6 ? tp.xz : (abs(tn.x) > abs(tn.z) ? tp.zy : tp.xy);
float al = dot(vW.xz, normalize(vec2(wn.z, -wn.x) + 1e-4)); float bh = 0.0; // bh: relief in metres
vec4 n1 = texture2D(uNoise, tuv * 0.11), n2 = texture2D(uNoise, tuv * 0.53 + 0.3);
float mid = vM.x; float gloss = 0.0;
if (mid < 0.5) {
  float st = (1.0 - abs(wn.y)) * smoothstep(0.35, 0.8, n2.b * (0.6 + n1.r));
  diffuseColor.rgb *= 0.72 + 0.5 * n1.r + 0.14 * (n2.g - 0.5) - 0.32 * st;
  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.05, 0.3, n1.a)); 
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.84, 0.6), smoothstep(0.55, 0.8, n1.r) * 0.55);
  bh = n2.r * 0.03 + n2.g * 0.004 - 0.02 * (1.0 - smoothstep(0.0, 0.2, n1.a));
  #ifndef LOCAL
  if (vM.y > 1.5) {
    if (vM.y < 2.5) { // bricks where the plaster has come off
      vec2 q = vec2(al / 0.40, vW.y / 0.165), fw = fwidth(q); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = fract(q), e = min(f, 1.0 - f) * vec2(0.40, 0.165);
      float seen = 1.0 - smoothstep(0.25, 0.8, max(fw.x, fw.y)), mo = (1.0 - smoothstep(0.004, 0.022, min(e.x, e.y))) * seen;
      float bare = smoothstep(0.485, 0.54, n1.r * 0.72 + n2.r * 0.3) * (1.0 - step(0.6, abs(wn.y)));
      vec3 bc = mix(vec3(0.23, 0.085, 0.05), vec3(0.15, 0.075, 0.055), hash1(floor(q))) * (0.7 + 0.45 * hash1(floor(q) + 7.0) * seen + 0.3 * n2.r);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(bc, vec3(0.17, 0.15, 0.125), mo), bare * 0.94);
      bh = mix(bh + 0.03, 0.006 * (1.0 - mo) + n2.r * 0.02, bare);
    } else if (vM.y < 3.5) { // concrete slabs with open joints and rust running down
      vec2 q = vec2(al / 2.8, vW.y / 1.5), fw = fwidth(q), f = fract(q), e = min(f, 1.0 - f) * vec2(2.8, 1.5); float jt = (1.0 - smoothstep(0.008, 0.03 + fw.y, min(e.x, e.y))) * (1.0 - step(0.6, abs(wn.y)));
      diffuseColor.rgb *= (1.0 + 0.2 * st) * (0.88 + 0.2 * hash1(floor(q))) * (1.0 - 0.45 * jt); bh -= jt * 0.015;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.075, 0.035), smoothstep(0.62, 0.85, n1.b * (0.55 + 0.6 * n2.r)) * (1.0 - f.y) * 0.45 * (1.0 - abs(wn.y)));
    } else { // roof tiles in rows
      vec2 q = vec2(al / 0.26, vW.y / 0.14), fw = fwidth(q); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = fract(q); float seen = 1.0 - smoothstep(0.3, 0.9, max(fw.x, fw.y)), h = hash1(floor(q));
      diffuseColor.rgb *= mix(1.0, (0.8 + 0.3 * h) * mix(0.55, 1.0, smoothstep(0.0, 0.2, f.y)) * mix(0.7, 1.18, sin(f.x * 2.6 + 0.35)), seen);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.065, 0.028), smoothstep(0.52, 0.7, n1.r * 0.6 + n2.r * 0.5) * 0.7); // moss
      bh = n2.r * 0.01;
    }
  }
  #endif
} else if (mid < 1.5 && vM.y > 4.5) { // glass, dusty at the edges, cracked here and there
  diffuseColor.rgb = mix(diffuseColor.rgb, uDust * 0.5, 0.15 + 0.35 * smoothstep(0.4, 0.75, n2.r)) + (1.0 - smoothstep(0.0, 0.05, texture2D(uNoise, tuv * 0.3 + 0.1).a)) * 0.05; gloss = 1.6;
} else if (mid < 1.5) {
  float ru = smoothstep(0.5, 0.72, n1.r * 0.75 + n2.r * 0.35 + (n2.b - 0.4) * 0.22 * (1.0 - abs(wn.y)));
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.82 + 0.3 * n2.r), vec3(0.20, 0.085, 0.035) * (0.6 + 0.9 * n2.g), ru * 0.85);
  #ifdef LOCAL
  if (vM.y > 1.5) { // armour plates with rivets along the joints
    vec2 pv = (tuv - 3.0) / 1.7 + 20.0; float rw = floor(pv.y / 0.6); pv.x += hash1(vec2(rw, 3.0)) * 0.6; vec2 q = vec2(pv.x / 0.92, pv.y / 0.6), f = fract(q), e = min(f, 1.0 - f) * vec2(0.92, 0.6); float d = min(e.x, e.y), jt = 1.0 - smoothstep(0.004, 0.020, d);
    vec2 rv = abs(fract(pv / 0.11) - 0.5) * 0.11; float rb = (1.0 - smoothstep(0.012, 0.022, length(rv))) * smoothstep(0.025, 0.035, d) * (1.0 - smoothstep(0.075, 0.09, d));
    diffuseColor.rgb *= (0.86 + 0.26 * hash1(floor(q))) * (1.0 - 0.6 * jt) * (1.0 + 0.45 * rb);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.028, 0.022), smoothstep(0.5, 0.95, n2.b * (0.6 + 0.6 * n1.r)) * 0.5 * (1.0 - abs(tn.y))); // oil that ran down
  }
  #endif
  gloss = (1.0 - ru) * 0.9 + 0.08; bh = ru * 0.008 + n2.g * 0.003 * ru;
  float ch = smoothstep(0.66, 0.7, n2.r * 0.8 + n1.r * 0.25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.235, 0.22), ch * (1.0 - ru) * 0.45); // paint chipped down to bare metal
} else if (mid < 2.5) {
  vec2 wq = tuv; if (vM.y > 9.0) { vec2 dr = vec2(sin(vM.y - 10.0), cos(vM.y - 10.0)); wq = vec2(abs(wn.y) > 0.6 ? tp.x * dr.y - tp.z * dr.x : tp.y * 0.12, dot(tp.xz, dr)); }
  float gn = texture2D(uNoise, wq * vec2(0.9, 0.12)).b; diffuseColor.rgb *= 0.58 + 0.66 * gn + 0.25 * n1.r; bh = gn * 0.004;
} else if (mid > 4.5 && mid < 5.5) {
  diffuseColor.rgb *= 0.78 + 0.35 * n2.r + 0.12 * (n2.g - 0.5); bh = n2.r * 0.02;
}
if (mid < 2.5 || mid > 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.6 + 0.6 * n2.r), smoothstep(0.55, 0.95, wn.y) * uDustA * DUSTK * smoothstep(0.25, 0.65, n1.r));
#ifndef LOCAL
diffuseColor.rgb *= 1.0 - uWet * 0.35; gloss = max(gloss, uWet * 0.55 * (0.4 + 0.6 * wn.y) * n1.r); bh *= 1.0 - uWet * 0.3;
#else
bh *= 0.5;
#endif
if (!gl_FrontFacing && (mid < 2.5 || mid > 3.5)) { diffuseColor.rgb = mid > 4.5 ? diffuseColor.rgb * 0.5 : diffuseColor.rgb * (mid < 0.5 ? 0.6 : 0.3) + 0.004; gloss = 0.0; }
`;
/** Leaves: a little colour from place to place, darker towards the inside of the plant. */
const FRAG_CARD = /* glsl */ `
vec4 n1 = texture2D(uNoise, vW.xz * 0.09 + vW.y * 0.05);
diffuseColor.rgb *= mix(vec3(0.72, 0.86, 0.78), vec3(1.3, 1.1, 0.8), smoothstep(0.25, 0.75, n1.r)) * (1.0 - uWet * 0.3);
`;
/** Bends the normal by the relief that the detail code has painted. */
const FRAG_BUMP = /* glsl */ `
#ifdef CARD
normal = normalize(vNormal);
#endif
#ifdef BUMP
if (uDetail > 0.5) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
  vec3 gd = sign(det) * (clamp(dFdx(bh), -0.03, 0.03) * r1 + clamp(dFdy(bh), -0.03, 0.03) * r2); normal = normalize(abs(det) * normal - gd);
}
#endif
`;
const FRAG_END = /* glsl */ `
{
  vec3 fn = inverseTransformDirection(normal, viewMatrix);
  float seen = visAt(vW); vec3 col = gl_FragColor.rgb + diffuseColor.rgb * dynLight(vW, fn, seen);
  #if defined(BUMP) && NUM_DIR_LIGHTS > 0
  if (uDetail > 0.5 && gloss > 0.02) { // the sun on bare metal and wet things; the diffuse light already knows about shadow
    vec3 ve = normalize(vViewPosition), hv = normalize(directionalLights[0].direction + ve);
    col += reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.03)) * pow(max(0.0, dot(normal, hv)), 34.0) * gloss * 0.7 + uFogCol * pow(1.0 - max(0.0, dot(normal, ve)), 3.0) * gloss * 0.5;
  }
  #endif
  #ifdef LOCAL
  { vec3 vd = normalize(cameraPosition - vW); float rim = pow(1.0 - max(0.0, dot(vd, fn)), 2.5); col += (uFogCol * 0.9 + 0.03) * rim * 0.55 + diffuseColor.rgb * 0.16; }
  #endif
  #ifdef WETSPEC
  col += wetSpec;
  #endif
  if (vM.x > 3.5 && vM.x < 4.5) col = diffuseColor.rgb * vM.y;
  #ifdef GLOWCOL
  if (vM.x > 3.5 && vM.x < 4.5) col = uGlow * vM.y;
  #endif
  #ifdef FLASH
  col = mix(col, vec3(1.0, 0.75, 0.55), uFlash * 0.34);
  #endif
  float hgt = vW.y - uPlayer.y;
  float vs = mix(1.0, mix(seen, 1.0, smoothstep(3.0, 8.0, hgt) * 0.55), uVisOn);
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(mix(vec3(lum), col, 0.35) * 0.30, col, vs);
  float r = mix(length(vW.xz - uPlayer.xz), 1.0 / gl_FragCoord.w, uCine);
  float dr = texture2D(uNoise, vW.xz * 0.012 + vec2(uTime * 0.006, uTime * 0.002)).r;
  float f = smoothstep(uFog.x, uFog.y, r * (0.86 + 0.28 * dr));
  f = max(f, clamp((uFog.z - vW.y) * uFog.w, 0.0, 0.55) * (0.45 + 0.9 * dr));
  col = mix(col, uFogCol * mix(0.8, 1.0, vs), f);
  gl_FragColor.rgb = col;
}
`;

export interface PatchOpt { sway?: boolean; local?: boolean; noCut?: boolean; fade?: boolean; glow?: boolean; flash?: boolean; card?: boolean; fragHead?: string; fragMid?: string; hillCut?: boolean; wetSpec?: boolean; own?: Record<string, THREE.IUniform>; key?: string }
export function patch<T extends THREE.Material>(m: T, o: PatchOpt = {}): T {
  const defs = [o.sway && 'SWAY', o.local && 'LOCAL', o.noCut && 'NOCUT', o.fade && 'FADE', o.hillCut && 'HILLCUT', o.glow && 'GLOWCOL', o.flash && 'FLASH', o.wetSpec && 'WETSPEC', o.card ? 'CARD' : !o.fragMid && 'BUMP'].filter(Boolean).map((d) => `#define ${d}\n`).join('');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.own ?? {});
    s.vertexShader = defs + VERT_HEAD + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_SWAY)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_POS);
    const extra = (o.fade ? 'uniform float uFade;\n' : '') + (o.glow ? 'uniform vec3 uGlow;\n' : '') + (o.flash ? 'uniform float uFlash;\n' : '');
    s.fragmentShader = defs + FRAG_LIB + extra + (o.fragHead ?? '') + s.fragmentShader
      .replace('#include <map_fragment>', (o.card ? '#include <map_fragment>\nif (diffuseColor.a < alphaTest) discard;\n' : '') + FRAG_CUT)
      .replace('#include <normal_fragment_maps>', FRAG_BUMP)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.fragMid ?? (o.card ? FRAG_CARD : FRAG_DETAIL)))
      .replace('#include <fog_fragment>', FRAG_END);
  };
  m.customProgramCacheKey = () => defs + (o.key ?? '');
  return m;
}
export const staticMat = () => patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { sway: true });
export interface EntMat { mat: THREE.MeshLambertMaterial; uFade: THREE.IUniform<number>; uGlow: THREE.IUniform<THREE.Color>; uFlash: THREE.IUniform<number> }
export function entMat(noCut = true): EntMat {
  const uFade = { value: 1 }, uGlow = { value: new THREE.Color(1, 1, 1) }, uFlash = { value: 0 };
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { local: true, fade: true, glow: true, flash: true, noCut, own: { uFade, uGlow, uFlash } });
  return { mat, uFade, uGlow, uFlash };
}
