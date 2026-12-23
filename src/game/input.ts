import { clamp, clamp01 } from '../core/math';
import { screenState, toApp, unit } from '../core/screen';

export interface StickView { on: boolean; x: number; y: number; dx: number; dy: number; k: number; hot: boolean }
interface Btn { id: string; el: HTMLElement; down?: () => void; up?: () => void; drag?: (dx: number, dy: number, end: boolean, moved: boolean) => void }
/** Everything the player wants to do in this frame, whatever the device. */
export class Input {
  mx = 0; mz = 0; sprint = false; aim: number | null = null; fire = false; tap = false; crouch = false; moveK = 0;
  L: StickView = { on: false, x: 0, y: 0, dx: 0, dy: 0, k: 0, hot: false }; R: StickView = { on: false, x: 0, y: 0, dx: 0, dy: 0, k: 0, hot: false };
  keys = new Set<string>(); mouse = { x: 0, y: 0, l: false, r: false, seen: false }; once = new Set<string>(); enabled = false; sens = 1; leftHanded = false;
  private lid = -1; private rid = -1; private rt = 0; private btns: Btn[] = []; private bid = new Map<number, { b: Btn; x: number; y: number; moved: boolean }>(); private off: (() => void)[] = []; lastTouch = 0;

  constructor(private area: HTMLElement) {
    const on = (t: EventTarget, n: string, f: (e: any) => void) => { t.addEventListener(n, f, { passive: false }); this.off.push(() => t.removeEventListener(n, f)); };
    on(area, 'pointerdown', (e: PointerEvent) => this.down(e)); on(window, 'pointermove', (e: PointerEvent) => this.move(e)); on(window, 'pointerup', (e: PointerEvent) => this.up(e)); on(window, 'pointercancel', (e: PointerEvent) => this.up(e));
    on(window, 'keydown', (e: KeyboardEvent) => { if (!this.enabled || (e.target as Element)?.tagName === 'INPUT') return; const k = e.code; if (!this.keys.has(k)) this.once.add(k); this.keys.add(k); if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault(); });
    on(window, 'keyup', (e: KeyboardEvent) => this.keys.delete(e.code)); on(window, 'blur', () => this.reset());
  }
  dispose() { for (const f of this.off) f(); }
  reset() { this.keys.clear(); this.once.clear(); this.lid = this.rid = -1; this.L.on = this.R.on = false; this.mouse.l = this.mouse.r = false; for (const q of this.bid.values()) q.b.el.classList.remove('on'); this.bid.clear(); this.fire = this.tap = false; this.aim = null; this.mx = this.mz = 0; }
  button(b: Btn) { this.btns.push(b); return b.el; }
  private down(e: PointerEvent) {
    if (!this.enabled) return; const p = toApp(e.clientX, e.clientY), t = e.target as Element;
    const b = this.btns.find((q) => q.el === t || q.el.contains(t)); if (b) { e.preventDefault(); this.bid.set(e.pointerId, { b, x: p.x, y: p.y, moved: false }); b.el.classList.add('on'); b.down?.(); return; }
    if (t.closest('.panel,.nopass')) return; e.preventDefault();
    if (e.pointerType === 'mouse') { this.mouse.seen = true; this.mouse.x = p.x; this.mouse.y = p.y; if (e.button === 0) this.mouse.l = true; if (e.button === 2) this.mouse.r = true; return; }
    this.lastTouch = performance.now(); const left = this.leftHanded ? p.x > screenState.w * 0.56 : p.x < screenState.w * 0.44;
    if (left && this.lid < 0) { this.lid = e.pointerId; const m = 64 * unit(); this.L = { on: true, x: clamp(p.x, m, screenState.w - m), y: clamp(p.y, m, screenState.h - m), dx: 0, dy: 0, k: 0, hot: false }; }
    else if (!left && this.rid < 0) { this.rid = e.pointerId; this.rt = performance.now(); this.R = { on: true, x: p.x, y: p.y, dx: 0, dy: 0, k: 0, hot: false }; }
  }
  private move(e: PointerEvent) {
    const p = toApp(e.clientX, e.clientY); if (e.pointerType === 'mouse') { this.mouse.x = p.x; this.mouse.y = p.y; }
    const b = this.bid.get(e.pointerId); if (b) { const dx = p.x - b.x, dy = p.y - b.y; if (Math.hypot(dx, dy) > 12 * unit()) b.moved = true; b.b.drag?.(dx, dy, false, b.moved); return; }
    const S = e.pointerId === this.lid ? this.L : e.pointerId === this.rid ? this.R : null; if (!S) return;
    const rad = 52 * unit(); S.dx = p.x - S.x; S.dy = p.y - S.y; const d = Math.hypot(S.dx, S.dy); S.k = d / rad;
    // the base follows when the thumb wanders off
    const max = rad * (S === this.L ? 1.75 : 1.5); if (d > max) { S.x += S.dx * (1 - max / d); S.y += S.dy * (1 - max / d); S.dx *= max / d; S.dy *= max / d; S.k = max / rad; }
  }
  private up(e: PointerEvent) {
    const b = this.bid.get(e.pointerId); if (b) { const p = toApp(e.clientX, e.clientY); this.bid.delete(e.pointerId); b.b.el.classList.remove('on'); b.b.drag?.(p.x - b.x, p.y - b.y, true, b.moved); if (e.type === 'pointerup') b.b.up?.(); return; }
    if (e.pointerType === 'mouse') { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.r = false; return; }
    if (e.pointerId === this.lid) { this.lid = -1; this.L.on = false; } else if (e.pointerId === this.rid) { this.rid = -1; if (performance.now() - this.rt < 220 && this.R.k < 0.28) this.tap = true; this.R.on = false; }
  }
  /** `px`,`py` is where the player stands on screen; the mouse aims relative to it. */
  poll(px: number, py: number) {
    const K = this.keys, L = this.L, R = this.R; let x = 0, z = 0; this.sprint = false; this.aim = null; this.fire = false;
    if (L.on && L.k > 0.16) { const k = clamp01((L.k - 0.16) / 0.72), d = Math.hypot(L.dx, L.dy) || 1; x = (L.dx / d) * Math.max(0.35, k); z = (L.dy / d) * Math.max(0.35, k); if (L.k > 1.28) this.sprint = true; L.hot = this.sprint; }
    const kx = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0), kz = (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0);
    if (kx || kz) { const n = Math.hypot(kx, kz), s = K.has('AltLeft') ? 0.5 : 1; x = (kx / n) * s; z = (kz / n) * s; if (K.has('ShiftLeft') || K.has('ShiftRight')) this.sprint = true; }
    this.mx = x; this.mz = z; this.moveK = Math.hypot(x, z);
    if (R.on && R.k > 0.24) { this.aim = Math.atan2(R.dx, R.dy); R.hot = R.hot ? R.k > 0.7 : R.k > 0.84; this.fire = R.hot; } else R.hot = false;
    const m = this.mouse; if (m.r || m.l) { this.aim = Math.atan2(m.x - px, (m.y - py) / 0.77); this.fire = m.l; }
    const tap = this.tap; this.tap = false; const once = new Set(this.once); this.once.clear(); return { tap, once };
  }
}
