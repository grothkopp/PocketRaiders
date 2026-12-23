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

/** Loose stones and clods as a height field, used for relief on the ground. r = stones, g = clods, b = scratches. */
function gritTex() {
  const N = 256, h = new Float32Array(N * N), c = new Float32Array(N * N), l = new Float32Array(N * N), r = new Rng(17), d = new Uint8Array(N * N * 4);
  const stamp = (n: number, r0: number, r1: number, to: Float32Array, a: number) => { for (let i = 0; i < n; i++) { const x = r.next() * N, y = r.next() * N, q = r0 + (r1 - r0) * r.next() ** 3, sq = r.range(0.6, 1), an = r.range(0, 3.14), cs = Math.cos(an), sn = Math.sin(an), k = Math.ceil(q); for (let b = -k; b <= k; b++) for (let e = -k; e <= k; e++) { const u = (e * cs + b * sn) / q, v = (b * cs - e * sn) / (q * sq), w = u * u + v * v; if (w >= 1) continue; const id = ((Math.floor(y + b) + N) % N) * N + ((Math.floor(x + e) + N) % N); to[id] = Math.max(to[id], Math.sqrt(1 - w) * a * (0.5 + q / r1)); } } };
  stamp(900, 1.2, 5.5, h, 0.7); stamp(260, 5, 15, c, 0.5); stamp(1500, 2, 5, c, 0.22);
  for (let i = 0; i < 120; i++) { let x = r.next() * N, y = r.next() * N, a = r.range(0, 6.28); const n = r.int(8, 46), k = r.range(0.25, 0.9); for (let j = 0; j < n; j++) { a += r.range(-0.12, 0.12); x += Math.cos(a); y += Math.sin(a); l[((Math.floor(y) % N) + N) % N * N + (((Math.floor(x) % N) + N) % N)] = k; } }
  for (let i = 0; i < N * N; i++) { d[i * 4] = Math.min(1, h[i]) * 255; d[i * 4 + 1] = Math.min(1, c[i] + r.next() * 0.06) * 255; d[i * 4 + 2] = l[i] * 255; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export const visData = new Float32Array(VIS_N).fill(99);
export const visTex = new THREE.DataTexture(visData, VIS_N, 1, THREE.RedFormat, THREE.FloatType);
visTex.needsUpdate = true;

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
  uWind: { value: 1 }, uPush: { value: v4(6) },
};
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
uniform float uTime; uniform vec3 uPlayer; uniform highp sampler2D uVis; uniform float uVisOn; uniform sampler2D uNoise; uniform vec3 uFogCol; uniform vec4 uFog; uniform float uCine;
uniform vec3 uDust; uniform float uDustA; uniform float uWet; uniform vec4 uIn; uniform vec4 uInCS; uniform vec4 uCut; uniform vec2 uRes;
uniform vec4 uLp[${MAX_L}]; uniform vec4 uLc[${MAX_L}]; uniform vec4 uLd[${MAX_L}]; uniform int uLn;
float bayer(vec2 p) { vec2 q = floor(mod(p, 4.0)); float a = mod(q.x + q.y * 2.0, 4.0); float b = mod(floor(q.x * 0.5) + q.y + q.x * 3.0, 4.0); return fract((a * 4.0 + b) / 16.0 + 0.03); }
float visAt(vec3 w) {
  vec2 d = w.xz - uPlayer.xz; float r = length(d);
  float f = fract(atan(d.x, d.y) / 6.2831853 + 1.0) * ${VIS_N}.0; int i = int(f);
  float a = texelFetch(uVis, ivec2(i % ${VIS_N}, 0), 0).r, b = texelFetch(uVis, ivec2((i + 1) % ${VIS_N}, 0), 0).r;
  float va = 1.0 - smoothstep(a + 0.25, a + 1.0, r), vb = 1.0 - smoothstep(b + 0.25, b + 1.0, r);
  return mix(va, vb, fract(f));
}
vec3 dynLight(vec3 w, vec3 n) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${MAX_L}; i++) {
    if (i >= uLn) break;
    vec3 d = uLp[i].xyz - w; float l = length(d); float R = uLp[i].w;
    if (l > R) continue;
    float k = 1.0 - l / R; k *= k; d /= l;
    if (uLd[i].w > -0.99) { float c = dot(-d, uLd[i].xyz); k *= smoothstep(uLd[i].w, mix(uLd[i].w, 1.0, 0.35), c); }
    k *= 0.35 + 0.65 * max(0.0, dot(n, d));
    s += uLc[i].rgb * k * mix(1.0, visAt(w), uLc[i].w);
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
    if (t < 0.97) { vec2 s = (gl_FragCoord.xy - uCut.xy) / uRes.y; float rad = mix(1.6, 0.17, smoothstep(0.42, 0.86, t)); float e = smoothstep(rad, rad * 0.72, length(s * vec2(0.85, 1.0))); if (e * uCut.w > by) discard; }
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
vec3 wn = normalize(cross(dFdx(vW), dFdy(vW)));
#ifdef LOCAL
vec3 tp = vP * 1.7 + 3.0;
#else
vec3 tp = vW;
#endif
vec2 tuv = abs(wn.y) > 0.6 ? tp.xz : (abs(wn.x) > abs(wn.z) ? tp.zy : tp.xy);
vec4 n1 = texture2D(uNoise, tuv * 0.11), n2 = texture2D(uNoise, tuv * 0.53 + 0.3);
float mid = vM.x; float grit = 0.0;
if (mid < 0.5) {
  float st = (1.0 - abs(wn.y)) * smoothstep(0.35, 0.8, n2.b * (0.6 + n1.r));
  diffuseColor.rgb *= 0.72 + 0.5 * n1.r + 0.14 * (n2.g - 0.5) - 0.32 * st;
  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.05, 0.3, n1.a)); 
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.84, 0.6), smoothstep(0.55, 0.8, n1.r) * 0.55);
} else if (mid < 1.5) {
  float ru = smoothstep(0.5, 0.72, n1.r * 0.75 + n2.r * 0.35 + (n2.b - 0.4) * 0.22 * (1.0 - abs(wn.y)));
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.82 + 0.3 * n2.r), vec3(0.20, 0.085, 0.035) * (0.6 + 0.9 * n2.g), ru * 0.85);
  grit = 1.0 - ru;
} else if (mid < 2.5) {
  diffuseColor.rgb *= 0.65 + 0.55 * texture2D(uNoise, tuv * vec2(0.9, 0.12)).b + 0.25 * n1.r;
} else if (mid > 4.5 && mid < 5.5) {
  diffuseColor.rgb *= 0.78 + 0.35 * n2.r + 0.12 * (n2.g - 0.5);
}
if (mid < 2.5 || mid > 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.6 + 0.6 * n2.r), smoothstep(0.55, 0.95, wn.y) * uDustA * DUSTK * smoothstep(0.25, 0.65, n1.r));
#ifndef LOCAL
diffuseColor.rgb *= 1.0 - uWet * 0.35;
#endif
if (!gl_FrontFacing && (mid < 2.5 || mid > 3.5)) diffuseColor.rgb = vec3(0.018, 0.017, 0.016);
`;
const FRAG_END = /* glsl */ `
{
  vec3 fn = normalize(cross(dFdx(vW), dFdy(vW)));
  vec3 col = gl_FragColor.rgb + diffuseColor.rgb * dynLight(vW, fn);
  #ifdef LOCAL
  { vec3 vd = normalize(cameraPosition - vW); float rim = pow(1.0 - max(0.0, dot(vd, fn)), 2.5); col += (uFogCol * 0.9 + 0.03) * rim * 0.55 + diffuseColor.rgb * 0.10; }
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
  float vs = mix(1.0, mix(visAt(vW), 1.0, smoothstep(3.0, 8.0, hgt) * 0.55), uVisOn);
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

export interface PatchOpt { sway?: boolean; local?: boolean; noCut?: boolean; fade?: boolean; glow?: boolean; flash?: boolean; fragHead?: string; fragMid?: string; hillCut?: boolean; wetSpec?: boolean; own?: Record<string, THREE.IUniform>; key?: string }
export function patch<T extends THREE.Material>(m: T, o: PatchOpt = {}): T {
  const defs = [o.sway && 'SWAY', o.local && 'LOCAL', o.noCut && 'NOCUT', o.fade && 'FADE', o.hillCut && 'HILLCUT', o.glow && 'GLOWCOL', o.flash && 'FLASH', o.wetSpec && 'WETSPEC'].filter(Boolean).map((d) => `#define ${d}\n`).join('');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.own ?? {});
    s.vertexShader = defs + VERT_HEAD + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_SWAY)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_POS);
    const extra = (o.fade ? 'uniform float uFade;\n' : '') + (o.glow ? 'uniform vec3 uGlow;\n' : '') + (o.flash ? 'uniform float uFlash;\n' : '');
    s.fragmentShader = defs + FRAG_LIB + extra + (o.fragHead ?? '') + s.fragmentShader
      .replace('#include <map_fragment>', FRAG_CUT)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.fragMid ?? FRAG_DETAIL))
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
