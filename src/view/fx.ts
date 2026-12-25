import * as THREE from 'three';
import { TAU, clamp01, damp } from '../core/math';
import type { Atmos } from './atmos';
import { FRAG_LIB, U } from './mat';

const rnd = (a: number, b: number) => a + (b - a) * Math.random();
/** Particle kinds: 0 smoke, 1 glow, 2 chip, 3 ring on the ground, 4 fire, 5 scorch on the ground, 6 spot on the ground */
export interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; ds: number; r: number; g: number; b: number; a: number; life: number; t: number; k: number; rot: number; vr: number; grav: number; drag: number; add: number; floor: number }

export class Fx {
  group = new THREE.Group();
  private list: P[] = []; private max: number;
  private geo = new THREE.InstancedBufferGeometry(); private A: Float32Array; private B: Float32Array; private C: Float32Array; private ab: THREE.InstancedBufferAttribute[] = [];
  private lgeo = new THREE.InstancedBufferGeometry(); private LA = new Float32Array(96 * 4); private LB = new Float32Array(96 * 4); private LC = new Float32Array(96 * 4); private lab: THREE.InstancedBufferAttribute[] = []; private ln = 0;
  private tr: { x: number; y: number; z: number; dx: number; dy: number; dz: number; len: number; v: number; t: number; life: number; w: number; c: [number, number, number] }[] = [];
  rain: THREE.Mesh; motes: THREE.Mesh; private rainMat: THREE.ShaderMaterial; private moteMat: THREE.ShaderMaterial;
  hFn: (x: number, z: number) => number = () => 0;

