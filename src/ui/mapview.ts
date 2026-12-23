import { tr } from '../core/i18n';
import { placeName } from '../data/names';
import type { GameMap } from '../sim/mapgen';
import type { Raid } from '../sim/raid';
import { h } from './dom';

const N = 720, HALF = 104, S = N / (HALF * 2), px = (v: number) => (v + HALF) * S;
/** The survey sheet: contour lines, roads, walls. Drawn once per raid. */
export function drawSheet(m: GameMap): HTMLCanvasElement {
  const c = h('canvas') as HTMLCanvasElement; c.width = c.height = N; const g = c.getContext('2d')!; g.fillStyle = '#1b1a18'; g.fillRect(0, 0, N, N); const w = m.world, st = 2, n = Math.floor((HALF * 2) / st) + 1, H = new Float32Array(n * n); let lo = 1e9, hi = -1e9;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = w.h(i * st - HALF, j * st - HALF); H[j * n + i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const k = (H[j * n + i] - lo) / (hi - lo || 1); g.fillStyle = `rgba(214,190,150,${(0.02 + k * 0.13).toFixed(3)})`; g.fillRect(i * st * S, j * st * S, st * S + 0.5, st * S + 0.5); }
  g.fillStyle = 'rgba(96,140,150,.28)'; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (w.waterDepth(i * st - HALF, j * st - HALF) > 0.05) g.fillRect((i - 0.5) * st * S, (j - 0.5) * st * S, st * S + 0.5, st * S + 0.5);
  for (let z = Math.ceil(lo); z < hi; z += 1) { g.strokeStyle = `rgba(214,190,150,${z % 4 === 0 ? 0.34 : 0.13})`; g.lineWidth = 1; g.beginPath(); for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = H[j * n + i], b = H[j * n + i + 1], d = H[(j + 1) * n + i], e = H[(j + 1) * n + i + 1], p: [number, number][] = []; if (a > z !== b > z) p.push([i + (z - a) / (b - a), j]); if (b > z !== e > z) p.push([i + 1, j + (z - b) / (e - b)]); if (d > z !== e > z) p.push([i + (z - d) / (e - d), j + 1]); if (a > z !== d > z) p.push([i, j + (z - a) / (d - a)]); for (let q = 0; q + 1 < p.length; q += 2) { g.moveTo(p[q][0] * st * S, p[q][1] * st * S); g.lineTo(p[q + 1][0] * st * S, p[q + 1][1] * st * S); } } g.stroke(); }
  g.lineCap = 'round'; g.lineJoin = 'round'; for (const r of m.roads) { g.strokeStyle = r.k === 'asphalt' ? 'rgba(226,214,190,.42)' : r.k === 'schiene' ? 'rgba(226,214,190,.5)' : 'rgba(200,170,120,.3)'; g.lineWidth = r.k === 'schiene' ? 1.6 : Math.max(2, r.w * S * 0.45); g.setLineDash(r.k === 'schiene' ? [6, 4] : r.k === 'erde' ? [9, 7] : []); g.beginPath(); r.pts.forEach(([x, z], i) => (i ? g.lineTo(px(x), px(z)) : g.moveTo(px(x), px(z)))); g.stroke(); } g.setLineDash([]);
  for (const b of m.blds) { g.save(); g.translate(px(b.x), px(b.z)); g.rotate(-b.rot); g.fillStyle = '#0e0d0c'; g.strokeStyle = '#e3d9c4'; g.lineWidth = 2; g.beginPath(); g.rect((-b.w / 2) * S, (-b.d / 2) * S, b.w * S, b.d * S); g.fill(); g.stroke(); g.restore(); }
  g.textAlign = 'center'; g.font = '600 17px "Barlow Condensed"'; for (const p of m.pois) { const y = px(p.z) + (m.blds.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 6) ? 34 : 6); g.lineWidth = 4; g.strokeStyle = 'rgba(20,19,17,.85)'; g.strokeText(placeName(p.name), px(p.x), y); g.fillStyle = 'rgba(236,230,214,.86)'; g.fillText(placeName(p.name), px(p.x), y); }
  return c;
}
/** Sheet plus what the player knows right now. */
export function drawLive(c: HTMLCanvasElement, sheet: HTMLCanvasElement, R: Raid, marks: { x: number; z: number }[], t: number) {
  if (c.width !== N) c.width = c.height = N; const g = c.getContext('2d')!; g.drawImage(sheet, 0, 0); const p = R.player, key = [...p.kit.bag, ...p.kit.pocket].some((q) => q?.id === 'schluessel'); g.textAlign = 'center'; g.font = '600 16px "Barlow Condensed"';
  for (const e of R.exits) { const s = e.spot, x = px(s.x), y = px(s.z); if (s.hatch && !key && Math.hypot(s.x - p.x, s.z - p.z) > 25) continue; const c0 = e.state === 'closed' ? '#77736a' : e.state === 'open' ? '#8fc7a0' : e.state === 'called' ? '#e0a63c' : '#8fc7a0'; g.strokeStyle = c0; g.fillStyle = '#12110f'; g.lineWidth = 3; g.beginPath(); if (s.hatch) g.rect(x - 8, y - 8, 16, 16); else { g.moveTo(x - 12, y + 10); g.lineTo(x, y - 14); g.lineTo(x + 12, y + 10); g.closePath(); } g.fill(); g.stroke(); if (e.state === 'closed') { g.beginPath(); g.moveTo(x - 14, y + 13); g.lineTo(x + 14, y - 15); g.stroke(); } const lab = e.state === 'closed' ? tr(['closed', 'zu']) : s.hatch ? tr(['hatch', 'Luke']) : placeName(s.name); g.lineWidth = 4; g.strokeStyle = 'rgba(20,19,17,.9)'; g.strokeText(lab, x, y + 28); g.fillStyle = c0; g.fillText(lab, x, y + 28); }
  for (const m of marks) { g.fillStyle = '#d9b45a'; g.beginPath(); g.arc(px(m.x), px(m.z), 6 + Math.sin(t * 4), 0, 7); g.fill(); }
  g.save(); g.translate(px(p.x), px(p.z)); g.strokeStyle = 'rgba(212,69,42,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 14 + ((t * 14) % 16), 0, 7); g.stroke(); g.rotate(-p.yaw); g.fillStyle = '#e8573a'; g.strokeStyle = '#12110f'; g.beginPath(); g.moveTo(0, 14); g.lineTo(9, -9); g.lineTo(0, -4); g.lineTo(-9, -9); g.closePath(); g.stroke(); g.fill(); g.restore();
}
