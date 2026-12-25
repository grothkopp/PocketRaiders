import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { Atmos } from './atmos';
import { MAX_L, U, initShared } from './mat';

export interface Light { x: number; y: number; z: number; r: number; c: [number, number, number]; dir?: [number, number, number]; cos?: number; /** blocked by walls as seen from the player */ occ?: boolean; pr?: number; /** lights without a glint on wet ground */ soft?: boolean }
const FOV = 46;
const QUAD = 'varying vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Owns the WebGL renderer, the camera and the final picture. */
export class Stage {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(FOV, 2, 0.5, 260);
  sun = new THREE.DirectionalLight(0xffffff, 1); hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1); sky: THREE.Mesh; private skyM: THREE.ShaderMaterial;
  private rt!: THREE.WebGLRenderTarget; private b1!: THREE.WebGLRenderTarget; private b2!: THREE.WebGLRenderTarget;
  private fs = new THREE.Scene(); private fsCam = new THREE.OrthographicCamera(); private tri: THREE.Mesh; private mFinal: THREE.ShaderMaterial; private mBright: THREE.ShaderMaterial; private mBlur: THREE.ShaderMaterial;
  w = 1; h = 1; scale = 1; quality = 1; private sunDir = new THREE.Vector3(1, 1, 1);
  private lights: Light[] = [];
  /** moves the picture sideways (CSS pixels) while a panel covers part of the screen */ shift = 0; private shiftNow = 0;
  focus = new THREE.Vector3(); look = new THREE.Vector3(); dist = 19; pitch = 0.8; shake = 0; private seed = 0; cine: { pos: THREE.Vector3; at: THREE.Vector3; k: number; fov: number } | null = null;
  private frameMs = 16; private slowT = 0; auto = true; bloom = true;

  constructor(public canvas: HTMLCanvasElement) {
    initShared();
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.toneMapping = THREE.NoToneMapping; this.r.autoClear = true; this.r.info.autoReset = false;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.cam);
    this.sun.castShadow = true;
    this.skyM = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uFogCol: U.uFogCol, uSun: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() }, uNoise: U.uNoise, uTime: U.uTime }, vertexShader: 'varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }', fragmentShader: 'varying vec3 d; uniform vec3 uFogCol, uSun, uSunC; uniform sampler2D uNoise; uniform float uTime; void main() { vec3 n = normalize(d); float h = max(0.0, n.y); vec2 q = n.xz / (h + 0.18); float c = texture2D(uNoise, q * 0.05 + uTime * 0.0012).r * 0.65 + texture2D(uNoise, q * 0.14 - uTime * 0.002).r * 0.35; vec3 col = mix(uFogCol, uFogCol * mix(0.45, 1.25, smoothstep(0.35, 0.7, c)), smoothstep(0.02, 0.3, h)); float s = max(0.0, dot(n, uSun)); col += uSunC * (pow(s, 6.0) * 0.10 + pow(s, 60.0) * 0.22) * (0.5 + c * 0.7); col = mix(col, vec3(0.012, 0.010, 0.009), smoothstep(-0.38, -0.5, n.y)); gl_FragColor = vec4(col, 1.0); }' });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 12), this.skyM); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.scene.add(this.sky);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mBright = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: QUAD, fragmentShader: 'varying vec2 v; uniform sampler2D t; void main() { vec3 c = texture2D(t, v).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(min(c, vec3(6.0)) * smoothstep(0.75, 1.5, l), 1.0); }' });
    this.mBlur = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, vertexShader: QUAD, fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform vec2 d; void main() { vec3 c = texture2D(t, v).rgb * 0.227; c += (texture2D(t, v + d * 1.385).rgb + texture2D(t, v - d * 1.385).rgb) * 0.316; c += (texture2D(t, v + d * 3.231).rgb + texture2D(t, v - d * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }' });
    this.mFinal = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { t: { value: null }, b: { value: null }, uB: { value: 1 }, uTime: U.uTime, uSat: { value: 1 }, uCon: { value: 1 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uExp: { value: 1 }, uHurt: { value: 0 }, uLow: { value: 0 }, uFlash: { value: 0 }, uBlack: { value: 0 }, uRes: U.uRes },
      vertexShader: QUAD, fragmentShader: /* glsl */ `varying vec2 v; uniform sampler2D t, b; uniform float uB, uTime, uSat, uCon, uExp, uHurt, uLow, uFlash, uBlack; uniform vec3 uLift, uGain; uniform vec2 uRes;
        vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        void main() { vec2 q = v - 0.5; float r2 = dot(q, q); float ca = 0.0016 * r2 * 4.0 + uHurt * 0.006; vec3 c;
        c = vec3(texture2D(t, v + q * ca).r, texture2D(t, v).g, texture2D(t, v - q * ca).b);
        c += texture2D(b, v).rgb * 0.55 * uB; c *= uExp; c = c * uGain + uLift; c = aces(c * 0.92);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, uSat * (1.0 - uLow * 0.75)); c = pow(c, vec3(1.0 / 2.2)); c = mix(vec3(0.42), c, uCon);
        float vg = smoothstep(1.05, 0.28, length(q * vec2(1.12, 1.25))); c *= mix(0.42, 1.0, vg);
        c = mix(c, vec3(0.45, 0.05, 0.02), uHurt * smoothstep(0.18, 0.75, length(q)) * 0.75); c = mix(c, c * vec3(0.8, 0.35, 0.3), uLow * smoothstep(0.2, 0.7, length(q)) * (0.6 + 0.25 * sin(uTime * 5.0)));
        c += (hash(v * uRes + fract(uTime) * 91.0) - 0.5) * 0.045; c = mix(c, vec3(1.0, 0.96, 0.9), uFlash); c *= 1.0 - uBlack; gl_FragColor = vec4(c, 1.0); }`,
    });
    this.tri = new THREE.Mesh(g, this.mFinal); this.tri.frustumCulled = false; this.fs.add(this.tri);
  }
  get post() { return this.mFinal.uniforms; }
  setQuality(q: number) {
    this.quality = q; this.bloom = q > 0; U.uDetail.value = q > 0 ? 1 : 0;
    this.sun.shadow.map?.dispose(); (this.sun.shadow as any).map = null;
    const s = q > 1 ? 2048 : q > 0 ? 1536 : 1024; this.sun.shadow.mapSize.set(s, s);
    this.scale = q > 1 ? 1 : q > 0 ? 0.8 : 0.68; this.resize(this.w, this.h, true);
  }
  resize(w: number, h: number, force = false) {
    if (!force && w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const pr = Math.min(window.devicePixelRatio || 1, 2) * this.scale, pw = Math.max(2, Math.round(w * pr)), ph = Math.max(2, Math.round(h * pr));
    this.r.setPixelRatio(1); this.r.setSize(pw, ph, false);
    this.rt?.dispose(); this.b1?.dispose(); this.b2?.dispose();
    const half = this.r.extensions.has('EXT_color_buffer_float') || this.r.extensions.has('EXT_color_buffer_half_float');
    const type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.rt = new THREE.WebGLRenderTarget(pw, ph, { type, samples: this.quality > 0 ? 4 : 0, depthBuffer: true });
    this.b1 = new THREE.WebGLRenderTarget(pw >> 2, ph >> 2, { type, depthBuffer: false }); this.b2 = new THREE.WebGLRenderTarget(pw >> 2, ph >> 2, { type, depthBuffer: false });
    U.uRes.value.set(pw, ph); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  setAtmos(a: Atmos) {
    this.sunDir.set(...a.sun).normalize(); this.sun.color.set(a.sunCol); this.sun.intensity = a.sunI; this.hemi.color.set(a.sky); this.hemi.groundColor.set(a.ground); this.hemi.intensity = a.hemiI * 1.5;
    U.uFogCol.value.set(a.fog); U.uFog.value.set(a.near, a.far, a.hFog, a.hK); U.uDust.value.set(a.dust); U.uDustA.value = a.dustA; U.uWet.value = a.wet; U.uWind.value = a.wind;
    const p = this.post; p.uSat.value = a.sat; p.uCon.value = a.con; p.uLift.value.set(...a.lift); p.uGain.value.set(...a.gain); p.uExp.value = a.exp * 1.45;
    this.skyM.uniforms.uSun.value.copy(this.sunDir); this.skyM.uniforms.uSunC.value.set(a.sunCol).multiplyScalar(Math.min(3, a.sunI));
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.1; this.sun.shadow.radius = 1.4; this.sun.shadow.intensity = 0.95;
  }
  light(l: Light) { this.lights.push(l); }
  /** Screen position in CSS pixels, z < 1 when in front of the camera. */
  project(x: number, y: number, z: number, out: { x: number; y: number; z: number }) { const v = this.tmp.set(x, y, z).project(this.cam); out.x = (v.x * 0.5 + 0.5) * this.w; out.y = (0.5 - v.y * 0.5) * this.h; out.z = v.z; return out; }
  private tmp = new THREE.Vector3(); private tmp2 = new THREE.Vector3();
  placeCamera(dt: number) {
    const c = this.cam;
    this.shake = Math.max(0, this.shake - dt * (1.2 + this.shake * 2)); this.seed += dt * 31;
    const s = Math.min(1, this.shake), sx = Math.sin(this.seed * 1.7) * s * 0.42, sy = Math.sin(this.seed * 2.3 + 1) * s * 0.42;
    this.tmp.set(this.look.x, this.look.y + Math.sin(this.pitch) * this.dist, this.look.z + Math.cos(this.pitch) * this.dist);
    this.tmp2.copy(this.look);
    let fov = FOV;
    if (this.cine) { const k = this.cine.k; this.tmp.lerp(this.cine.pos, k); this.tmp2.lerp(this.cine.at, k); fov = fov + (this.cine.fov - fov) * k; }
    c.position.copy(this.tmp).add(this.tmp.set(sx, sy, 0)); c.up.set(0, 1, 0); c.lookAt(this.tmp2.add(this.tmp.set(sx * 0.6, sy * 0.6, 0)));
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    if (Math.abs(this.shiftNow - this.shift) > 0.5 || this.shiftNow !== 0) { this.shiftNow = damp(this.shiftNow, this.shift, 7, dt); if (Math.abs(this.shiftNow) < 0.5 && !this.shift) { this.shiftNow = 0; c.clearViewOffset(); } else c.setViewOffset(this.w, this.h, this.shiftNow, 0, this.w, this.h); }
    c.updateMatrixWorld(true);
  }
  render(dt: number, playerY = 0) {
    const R = this.r;
    // lights: the closest and strongest ones win
    const L = this.lights, f = this.focus;
    L.sort((a, b) => (b.pr ?? 0) - Math.hypot(b.x - f.x, b.z - f.z) / 20 - ((a.pr ?? 0) - Math.hypot(a.x - f.x, a.z - f.z) / 20));
    const n = Math.min(MAX_L, L.length); U.uLn.value = n;
    for (let i = 0; i < n; i++) { const l = L[i]; U.uLp.value[i].set(l.x, l.y, l.z, l.r); U.uLc.value[i].set(l.c[0], l.c[1], l.c[2], l.occ ? 1 : 0); U.uLd.value[i].set(l.dir?.[0] ?? 0, l.dir?.[1] ?? 0, l.dir?.[2] ?? 0, l.dir ? l.cos ?? 0.8 : l.soft ? -2 : -1); }
    L.length = 0;
    // shadow frustum follows, snapped to texels so that edges do not crawl
    const S = this.cine && this.cine.k > 0.4 ? 46 : 25, sc = this.sun.shadow.camera, tx = (S * 2) / this.sun.shadow.mapSize.x;
    if (sc.right !== S) { sc.left = sc.bottom = -S; sc.right = sc.top = S; sc.near = 1; sc.far = 170; sc.updateProjectionMatrix(); }
    const px = Math.round(this.look.x / tx) * tx, pz = Math.round((this.look.z - 3) / tx) * tx;
    this.sun.target.position.set(px, playerY, pz); this.sun.position.set(px, playerY, pz).addScaledVector(this.sunDir, 85); this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    R.info.reset(); if (this.quality === 0 && !this.cine && (this.odd = !this.odd) && this.sun.shadow.map) R.shadowMap.autoUpdate = false; // low quality: shadows every other frame
    R.setRenderTarget(this.rt); R.render(this.scene, this.cam);
    const pass = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { this.tri.material = m; R.setRenderTarget(to); R.render(this.fs, this.fsCam); };
    R.shadowMap.autoUpdate = false;
    if (this.bloom) {
      this.mBright.uniforms.t.value = this.rt.texture; pass(this.mBright, this.b1);
      for (let i = 0; i < 2; i++) { const k = 1 + i * 1.6; this.mBlur.uniforms.t.value = this.b1.texture; this.mBlur.uniforms.d.value.set(k / this.b1.width, 0); pass(this.mBlur, this.b2); this.mBlur.uniforms.t.value = this.b2.texture; this.mBlur.uniforms.d.value.set(0, k / this.b1.height); pass(this.mBlur, this.b1); }
    }
    this.post.t.value = this.rt.texture; this.post.b.value = this.b1.texture; this.post.uB.value = this.bloom ? 1 : 0; pass(this.mFinal, null);
    R.shadowMap.autoUpdate = true;
    this.adapt(dt);
  }
  private odd = false; private capped = false; private drops = 0; private dropMs = 0;
  /** Lowers the resolution when frames take too long, raises it again carefully. */
  private adapt(dt: number) {
    if (!this.auto || dt <= 0 || dt > 0.25) return;
    this.frameMs = damp(this.frameMs, dt * 1000, 1.5, dt); this.slowT += dt;
    if (this.slowT < 2.5) return;
    // Phones in power saving mode run at a fixed 30 frames. Fewer pixels do not help there, so give them back.
    if (this.capped) { if (this.frameMs < 36.5) { this.slowT = 0; return; } this.capped = false; this.drops = 0; }
    if (this.drops === 0) this.dropMs = this.frameMs;
    if (this.drops >= 3 && this.frameMs > 31 && this.frameMs < 35.5 && Math.abs(this.frameMs - this.dropMs) < 1.5) { this.capped = true; this.scale = this.quality > 1 ? 1 : this.quality > 0 ? 0.8 : 0.68; this.resize(this.w, this.h, true); this.slowT = 0; return; }
    if (this.frameMs > 27 && this.scale <= 0.46 && this.quality > 0) { this.setQuality(0); this.slowT = 0; return; }
    const base = this.quality > 1 ? 1 : this.quality > 0 ? 0.8 : 0.68;
    let s = this.scale;
    if (this.frameMs > 21.5) { s = Math.max(0.45, s * 0.86); this.drops++; } else if (this.frameMs < 17.4 && s < base) s = Math.min(base, s * 1.05);
    if (Math.abs(s - this.scale) > 0.012) { this.scale = clamp(s, 0.45, 1); this.resize(this.w, this.h, true); this.slowT = s < base ? 0 : 1; } else this.slowT = 1.5;
  }
  get ms() { return this.frameMs; }
}