  constructor(q: number) {
    this.max = q > 1 ? 1100 : q > 0 ? 750 : 420;
    const base = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
    this.A = new Float32Array(this.max * 4); this.B = new Float32Array(this.max * 4); this.C = new Float32Array(this.max * 4);
    this.geo.setAttribute('position', new THREE.BufferAttribute(base, 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, a] of [['aA', this.A], ['aB', this.B], ['aC', this.C]] as const) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, b); this.ab.push(b); }
    const mat = new THREE.ShaderMaterial({
      uniforms: U as any, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec4 aA, aB, aC; varying vec2 vU; varying vec4 vC; varying vec2 vK; varying vec3 vW; varying vec3 vP; varying vec2 vM;
        void main() { vU = position.xy; vC = aB; vK = aC.xy; vM = vec2(0.0); vP = vec3(0.0); vec3 c = aA.xyz; vW = c; float s = aA.w; float cr = cos(aC.z), sr = sin(aC.z); vec2 q = mat2(cr, sr, -sr, cr) * position.xy * s;
        if (aC.x > 2.5 && aC.x < 3.5 || aC.x > 4.5) { vW = c + vec3(q.x, 0.0, q.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); gl_Position.z -= 0.0012 * gl_Position.w; }
        else { vec4 v = viewMatrix * vec4(c, 1.0); v.xy += q; gl_Position = projectionMatrix * v; } }`,
      fragmentShader: FRAG_LIB + /* glsl */ `varying vec2 vU; varying vec4 vC; varying vec2 vK;
        void main() { float d = length(vU); float a = 0.0; vec3 c = vC.rgb; float add = vK.y; int k = int(vK.x + 0.5);
        if (k == 0) { float n = texture2D(uNoise, vU * 0.16 + vC.rg * 3.0 + vW.xz * 0.02).r; a = smoothstep(1.0, 0.15, d + (n - 0.5) * 0.9); c *= 0.7 + 0.6 * n; }
        else if (k == 1) { a = exp(-d * d * 5.0) - 0.007; a += smoothstep(0.25, 0.0, d); }
        else if (k == 2) { a = step(max(abs(vU.x), abs(vU.y) * 1.8), 0.8); }
        else if (k == 3) { a = smoothstep(1.0, 0.93, d) * smoothstep(0.8, 0.95, d); }
        else if (k == 4) { float n = texture2D(uNoise, vec2(vU.x * 0.25 + vC.a * 3.0, vU.y * 0.18 - uTime * 0.7)).r; a = smoothstep(0.95, 0.2, d + (n - 0.45) * 1.1); c = mix(c * vec3(1.0, 0.35, 0.12), c * vec3(1.5, 1.1, 0.7), a * n * 1.6); }
        else if (k == 5) { float n = texture2D(uNoise, vU * 0.3 + vW.xz * 0.05).r; a = smoothstep(1.0, 0.3, d + (n - 0.5) * 0.8); }
        else { a = smoothstep(1.0, 0.0, d); }
        a *= vC.a; if (a < 0.004) discard;
        float vs = mix(1.0, visAt(vW), uVisOn); if (add > 0.5) a *= vs; else c *= mix(0.35, 1.0, vs);
        if (add < 0.5) { c += c * dynLight(vW, vec3(0.0, 1.0, 0.0), visAt(vW)) * 0.8; float r = length(vW.xz - uPlayer.xz); c = mix(c, uFogCol, smoothstep(uFog.x, uFog.y, r) * 0.8 * (1.0 - uCine)); }
        gl_FragColor = vec4(c * a, a * (1.0 - add)); }`,
    });
    const m = new THREE.Mesh(this.geo, mat); m.frustumCulled = false; m.renderOrder = 5; this.group.add(m);

    this.lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); this.lgeo.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, a] of [['aA', this.LA], ['aB', this.LB], ['aC', this.LC]] as const) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); this.lgeo.setAttribute(n, b); this.lab.push(b); }
    const lm = new THREE.ShaderMaterial({
      uniforms: U as any, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `attribute vec4 aA, aB, aC; varying vec2 vU; varying vec4 vC; varying float vE; varying vec3 vW; varying vec3 vP; varying vec2 vM;
        void main() { vU = position.xy; vC = vec4(aC.rgb, aC.a); vE = aB.w; vM = vec2(0.0); vP = vec3(0.0); vec4 a = viewMatrix * vec4(aA.xyz, 1.0), b = viewMatrix * vec4(aB.xyz, 1.0); vec2 d = b.xy / -b.z - a.xy / -a.z; d = normalize(d + 1e-5); vec4 p = mix(a, b, position.x); p.xy += vec2(-d.y, d.x) * position.y * aA.w; vW = mix(aA.xyz, aB.xyz, position.x); gl_Position = projectionMatrix * p; }`,
      fragmentShader: FRAG_LIB + /* glsl */ `varying vec2 vU; varying vec4 vC; varying float vE; void main() { float e = 1.0 - abs(vU.y); e = e * e + smoothstep(0.7, 1.0, e); float l = mix(1.0, vU.x * vU.x, vE); float vs = mix(1.0, visAt(vW), uVisOn); gl_FragColor = vec4(vC.rgb * e * l * vC.a * mix(0.0, 1.0, vs), 0.0); }`,
    });
    const l = new THREE.Mesh(this.lgeo, lm); l.frustumCulled = false; l.renderOrder = 6; this.group.add(l);

    // rain and dust live only on the GPU and wrap around the player
    const field = (n: number, vs: string, fs: string) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const h = new Float32Array(n * 3); for (let i = 0; i < h.length; i++) h[i] = Math.random(); g.setAttribute('aH', new THREE.InstancedBufferAttribute(h, 3)); g.instanceCount = n;
      const mt = new THREE.ShaderMaterial({ uniforms: { ...(U as any), uAmt: { value: 1 }, uCol: { value: new THREE.Color() } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'attribute vec3 aH; uniform float uTime, uWind; uniform vec3 uPlayer; varying vec2 vU; varying float vA; varying vec3 vW; varying vec3 vP; varying vec2 vM;\n' + vs, fragmentShader: FRAG_LIB + 'uniform float uAmt; uniform vec3 uCol; varying vec2 vU; varying float vA;\n' + fs });
      const me = new THREE.Mesh(g, mt); me.frustumCulled = false; me.renderOrder = 7; this.group.add(me); return [me, mt] as const;
    };
    [this.rain, this.rainMat] = field(q > 0 ? 650 : 320, /* glsl */ `void main() { vU = position.xy; vM = vec2(0.0); vP = vec3(0.0); vec3 B = vec3(36.0, 15.0, 30.0); vec3 p = aH * B; p.y -= uTime * (17.0 + aH.x * 5.0); p.x += uTime * uWind * 1.6; p = mod(p - uPlayer - B * 0.5, B) - B * 0.5; vec3 w = uPlayer + p + vec3(0.0, 4.5, 2.0); vW = w; vec3 dir = normalize(vec3(uWind * 0.09, -1.0, 0.0)); vec4 v = viewMatrix * vec4(w + dir * position.y * 0.38, 1.0); v.x += position.x * 0.0075; vA = 1.0; gl_Position = projectionMatrix * v; }`,
      `void main() { vec3 c = uCol * 0.6 + dynLight(vW, vec3(0.0, 1.0, 0.0), visAt(vW)) * 0.5; float a = (1.0 - abs(vU.y)) * 0.3 * uAmt; gl_FragColor = vec4(c * a, a * 0.4); }`);
    [this.motes, this.moteMat] = field(q > 0 ? 210 : 100, /* glsl */ `void main() { vU = position.xy; vM = vec2(0.0); vP = vec3(0.0); vec3 B = vec3(34.0, 9.0, 28.0); vec3 p = aH * B; p.x += uTime * uWind * (0.5 + aH.z); p.y += sin(uTime * 0.3 + aH.x * 40.0) * 0.8; p.z += sin(uTime * 0.21 + aH.y * 50.0) * 1.2; p = mod(p - uPlayer - B * 0.5, B) - B * 0.5; vec3 w = uPlayer + p + vec3(0.0, 4.0, 1.0); vW = w; vec4 v = viewMatrix * vec4(w, 1.0); v.xy += position.xy * vec2(1.0 + uWind * 0.35, 1.0) * mix(0.012, 0.04, aH.x * aH.y); vA = 0.4 + 0.6 * sin(uTime * 0.7 + aH.z * 30.0); gl_Position = projectionMatrix * v; }`,
      `void main() { float d = length(vU); float a = smoothstep(1.0, 0.2, d) * 0.42 * uAmt * vA; vec3 c = uCol * 0.55 + dynLight(vW, vec3(0.0, 1.0, 0.0), visAt(vW)) * 0.8; gl_FragColor = vec4(c * a, a * 0.5); }`);
  }
  setAtmos(a: Atmos) { this.rain.visible = a.rain > 0; this.rainMat.uniforms.uAmt.value = a.rain; this.rainMat.uniforms.uCol.value.set(a.sky).multiplyScalar(1.4); this.motes.visible = a.motes > 0; this.moteMat.uniforms.uAmt.value = Math.min(1.6, a.motes); this.moteMat.uniforms.uCol.value.set(a.moteCol); }

  add(p: Partial<P> & { x: number; y: number; z: number }) {
    if (this.list.length >= this.max) this.list.splice(0, 8);
    this.list.push({ vx: 0, vy: 0, vz: 0, s: 0.2, ds: 0, r: 1, g: 1, b: 1, a: 1, life: 1, t: 0, k: 0, rot: Math.random() * TAU, vr: 0, grav: 0, drag: 0, add: 0, floor: -999, ...p });
  }
  // ---- Recipes ---------------------------------------------------------------
  sparks(x: number, y: number, z: number, n: number, c: [number, number, number] = [2.6, 1.5, 0.6], sp = 5, nx = 0, nz = 0) { for (let i = 0; i < n; i++) this.add({ x, y, z, vx: rnd(-1, 1) * sp + nx * sp, vy: rnd(0.1, 1) * sp * 0.8, vz: rnd(-1, 1) * sp + nz * sp, s: rnd(0.03, 0.075), ds: -0.04, r: c[0], g: c[1], b: c[2], life: rnd(0.15, 0.55), k: 1, add: 1, grav: 13, drag: 1.2, floor: 0.02 }); }
  dust(x: number, y: number, z: number, n: number, c: [number, number, number], s = 0.4, sp = 1, a = 0.35, life = 1.1) { for (let i = 0; i < n; i++) this.add({ x: x + rnd(-0.2, 0.2) * s, y: y + rnd(0, 0.2), z: z + rnd(-0.2, 0.2) * s, vx: rnd(-1, 1) * sp, vy: rnd(0.2, 0.9) * sp * 0.6, vz: rnd(-1, 1) * sp, s: s * rnd(0.6, 1.2), ds: s * 1.3, r: c[0], g: c[1], b: c[2], a, life: life * rnd(0.7, 1.3), k: 0, vr: rnd(-0.6, 0.6), drag: 2.2 }); }
  chips(x: number, y: number, z: number, n: number, c: [number, number, number], sp = 4, s = 0.07) { for (let i = 0; i < n; i++) this.add({ x, y, z, vx: rnd(-1, 1) * sp, vy: rnd(0.4, 1.2) * sp, vz: rnd(-1, 1) * sp, s: s * rnd(0.5, 1.6), r: c[0] * rnd(0.6, 1.2), g: c[1] * rnd(0.6, 1.2), b: c[2] * rnd(0.6, 1.2), life: rnd(0.6, 1.5), k: 2, vr: rnd(-14, 14), grav: 14, floor: 0.04 }); }
  flash(x: number, y: number, z: number, s: number, c: [number, number, number], life = 0.06) { this.add({ x, y, z, s, r: c[0], g: c[1], b: c[2], life, k: 1, add: 1 }); }
  ring(x: number, z: number, s: number, ds: number, c: [number, number, number], a: number, life: number) { this.add({ x, y: this.hFn(x, z) + 0.14, z, s, ds, r: c[0], g: c[1], b: c[2], a, life, k: 3, add: 1, rot: 0 }); }
  boom(x: number, y: number, z: number, r: number) {
    this.flash(x, y + 0.5, z, r * 1.5, [5, 3.2, 1.6], 0.14);
    for (let i = 0; i < 14; i++) { const a = rnd(0, TAU), q = rnd(0.5, 1) * r * 1.6; this.add({ x, y: y + 0.4, z, vx: Math.sin(a) * q, vy: rnd(0.5, 3), vz: Math.cos(a) * q, s: r * rnd(0.16, 0.3), ds: r * 0.35, r: 2.6, g: 1.5, b: 0.8, a: 0.9, life: rnd(0.25, 0.5), k: 4, add: 1, drag: 4 }); }
    this.dust(x, y + 0.4, z, 12, [0.09, 0.08, 0.075], r * 0.4, r * 0.9, 0.7, 2.6); this.sparks(x, y + 0.4, z, 24, [3, 1.7, 0.6], 11); this.chips(x, y + 0.2, z, 16, [0.12, 0.1, 0.08], 8, 0.11);
    this.add({ x, y: this.hFn(x, z) + 0.07, z, s: r * 0.55, r: 0.012, g: 0.011, b: 0.01, a: 0.85, life: 40, k: 5 }); this.ring(x, z, 0.4, r * 5, [1.2, 0.8, 0.5], 0.5, 0.28);
  }
  tracer(x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, v: number, c: [number, number, number], w = 0.03) { if (this.tr.length < 60) this.tr.push({ x, y, z, dx, dy, dz, len, v, t: 0, life: 0, w, c }); }
  /** One-frame line, used for lasers and beams. */
  line(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, c: [number, number, number], a = 1, fade = 0) {
    if (this.ln >= 96) return; const i = this.ln++ * 4;
    this.LA.set([ax, ay, az, w], i); this.LB.set([bx, by, bz, fade], i); this.LC.set([c[0], c[1], c[2], a], i);
  }
  update(dt: number) {
    const L = this.list; let n = 0;
    for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; p.t += dt; if (p.t >= p.life) L.splice(i, 1); }
    for (const p of L) {
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy = p.vy * d - p.grav * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s = Math.max(0.004, p.s + p.ds * dt); p.rot += p.vr * dt;
      if (p.grav) { const f = this.hFn(p.x, p.z) + Math.max(0.02, p.floor); if (p.y < f) { p.y = f; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; p.vr *= 0.4; } }
      const k = p.t / p.life, i = n++ * 4, a = p.a * (p.k === 0 ? Math.min(1, k * 8) * (1 - k) : p.k === 2 ? clamp01((1 - k) * 4) : p.k === 5 ? clamp01((1 - k) * 3) : 1 - k);
      this.A[i] = p.x; this.A[i + 1] = p.y; this.A[i + 2] = p.z; this.A[i + 3] = p.s; this.B[i] = p.r; this.B[i + 1] = p.g; this.B[i + 2] = p.b; this.B[i + 3] = a; this.C[i] = p.k; this.C[i + 1] = p.add; this.C[i + 2] = p.rot;
    }
    this.geo.instanceCount = n;
    for (const b of this.ab) { b.clearUpdateRanges(); b.addUpdateRange(0, n * 4); b.needsUpdate = true; }
    void damp;
  }
  flushLines(dt: number) {
    for (let i = this.tr.length - 1; i >= 0; i--) { const q = this.tr[i]; q.t += q.v * dt; const a = Math.max(0, q.t - 2.4), b = Math.min(q.len, q.t); if (a >= q.len) { this.tr.splice(i, 1); continue; } this.line(q.x + q.dx * a, q.y + q.dy * a, q.z + q.dz * a, q.x + q.dx * b, q.y + q.dy * b, q.z + q.dz * b, q.w, q.c, 1, 1); }
    this.lgeo.instanceCount = this.ln;
    for (const b of this.lab) { b.clearUpdateRanges(); b.addUpdateRange(0, this.ln * 4); b.needsUpdate = true; }
    this.ln = 0;
  }
}
