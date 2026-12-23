/**
 * Keeps the game in landscape. When the phone is held upright, the whole app is turned by 90 degrees
 * instead of asking the player to do it, so pointer positions have to be translated as well.
 */
export const screenState = { w: 844, h: 390, rot: false, touch: false, /** notch on the left and right */ sl: 0, sr: 0 };
type Fn = () => void; const subs: Fn[] = [];
export const onResize = (f: Fn) => { subs.push(f); };
let app: HTMLElement;
export function toApp(x: number, y: number) { return screenState.rot ? { x: y, y: screenState.h - x } : { x, y }; }
function layout() {
  const vw = window.innerWidth, vh = window.innerHeight, touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; screenState.touch = touch;
  const rot = vh > vw * 1.05 && touch; screenState.rot = rot; const w = rot ? vh : vw, h = rot ? vw : vh; screenState.w = w; screenState.h = h;
  app.style.width = w + 'px'; app.style.height = h + 'px'; app.style.transform = rot ? `translateX(${vw}px) rotate(90deg)` : ''; app.classList.toggle('rot', rot);
  // interface scale: designed for 390 px of height
  app.style.setProperty('--u', String(Math.max(0.82, Math.min(1.5, h / 390)))); document.documentElement.style.fontSize = Math.max(13, Math.min(24, (h / 390) * 16)) + 'px';
  const cs = getComputedStyle(app); screenState.sl = parseFloat(cs.getPropertyValue('--sl')) || 0; screenState.sr = parseFloat(cs.getPropertyValue('--sr')) || 0;
  for (const f of subs) f();
}
export const unit = () => Math.max(0.82, Math.min(1.5, screenState.h / 390));
let lock: any = null;
async function wake() { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* battery saver */ } }
export function initScreen(root: HTMLElement) {
  app = root; layout(); let t = 0; const later = () => { layout(); clearTimeout(t); t = window.setTimeout(layout, 260); };
  window.addEventListener('resize', later); window.addEventListener('orientationchange', later); document.addEventListener('fullscreenchange', later); window.visualViewport?.addEventListener('resize', later);
  // no zoom, no text selection, no menus, no pull to refresh
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  for (const n of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(n, stop, { passive: false } as any);
  // browsers disagree about scrolling inside a turned page, so there it is done by hand
  let sc: HTMLElement | null = null, sy = 0, v = 0; const glide = () => { if (!sc || Math.abs(v) < 0.3) return; sc.scrollTop -= v; v *= 0.94; requestAnimationFrame(glide); };
  document.addEventListener('touchstart', (e) => { const t = e.target as Element; sc = screenState.rot && t?.tagName !== 'INPUT' ? t?.closest?.<HTMLElement>('.scroll') ?? null : null; sy = toApp(e.touches[0].clientX, e.touches[0].clientY).y; v = 0; }, { passive: true });
  document.addEventListener('touchmove', (e) => { if (!sc) return; const y = toApp(e.touches[0].clientX, e.touches[0].clientY).y; v = y - sy; sy = y; sc.scrollTop -= v; stop(e); }, { passive: false }); document.addEventListener('touchend', () => { if (sc) requestAnimationFrame(glide); }, { passive: true });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || !(e.target as Element)?.closest?.('.scroll')) stop(e); }, { passive: false });
  let last = 0; document.addEventListener('touchend', (e) => { const n = performance.now(); if (n - last < 320 && !(e.target as Element)?.closest?.('button,.tap,input')) stop(e); last = n; }, { passive: false }); document.addEventListener('dblclick', stop, { passive: false });
  window.addEventListener('wheel', (e) => { if (e.ctrlKey) stop(e); }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && lock) void wake(); });
}
export const isStandalone = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as any).standalone === true;
export const canFullscreen = () => !!(document.documentElement.requestFullscreen || (document.documentElement as any).webkitRequestFullscreen);
/** Has to run inside a tap. Silently does nothing where the browser refuses. */
export async function goFullscreen() {
  void wake(); const d = document.documentElement as any; if (!screenState.touch || isStandalone() || document.fullscreenElement) return;
  try { await (d.requestFullscreen?.({ navigationUI: 'hide' }) ?? d.webkitRequestFullscreen?.()); await (screen.orientation as any)?.lock?.('landscape'); } catch { /* iPhones only know the home screen */ }
}
