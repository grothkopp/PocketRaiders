import { clamp, clamp01 } from '../core/math';
import { ALL_SOUNDS, SR, synth, type SoundName } from './synth';

export interface PlayOpt { x?: number; y?: number; z?: number; vol?: number; rate?: number; range?: number; occ?: boolean; ui?: boolean; wet?: number; delay?: number }
interface Loop { src: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode; p: StereoPannerNode; name: SoundName; seen: number; vol: number }

/** Plays everything the synth renders. Positions are world coordinates; the listener is the player. */
class AudioEngine {
  ctx: AudioContext | null = null; private master!: GainNode; private sfx!: GainNode; private amb!: GainNode; private mus!: GainNode; private rev!: ConvolverNode; private revIn!: GainNode; private duck!: BiquadFilterNode;
  private buf = new Map<SoundName, AudioBuffer>(); private loops = new Map<string, Loop>(); private last = new Map<string, number>(); private voices = 0; private tick = 0;
  lx = 0; lz = 0; vol = { master: 0.9, sfx: 1, music: 0.7 }; private pendingMusic: [SoundName, number][] = []; private music = new Map<SoundName, { g: GainNode; src: AudioBufferSourceNode }>();
  haptics = true;

  /** Must run inside a tap, otherwise phones keep the sound off. */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume(); return; }
    const C = window.AudioContext ?? (window as any).webkitAudioContext; if (!C) return;
    try { const s = (navigator as any).audioSession; if (s) s.type = 'playback'; } catch { /* older Safari */ }
    const c = (this.ctx = new C({ latencyHint: 'interactive' }) as AudioContext);
    this.master = c.createGain(); const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
    this.duck = c.createBiquadFilter(); this.duck.type = 'lowpass'; this.duck.frequency.value = 20000;
    this.master.connect(this.duck).connect(comp).connect(c.destination);
    this.sfx = c.createGain(); this.amb = c.createGain(); this.mus = c.createGain(); for (const g of [this.sfx, this.amb, this.mus]) g.connect(this.master);
    this.rev = c.createConvolver(); this.revIn = c.createGain(); this.revIn.gain.value = 0.55; this.revIn.connect(this.rev).connect(this.sfx);
    const n = Math.floor(c.sampleRate * 1.9), ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, k = 0.35 * Math.exp(-t * 2.6); lp += (Math.random() * 2 - 1 - lp) * clamp(k * 1.4, 0.05, 0.6); d[i] = lp * Math.exp(-t * 3.1) * (t < 0.012 ? 0 : 1); } for (const [t, a] of [[0.09, 0.5], [0.19, 0.35], [0.31, 0.25]]) { const o = Math.floor((t + ch * 0.013) * c.sampleRate); for (let i = 0; i < 90; i++) d[o + i] += (Math.random() * 2 - 1) * a * (1 - i / 90); } }
    this.rev.buffer = ir; this.applyVol(); void c.resume();
    this.flush();
  }
  applyVol() { if (!this.ctx) return; this.master.gain.value = this.vol.master; this.sfx.gain.value = this.vol.sfx; this.amb.gain.value = this.vol.sfx * 0.9; this.mus.gain.value = this.vol.music; }
  suspend(on: boolean) { if (!this.ctx) return; if (on) void this.ctx.suspend(); else void this.ctx.resume(); }
  /** Muffles everything, for hits and for being down. */
  muffle(k: number) { if (this.ctx) this.duck.frequency.setTargetAtTime(20000 * Math.pow(0.03, clamp01(k)), this.ctx.currentTime, 0.08); }
  private raw = new Map<SoundName, Float32Array[]>(); private busy = 0;
  /** Starts rendering everything in the background, the menu song first. */
  prepare() {
    const order = [...ALL_SOUNDS].sort((a, b) => +b.startsWith('mus_menu') - +a.startsWith('mus_menu') || +a.startsWith('mus') - +b.startsWith('mus')), k = 2, lists = Array.from({ length: k }, (_, i) => order.filter((_, j) => j % k === i));
    for (const l of lists) try { const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); this.busy++; const end = () => { this.busy--; w.terminate(); this.flush(); }; w.onmessage = (e) => { if (e.data.done) return end(); this.raw.set(e.data.n, e.data.d); if (String(e.data.n).startsWith('mus')) this.flush(); }; w.onerror = end; w.postMessage(l); } catch { /* rendered on demand instead */ }
  }
  get ready() { return 1 - (this.busy ? (ALL_SOUNDS.length - this.raw.size) / ALL_SOUNDS.length : 0); }
  private flush() { if (!this.ctx) return; const q = this.pendingMusic; this.pendingMusic = []; for (const [n, v] of q) this.setMusic(n, v); }
  private get(n: SoundName) { let b = this.buf.get(n); if (!b && this.ctx) { let d = this.raw.get(n); if (!d) { if (this.busy) return undefined; d = synth(n); } b = this.ctx.createBuffer(d.length, d[0].length, SR); d.forEach((q, i) => b!.copyToChannel(q as Float32Array<ArrayBuffer>, i)); this.buf.set(n, b); this.raw.delete(n); } return b; }

  play(n: SoundName, o: PlayOpt = {}) {
    const c = this.ctx; if (!c || c.state !== 'running' || this.voices > 42) return;
    const now = c.currentTime, key = n + (o.x === undefined ? '' : Math.round(o.x / 3)); if (now - (this.last.get(key) ?? -1) < 0.028) return; this.last.set(key, now);
    let v = o.vol ?? 1, pan = 0, lp = 20000, wet = o.wet ?? 0;
    if (o.x !== undefined) {
      const dx = o.x - this.lx, dz = o.z! - this.lz, d = Math.hypot(dx, dz), R = o.range ?? 30; if (d > R * 1.15) return;
      const k = clamp01(1 - d / (R * 1.15)); v *= k * k * 0.85 + k * 0.15; pan = clamp(dx / (6 + d * 0.55), -0.92, 0.92); lp = 1400 + 18000 * Math.pow(clamp01(1 - d / Math.max(20, R)), 2.2); if (o.occ) { lp = Math.min(lp, 900); v *= 0.7; } wet += clamp01(d / 45) * 0.8;
    }
    if (v < 0.004) return;
    const b = this.get(n); if (!b) return;
    const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = (o.rate ?? 1) * (o.ui ? 1 : 0.95 + Math.random() * 0.1);
    const g = c.createGain(); g.gain.value = v; const p = c.createStereoPanner(); p.pan.value = pan;
    if (lp < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; s.connect(f).connect(g); } else s.connect(g);
    g.connect(p).connect(this.sfx); if (wet > 0.03) { const w = c.createGain(); w.gain.value = wet; p.connect(w).connect(this.revIn); }
    this.voices++; s.onended = () => { this.voices--; p.disconnect(); }; s.start(now + (o.delay ?? 0));
  }
  /** Keeps a positional loop alive; call every frame, it stops by itself when no longer called. */
  loop(id: string, n: SoundName, x: number, z: number, vol: number, range: number, rate = 1, occ = false) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const dx = x - this.lx, dz = z - this.lz, d = Math.hypot(dx, dz), k = clamp01(1 - d / range), v = vol * k * k; let l = this.loops.get(id);
    if (!l) { if (v < 0.006 || this.loops.size > 15) return; const b = this.get(n); if (!b) return; const src = c.createBufferSource(); src.buffer = b; src.loop = true; const g = c.createGain(); g.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'lowpass'; const p = c.createStereoPanner(); src.connect(f).connect(g).connect(p).connect(this.sfx); src.start(0, Math.random() * b.duration); l = { src, g, f, p, name: n, seen: 0, vol: 0 }; this.loops.set(id, l); }
    l.seen = this.tick; const t = c.currentTime; l.g.gain.setTargetAtTime(v * (occ ? 0.6 : 1), t, 0.07); l.f.frequency.setTargetAtTime(occ ? 700 : 900 + 15000 * k * k, t, 0.1); l.p.pan.setTargetAtTime(clamp(dx / (6 + d * 0.55), -0.92, 0.92), t, 0.07); l.src.playbackRate.setTargetAtTime(rate, t, 0.08);
  }
  /** Loop without a position: wind, rain, room tone. */
  bed(id: string, n: SoundName, vol: number, rate = 1, lp = 18000) {
    const c = this.ctx; if (!c || c.state !== 'running') return; let l = this.loops.get('bed:' + id);
    if (!l) { if (vol < 0.003) return; const b = this.get(n); if (!b) return; const src = c.createBufferSource(); src.buffer = b; src.loop = true; const g = c.createGain(); g.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'lowpass'; const p = c.createStereoPanner(); src.connect(f).connect(g).connect(p).connect(this.amb); src.start(); l = { src, g, f, p, name: n, seen: 0, vol: 0 }; this.loops.set('bed:' + id, l); }
    l.seen = this.tick; const t = c.currentTime; l.g.gain.setTargetAtTime(vol, t, 0.5); l.f.frequency.setTargetAtTime(lp, t, 0.3); l.src.playbackRate.setTargetAtTime(rate, t, 0.4);
  }
  endFrame() { this.tick++; if (!this.ctx) return; for (const [id, l] of this.loops) if (this.tick - l.seen > 2) { l.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12); const s = l.src; this.loops.delete(id); setTimeout(() => { try { s.stop(); l.p.disconnect(); } catch { /* already gone */ } }, 700); } }
  stopLoops() { this.tick += 5; this.endFrame(); }
  setMusic(n: SoundName, vol: number, fade = 1.8) {
    if (!this.ctx) { this.pendingMusic = this.pendingMusic.filter((q) => q[0] !== n); this.pendingMusic.push([n, vol]); return; }
    let m = this.music.get(n); if (!m) { if (vol <= 0) { this.pendingMusic = this.pendingMusic.filter((q) => q[0] !== n); return; } const b = this.get(n); if (!b) { this.pendingMusic = this.pendingMusic.filter((q) => q[0] !== n); this.pendingMusic.push([n, vol]); return; } const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true; const g = this.ctx.createGain(); g.gain.value = 0; src.connect(g).connect(this.mus); src.start(); m = { g, src }; this.music.set(n, m); }
    m.g.gain.setTargetAtTime(vol, this.ctx.currentTime, fade / 3);
    if (vol <= 0) { const q = m; this.music.delete(n); setTimeout(() => { try { q.src.stop(); q.g.disconnect(); } catch { /* already gone */ } }, fade * 2500); }
  }
  buzz(p: number | number[]) { if (this.haptics) try { navigator.vibrate?.(p); } catch { /* not supported */ } }
}
export const audio = new AudioEngine();
