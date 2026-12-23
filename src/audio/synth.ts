/**
 * Every sound of the game is computed here, there are no samples. Each recipe fills a Float32Array at SR.
 */
export const SR = 32000;
const TAU = Math.PI * 2;
let seed = 1;
const rn = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
const buf = (s: number) => new Float32Array(Math.floor(s * SR));
type F = (t: number, i: number) => number;
const make = (s: number, f: F) => { const b = buf(s); for (let i = 0; i < b.length; i++) b[i] = f(i / SR, i); return b; };
const env = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp(-(t - a) / d));
const mix = (to: Float32Array, from: Float32Array, at = 0, g = 1) => { const o = Math.floor(at * SR); for (let i = 0; i < from.length && i + o < to.length; i++) if (i + o >= 0) to[i + o] += from[i] * g; return to; };
/** State variable filter, good enough for every noise in here. */
function filt(b: Float32Array, type: 'lp' | 'bp' | 'hp', fr: number | ((t: number) => number), q = 0.8) {
  let lo = 0, ba = 0; const o = new Float32Array(b.length);
  for (let i = 0; i < b.length; i++) { const f = 2 * Math.sin((Math.PI * Math.min(SR / 6.5, typeof fr === 'number' ? fr : fr(i / SR))) / SR); const hi = b[i] - lo - ba / q; ba += f * hi; lo += f * ba; o[i] = type === 'lp' ? lo : type === 'bp' ? ba : hi; }
  return o;
}
const noise = (s: number) => make(s, () => rn());
const shape = (b: Float32Array, f: F) => { for (let i = 0; i < b.length; i++) b[i] *= f(i / SR, i); return b; };
const drive = (b: Float32Array, k: number) => { for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * k); return b; };
const norm = (b: Float32Array, p = 0.9) => { let m = 1e-6; for (const v of b) m = Math.max(m, Math.abs(v)); for (let i = 0; i < b.length; i++) b[i] *= p / m; return b; };
/** Makes a buffer loop without a click by folding its tail into the start. */
const seamless = (b: Float32Array, x = 0.4) => { const n = Math.floor(x * SR), o = b.slice(0, b.length - n); for (let i = 0; i < n; i++) { const k = i / n; o[i] = b[i] * Math.sqrt(k) + b[b.length - n + i] * Math.sqrt(1 - k); } return o; };
const sine = (f: number | ((t: number) => number), s: number) => { let p = 0; return make(s, (t) => { p += (typeof f === 'number' ? f : f(t)) / SR; return Math.sin(p * TAU); }); };
const saw = (f: number | ((t: number) => number), s: number) => { let p = 0; return make(s, (t) => { const d = (typeof f === 'number' ? f : f(t)) / SR; p = (p + d) % 1; const e = p < d ? p / d : p > 1 - d ? (p - 1) / d : 0; return 2 * p - 1 - (p < d ? 2 * e - e * e - 1 : p > 1 - d ? e * e + 2 * e + 1 : 0); }); };
/** Struck metal: inharmonic partials that die at different speeds. */
const metal = (f: number, s: number, d: number, parts = [1, 1.53, 2.31, 2.94, 4.17, 5.43], bright = 0.7) => { const o = buf(s); parts.forEach((p, k) => { const a = Math.pow(bright, k), ph = rn() * 3; for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] += Math.sin(TAU * f * p * t + ph) * a * Math.exp(-t / (d / (1 + k * 0.6))); } }); return o; };

function gun(o: { body: number; crack: number; len: number; low: number; dr: number; tail: number }) {
  const b = buf(o.len);
  mix(b, shape(filt(noise(o.len), 'lp', (t) => 300 + o.crack * Math.exp(-t * 34), 0.7), (t) => env(t, 0.0006, 0.045)), 0, 2.2);
  mix(b, shape(filt(noise(o.len), 'bp', o.body, 0.9), (t) => env(t, 0.001, o.tail)), 0, 1.1);
  mix(b, shape(sine((t) => o.low * (1 + 2.6 * Math.exp(-t * 42)), 0.22), (t) => env(t, 0.001, 0.055)), 0, 1.5);
  mix(b, shape(filt(noise(0.012), 'hp', 3800), (t) => 1 - t / 0.012), 0, 1.1);
  return norm(drive(b, o.dr), 0.95);
}
const step = (kind: 'dirt' | 'hard' | 'wet' | 'soft') => {
  const b = buf(0.3);
  const f = { dirt: [900, 0.05, 0.7], hard: [1700, 0.028, 1.2], wet: [1300, 0.09, 1.4], soft: [420, 0.05, 0.5] }[kind];
  mix(b, shape(filt(noise(0.28), 'bp', (t) => f[0] * (1 - t), f[2]), (t) => env(t, 0.004, f[1])), 0, 1);
  mix(b, shape(filt(noise(0.2), 'bp', f[0] * 1.6, 0.8), (t) => env(t, 0.012, f[1] * 0.9)), 0.062, 0.55);
  mix(b, shape(sine((t) => 95 - t * 170, 0.12), (t) => env(t, 0.003, 0.028)), 0, kind === 'hard' ? 0.9 : 0.6);
  if (kind === 'wet') mix(b, shape(filt(noise(0.25), 'bp', (t) => 700 + 2600 * t * 5, 4), (t) => env(t, 0.03, 0.05)), 0.03, 1);
  if (kind === 'dirt') for (let i = 0; i < 7; i++) mix(b, shape(filt(noise(0.01), 'hp', 2500), () => 1), 0.01 + Math.abs(rn()) * 0.1, 0.35);
  return norm(b, 0.8);
};
/** Radio mumble: a voice made of a buzz and two formants, without words. */
function voice(mood: 'calm' | 'angry' | 'scared', syl: number) {
  const L = syl * (mood === 'calm' ? 0.19 : 0.14) + 0.15, b = buf(L), V = [[730, 1090], [530, 1840], [390, 1990], [570, 840], [440, 1020]], f0 = mood === 'calm' ? 112 : mood === 'angry' ? 138 : 172;
  const s = saw((t) => f0 * (1 + 0.09 * Math.sin(t * 9) + (mood === 'scared' ? 0.25 * Math.sin(t * 14) : 0) - t * 0.12), L);
  for (let k = 0; k < syl; k++) { const at = (k * (L - 0.15)) / syl, d = ((L - 0.15) / syl) * (0.75 + 0.2 * rn()), v = V[Math.floor((rn() * 0.5 + 0.5) * 4.99)], n = Math.floor(d * SR), o = Math.floor(at * SR), sl = s.slice(o, o + n); if (sl.length < 10) continue; const e = (t: number) => Math.sin(Math.min(1, t / d) * Math.PI) ** 0.6; mix(b, shape(filt(sl, 'bp', v[0], 5), e), at, 1.1); mix(b, shape(filt(sl, 'bp', v[1], 7), e), at, 0.8); if (rn() > 0) mix(b, shape(filt(noise(0.04), 'hp', 3000), (t) => 1 - t / 0.04), at, 0.13); }
  return norm(drive(filt(filt(b, 'hp', 420), 'lp', 2700), mood === 'angry' ? 5 : 2.6), 0.8);
}

const R = {
  // weapons
  g_spatz: () => gun({ body: 1500, crack: 7000, len: 0.45, low: 130, dr: 2.4, tail: 0.07 }), g_ratsche: () => gun({ body: 1900, crack: 6500, len: 0.3, low: 115, dr: 2.8, tail: 0.045 }),
  g_besen: () => gun({ body: 700, crack: 5200, len: 0.8, low: 68, dr: 4, tail: 0.15 }), g_kardan: () => gun({ body: 1100, crack: 8000, len: 0.5, low: 88, dr: 3.4, tail: 0.085 }),
  g_langholz: () => gun({ body: 850, crack: 9500, len: 1.1, low: 62, dr: 4.6, tail: 0.2 }), g_hammer: () => gun({ body: 800, crack: 7500, len: 0.42, low: 76, dr: 4, tail: 0.075 }),
  g_leise: () => norm(mix(shape(filt(noise(0.22), 'lp', (t) => 500 + 1900 * Math.exp(-t * 40)), (t) => env(t, 0.002, 0.035)), metal(900, 0.12, 0.02), 0.01, 0.12), 0.6),
  g_nagler: () => { const b = shape(sine((t) => 190 * Math.exp(-t * 9) + 60, 0.4), (t) => env(t, 0.001, 0.05)); mix(b, shape(filt(noise(0.2), 'bp', 900, 1.2), (t) => env(t, 0.001, 0.02)), 0, 1.6); mix(b, metal(310, 0.35, 0.09, [1, 1.9, 3.2]), 0.004, 0.25); return norm(b, 0.7); },
  g_umspanner: () => { const b = shape(filt(noise(0.22), 'bp', (t) => 2600 + 1500 * Math.sin(t * 240), 1.5), (t, i) => env(t, 0.002, 0.07) * ((i >> 6) & 1 ? 1 : 0.25)); mix(b, shape(saw(98, 0.22), (t) => env(t, 0.003, 0.06)), 0, 0.7); return norm(drive(b, 3), 0.7); },
  m_shot: () => { const b = shape(filt(noise(0.35), 'bp', (t) => 700 + 2600 * Math.exp(-t * 30), 1.2), (t) => env(t, 0.001, 0.05)); mix(b, shape(saw((t) => 260 * Math.exp(-t * 16) + 50, 0.3), (t) => env(t, 0.001, 0.045)), 0, 0.9); return norm(drive(b, 3), 0.9); },
  m_mortar: () => { const b = shape(sine((t) => 160 * Math.exp(-t * 6) + 45, 0.7), (t) => env(t, 0.003, 0.14)); mix(b, shape(filt(noise(0.6), 'lp', (t) => 1800 * Math.exp(-t * 9) + 120), (t) => env(t, 0.004, 0.12)), 0, 1.4); return norm(b, 0.95); },
  whistle: () => shape(sine((t) => 1900 - t * 720, 1.5), (t) => 0.4 * Math.min(1, t * 1.2) * (t > 1.45 ? 0 : 1) * (0.7 + 0.3 * Math.sin(t * 90))),
  boom: () => { const b = buf(2.6); mix(b, shape(filt(noise(2.6), 'lp', (t) => 3800 * Math.exp(-t * 5.5) + 90), (t) => env(t, 0.002, 0.4)), 0, 2); mix(b, shape(sine((t) => 85 * Math.exp(-t * 3.2) + 26, 1.6), (t) => env(t, 0.004, 0.42)), 0, 1.8); for (let i = 0; i < 24; i++) mix(b, shape(filt(noise(0.03), 'bp', 900 + 1400 * Math.abs(rn())), (t) => env(t, 0.001, 0.008)), 0.25 + Math.abs(rn()) * 1.4, 0.35 * Math.abs(rn())); return norm(drive(b, 2.6), 1); },
  emp: () => { const b = shape(saw((t) => 1500 * Math.exp(-t * 5) + 45, 1.3), (t) => env(t, 0.002, 0.28)); mix(b, shape(filt(noise(1.2), 'bp', (t) => 5200 * Math.exp(-t * 3) + 300, 2), (t, i) => env(t, 0.002, 0.24) * (0.4 + 0.6 * ((i >> 7) & 1))), 0, 1.6); return norm(drive(b, 2), 0.85); },
  smoke: () => norm(shape(filt(noise(2), 'bp', (t) => 3200 - t * 900, 0.8), (t) => Math.min(1, t * 9) * Math.exp(-t * 1.4)), 0.45),
  ring: () => { const b = buf(0.62); for (let i = 0; i < 13; i++) mix(b, metal(i % 2 ? 2350 : 2080, 0.09, 0.04, [1, 2.4, 3.9]), i * 0.046, 1); return norm(b, 0.7); },
  // impacts
  h_stein: () => norm(mix(shape(filt(noise(0.2), 'bp', 2100, 0.8), (t) => env(t, 0.0008, 0.018)), shape(filt(noise(0.2), 'hp', 3200), (t) => env(t, 0.012, 0.04)), 0.01, 0.35), 0.7),
  h_metall: () => norm(mix(metal(820 + rn() * 100, 0.6, 0.12), shape(noise(0.02), (t) => 1 - t / 0.02), 0, 0.8), 0.65), h_ping: () => { const b = shape(sine((t) => 3100 - t * 2300, 0.4), (t) => env(t, 0.001, 0.08)); mix(b, metal(1480, 0.4, 0.09), 0, 0.5); return norm(b, 0.6); },
  h_holz: () => norm(mix(shape(sine((t) => 380 * Math.exp(-t * 14) + 90, 0.2), (t) => env(t, 0.001, 0.03)), shape(filt(noise(0.15), 'bp', 1200), (t) => env(t, 0.001, 0.015)), 0, 1), 0.65), h_erde: () => norm(shape(filt(noise(0.2), 'lp', 700), (t) => env(t, 0.001, 0.035)), 0.6),
  h_weak: () => { const b = metal(540, 0.5, 0.1, [1, 1.7, 2.6, 4.4]); mix(b, shape(filt(noise(0.3), 'bp', 3000, 1.6), (t, i) => env(t, 0.001, 0.05) * ((i >> 6) & 1)), 0.006, 1.1); return norm(b, 0.8); },
  h_flesh: () => norm(mix(shape(filt(noise(0.2), 'lp', 900), (t) => env(t, 0.001, 0.03)), shape(sine((t) => 150 - t * 300, 0.15), (t) => env(t, 0.001, 0.03)), 0, 1), 0.75),
  h_shield: () => norm(mix(shape(sine((t) => 1250 + 500 * Math.sin(t * 130), 0.3), (t) => env(t, 0.001, 0.06)), shape(filt(noise(0.2), 'bp', 4200, 2), (t) => env(t, 0.001, 0.03)), 0, 0.8), 0.55), shieldbreak: () => { const b = shape(sine((t) => 1700 * Math.exp(-t * 5) + 110, 0.9), (t) => env(t, 0.001, 0.2)); for (let i = 0; i < 12; i++) mix(b, metal(1800 + Math.abs(rn()) * 2800, 0.2, 0.05), Math.abs(rn()) * 0.28, 0.25); return norm(b, 0.8); },
  hitmark: () => norm(shape(filt(noise(0.05), 'bp', 2600, 3), (t) => env(t, 0.0005, 0.008)), 0.35), hitweak: () => norm(mix(shape(sine(1900, 0.09), (t) => env(t, 0.0005, 0.02)), shape(sine(2850, 0.09), (t) => env(t, 0.0005, 0.015)), 0.012, 0.8), 0.35),
  // movement and hands
  s_dirt: () => step('dirt'), s_dirt2: () => step('dirt'), s_hard: () => step('hard'), s_hard2: () => step('hard'), s_wet: () => step('wet'), s_soft: () => step('soft'), roll: () => norm(shape(filt(noise(0.5), 'bp', (t) => 500 + 700 * Math.sin(t * 7), 0.7), (t) => Math.sin(Math.min(1, t / 0.45) * Math.PI)), 0.5),
  rustle: () => norm(shape(filt(noise(0.35), 'hp', 2300), (t) => Math.sin(Math.min(1, t / 0.33) * Math.PI) * (0.5 + 0.5 * Math.abs(Math.sin(t * 70)))), 0.35), swap: () => { const b = buf(0.35); mix(b, metal(700, 0.12, 0.03), 0.03, 0.6); mix(b, shape(filt(noise(0.15), 'bp', 1300), (t) => env(t, 0.01, 0.03)), 0, 0.8); mix(b, metal(1150, 0.1, 0.02), 0.2, 0.5); return norm(b, 0.4); },
  reload: () => { const b = buf(0.4); mix(b, metal(520, 0.12, 0.022), 0, 0.8); mix(b, shape(filt(noise(0.1), 'bp', 2100), (t) => env(t, 0.001, 0.012)), 0, 1); mix(b, shape(filt(noise(0.14), 'bp', 900), (t) => env(t, 0.02, 0.03)), 0.1, 0.5); return norm(b, 0.5); }, loaded: () => { const b = buf(0.32); mix(b, metal(830, 0.1, 0.02), 0, 1); mix(b, metal(610, 0.14, 0.025), 0.11, 1.1); mix(b, shape(filt(noise(0.05), 'bp', 2400), (t) => env(t, 0.001, 0.009)), 0.11, 1); return norm(b, 0.55); }, empty: () => norm(metal(1500, 0.08, 0.012), 0.35),
  cloth: () => norm(shape(filt(noise(0.7), 'bp', (t) => 1500 + 600 * Math.sin(t * 21), 0.8), (t) => 0.4 + 0.6 * Math.abs(Math.sin(t * 9)) * Math.exp(-t * 1.2)), 0.3), healed: () => norm(mix(shape(sine(520, 0.5), (t) => env(t, 0.02, 0.12)), shape(sine(780, 0.5), (t) => env(t, 0.02, 0.14)), 0.09, 0.8), 0.3), search: () => { const b = buf(1); for (let i = 0; i < 9; i++) mix(b, i % 3 ? shape(filt(noise(0.12), 'bp', 700 + Math.abs(rn()) * 1800), (t) => env(t, 0.01, 0.03)) : metal(500 + Math.abs(rn()) * 900, 0.12, 0.02), i * 0.1 + Math.abs(rn()) * 0.05, 0.7); return norm(b, 0.4); },
  open: () => { const b = shape(saw((t) => 74 + 46 * Math.sin(t * 11) + 20 * rn(), 0.45), (t) => 0.5 * Math.sin(Math.min(1, t / 0.42) * Math.PI)); const c = filt(b, 'bp', 1100, 3); mix(c, metal(280, 0.4, 0.08), 0.36, 0.5); return norm(c, 0.45); }, reveal: () => norm(mix(shape(filt(noise(0.09), 'bp', 1700), (t) => env(t, 0.002, 0.015)), metal(1900, 0.1, 0.02), 0.01, 0.2), 0.3), pick: () => norm(mix(shape(filt(noise(0.14), 'bp', 1100), (t) => env(t, 0.004, 0.025)), metal(980, 0.12, 0.02), 0.03, 0.4), 0.42), throw: () => norm(shape(filt(noise(0.3), 'bp', (t) => 500 + 2200 * t * 3, 1.4), (t) => Math.sin(Math.min(1, t / 0.25) * Math.PI)), 0.35), clink: () => norm(metal(1700, 0.16, 0.03), 0.35),
  // machines
  l_melder: () => { const b = mix(shape(saw(148, 2), () => 0.35), shape(saw(151.5, 2), () => 0.35)); mix(b, shape(filt(noise(2), 'bp', 1900, 1), (t) => 0.5 + 0.4 * Math.sin(t * TAU * 23)), 0, 0.5); return norm(filt(seamless(b), 'lp', 2600), 0.5); }, l_nieter: () => { const b = shape(filt(noise(2.4), 'bp', (t) => 520 + 60 * Math.sin(t * TAU * 5), 1.2), () => 1.4); mix(b, saw(61, 2.4), 0, 0.5); mix(b, sine((t) => 940 + 25 * Math.sin(t * TAU * 2.5), 2.4), 0, 0.12); return norm(drive(seamless(b), 1.4), 0.6); },
  l_assel: () => { const b = buf(1.6); for (let i = 0; i < 26; i++) mix(b, shape(filt(noise(0.02), 'bp', 2600 + rn() * 900, 4), (t) => env(t, 0.001, 0.005)), i * 0.06 + rn() * 0.012, 1); return norm(b, 0.5); }, l_tick: () => { const b = buf(2.2); for (const t of [0.1, 0.22, 0.9, 1.5, 1.58, 1.66]) mix(b, metal(2600, 0.05, 0.007, [1, 1.8]), t, 0.8); return norm(b, 0.4); },
  l_walze: () => { const b = shape(filt(noise(2), 'lp', 260), (t) => 1 + 0.6 * Math.sin(t * TAU * 6)); mix(b, shape(saw(47, 2), (t) => 0.6 + 0.4 * Math.sin(t * TAU * 12))); for (let i = 0; i < 12; i++) mix(b, metal(210 + (i % 3) * 40, 0.12, 0.025), i / 6, 0.35); return norm(drive(seamless(b), 1.8), 0.7); }, l_brenner: () => { const b = shape(saw(38, 2), (t) => 0.7 + 0.3 * Math.sin(t * TAU * 9.5)); mix(b, shape(filt(noise(2), 'bp', 330, 1.4), (t) => 0.5 + 0.5 * Math.sin(t * TAU * 3)), 0, 0.9); return norm(filt(seamless(b), 'lp', 900), 0.6); }, l_flame: () => { const b = filt(noise(2), 'bp', (t) => 480 + 160 * Math.sin(t * 31) + 90 * Math.sin(t * 71), 0.6); mix(b, filt(noise(2), 'lp', 140), 0, 1.6); return norm(drive(seamless(b), 2), 0.8); }, l_steiger: () => { const b = shape(saw(31, 2.4), (t) => 0.7 + 0.3 * Math.sin(t * TAU * 5)); mix(b, saw(46.7, 2.4), 0, 0.5); mix(b, sine((t) => 310 + 40 * Math.sin(t * TAU * 1.25), 2.4), 0, 0.12); return norm(filt(seamless(b), 'lp', 700), 0.65); }, l_ober: () => { const b = shape(saw(23.1, 5), (t) => 0.8 + 0.2 * Math.sin(t * TAU * 0.4)); mix(b, saw(34.8, 5), 0, 0.6); mix(b, sine((t) => 69 + 2 * Math.sin(t * TAU * 0.6), 5), 0, 0.8); mix(b, filt(noise(5), 'bp', 180, 3), 0, 0.5); return norm(filt(seamless(b, 0.8), 'lp', 420), 0.8); }, l_beam: () => { const b = mix(saw(110, 2), saw(111.7, 2)); mix(b, saw(220.9, 2), 0, 0.7); mix(b, filt(noise(2), 'bp', 2600, 1.2), 0, 0.9); return norm(drive(seamless(b), 2.4), 0.8); }, l_fire: () => { const b = filt(noise(3), 'lp', 300); for (let i = 0; i < 40; i++) mix(b, shape(filt(noise(0.02), 'hp', 1800), (t) => env(t, 0.001, 0.004)), Math.abs(rn()) * 2.8, 0.9 * Math.abs(rn())); return norm(seamless(b), 0.6); },
  mstep: () => { const b = shape(sine((t) => 95 * Math.exp(-t * 11) + 36, 0.5), (t) => env(t, 0.003, 0.09)); mix(b, metal(170, 0.5, 0.1), 0.01, 0.5); mix(b, shape(filt(noise(0.3), 'lp', 900), (t) => env(t, 0.002, 0.05)), 0, 0.8); return norm(b, 0.8); }, bigstep: () => { const b = shape(sine((t) => 62 * Math.exp(-t * 4) + 24, 2.2), (t) => env(t, 0.008, 0.42)); mix(b, shape(filt(noise(1.8), 'lp', (t) => 700 * Math.exp(-t * 6) + 60), (t) => env(t, 0.006, 0.3)), 0, 1.5); mix(b, metal(58, 2, 0.6, [1, 2.76, 5.4, 8.9], 0.55), 0.03, 0.5); mix(b, shape(saw((t) => 190 - t * 60, 0.9), (t) => 0.13 * Math.sin(Math.min(1, t / 0.9) * Math.PI)), 0.75, 1); return norm(drive(b, 1.6), 1); },
  horn: () => { const L = 3.6, b = buf(L), e = (t: number) => Math.min(1, t * 2.4) * Math.min(1, (L - t) * 1.1); for (const [f, g] of [[49, 1], [49.6, 0.9], [73.5, 0.8], [98.4, 0.6], [147.4, 0.35]]) mix(b, shape(saw((t) => f * (1 - 0.05 * Math.exp(-t * 3)), L), e), 0, g); return norm(drive(filt(b, 'lp', (t) => 280 + 900 * Math.min(1, t * 0.9), 0.9), 2.2), 1); },
  siren: () => norm(drive(shape(saw((t) => 420 + 620 * Math.min(1, t / 1.6), 1.9), (t) => Math.min(1, t * 6)), 1.4), 0.5), alarm: () => { const b = buf(2); for (let i = 0; i < 4; i++) mix(b, shape(saw((t) => (t % 0.25 < 0.125 ? 880 : 660), 0.45), (t) => Math.min(1, t * 40) * Math.min(1, (0.45 - t) * 30)), i * 0.5, 1); return norm(drive(filt(b, 'bp', 1200, 0.7), 2), 0.7); }, suspect: () => { const b = buf(0.5); for (const [t, f] of [[0, 520], [0.13, 390], [0.3, 610]]) mix(b, shape(filt(saw(f, 0.1), 'bp', f * 3, 3), (q) => env(q, 0.004, 0.03)), t, 1); return norm(b, 0.5); }, spotted: () => { const b = shape(filt(saw((t) => 130 + 520 * t, 0.6), 'bp', (t) => 700 + 2200 * t, 2.4), (t) => Math.min(1, t * 20) * Math.min(1, (0.6 - t) * 12)); mix(b, metal(330, 0.5, 0.1), 0, 0.4); return norm(drive(b, 3), 0.75); }, calm: () => norm(shape(filt(saw((t) => 420 - 300 * t, 0.5), 'bp', 900, 2), (t) => env(t, 0.02, 0.14)), 0.35),
  windup: () => norm(shape(filt(saw((t) => 70 + 420 * t * t, 1), 'bp', (t) => 500 + 1600 * t, 1.8), (t) => Math.min(1, t * 3) * Math.min(1, (1 - t) * 14)), 0.7), leap: () => norm(shape(filt(saw((t) => 900 - 900 * t, 0.4), 'bp', 2400, 2), (t, i) => env(t, 0.004, 0.09) * (((i >> 7) & 1) + 0.3)), 0.6), latch: () => norm(mix(metal(410, 0.4, 0.06), shape(saw(63, 0.4), (t, i) => env(t, 0.005, 0.12) * ((i >> 8) & 1)), 0.03, 0.8), 0.8), slam: () => { const b = shape(sine((t) => 120 * Math.exp(-t * 9) + 34, 0.9), (t) => env(t, 0.002, 0.15)); mix(b, metal(126, 1, 0.3), 0, 0.8); mix(b, shape(filt(noise(0.6), 'lp', 2200), (t) => env(t, 0.002, 0.08)), 0, 1.3); return norm(drive(b, 2.2), 1); }, breakp: () => { const b = metal(240, 1, 0.16); mix(b, shape(filt(noise(0.8), 'bp', 2600, 0.8), (t) => env(t, 0.001, 0.09)), 0, 1.6); for (let i = 0; i < 9; i++) mix(b, metal(700 + Math.abs(rn()) * 1500, 0.2, 0.04), 0.05 + Math.abs(rn()) * 0.5, 0.4); return norm(drive(b, 1.8), 0.9); }, mdeath: () => { const b = shape(filt(saw((t) => 340 * Math.exp(-t * 1.7) + 22, 1.7), 'lp', 1500), (t) => env(t, 0.004, 0.55)); mix(b, shape(filt(noise(1.5), 'lp', (t) => 2600 * Math.exp(-t * 3) + 100), (t) => env(t, 0.002, 0.25)), 0, 1.3); mix(b, metal(150, 1.4, 0.35), 0.06, 0.5); return norm(drive(b, 2), 0.95); }, vent: () => norm(shape(filt(noise(1.6), 'hp', 1400), (t) => Math.min(1, t * 24) * Math.exp(-t * 2.1)), 0.6), creak: () => { const b = filt(shape(saw((t) => 52 + 22 * Math.sin(t * 2.1) + 9 * Math.sin(t * 7), 3), (t) => Math.sin(Math.min(1, t / 3) * Math.PI) * (0.5 + 0.5 * Math.sin(t * 5))), 'bp', (t) => 420 + 260 * Math.sin(t * 1.6), 7); return norm(b, 0.6); },
  // lift
  bell: () => norm(mix(metal(415, 1.9, 0.6, [1, 2, 2.74, 3.76, 5.1]), metal(417, 1.9, 0.5), 0.02, 0.4), 0.75), winch: () => { const b = shape(saw(55, 2), (t) => 0.7 + 0.3 * Math.sin(t * TAU * 8)); for (let i = 0; i < 8; i++) mix(b, metal(190, 0.2, 0.04), i / 4, 0.6); return norm(filt(seamless(b), 'lp', 1300), 0.6); }, door: () => { const b = shape(filt(noise(1.2), 'bp', (t) => 620 + 200 * Math.sin(t * 19), 2.5), (t) => Math.min(1, t * 9) * Math.min(1, (1.1 - Math.min(1.1, t)) * 9)); mix(b, metal(140, 0.8, 0.2), 0.95, 1.6); return norm(b, 0.8); }, shift: () => { const L = 5, b = shape(saw((t) => 180 + 210 * Math.min(1, t / 1.6) - (t > 3 ? (t - 3) * 95 : 0), L), (t) => Math.min(1, t * 1.6) * Math.min(1, (L - t) * 0.7)); return norm(drive(filt(b, 'bp', 700, 0.9), 2), 0.8); },
  // world
  page: () => norm(mix(shape(filt(noise(0.4), 'hp', 2600), (t) => env(t, 0.02, 0.05)), shape(filt(noise(0.24), 'bp', 1900, 0.8), (t) => env(t, 0.01, 0.04)), 0.13, 0.9), 0.4),
  l_digger: () => { // loops are a little longer than their period, seamless() eats the rest
    const L = 4.4, b = shape(saw(31, L), (t) => 0.8 + 0.2 * Math.sin(t * TAU * 3)); mix(b, shape(filt(noise(L), 'lp', 420), (t) => 1.2 + 0.8 * Math.sin(t * TAU * 1.5)));
    for (let i = 0; i < 9; i++) { mix(b, metal(86 + ((i % 8) % 3) * 17, 0.9, 0.2, [1, 1.52, 2.31, 3.9]), i / 2, 1.1); mix(b, shape(filt(noise(0.3), 'bp', 700, 0.8), (t) => env(t, 0.01, 0.08)), i / 2 + 0.24, 0.9); }
    mix(b, shape(filt(saw((t) => 240 + 30 * Math.sin(t * TAU * 0.5), L), 'bp', 900, 5), (t) => 0.4 + 0.4 * Math.sin(t * TAU * 0.25)), 0, 0.5); return norm(drive(seamless(b), 1.7), 0.85); },
  l_sea: () => { const L = 9, b = shape(filt(noise(L), 'lp', (t) => 500 + 420 * Math.sin((t * TAU) / 8)), (t) => 0.55 + 0.45 * Math.sin((t * TAU) / 8)); mix(b, shape(filt(noise(L), 'hp', 2400), (t) => 0.16 * Math.max(0, Math.sin((t * TAU) / 4 + 1)) ** 2)); return norm(seamless(b, 1), 0.7); },
  waltz: () => { // an accordion on a worn record, through a loudspeaker horn
    const q = 0.42, L = q * 3 * 16 + 0.05, b = buf(L), bow = (d: number) => (t: number) => Math.min(1, t * 22) * Math.max(0, Math.min(1, (d - t) * 16));
    const reed = (m: number, d: number) => { const f = 440 * Math.pow(2, (m - 69) / 12) * 0.985, v = (t: number) => 1 + 0.006 * Math.sin(t * 4.1); return mix(shape(saw((t) => f * v(t), d), bow(d)), shape(saw((t) => f * 1.007 * v(t), d), bow(d)), 0, 0.8); };
    const bass = [38, 45, 38, 45, 43, 38, 45, 45, 38, 45, 38, 43, 45, 45, 38, 38], Dm = [62, 65, 69], A = [61, 64, 67], Gm = [62, 67, 70], chord = [Dm, A, Dm, A, Gm, Dm, A, A, Dm, A, Dm, Gm, A, A, Dm, Dm];
    for (let i = 0; i < 16; i++) { mix(b, reed(bass[i], q * 0.8), i * 3 * q, 0.75); for (const k of [1, 2]) for (const m of chord[i]) mix(b, reed(m, q * 0.4), (i * 3 + k) * q, 0.2); }
    const tune: [number, number, number][] = [[69, 0, 2], [74, 2, 1], [76, 3, 2], [73, 5, 1], [77, 6, 2], [74, 8, 1], [76, 9, 3], [79, 12, 2], [77, 14, 1], [77, 15, 1], [76, 16, 1], [74, 17, 1], [73, 18, 3], [69, 21, 2], [69, 23, 1], [74, 24, 2], [77, 26, 1], [81, 27, 2], [79, 29, 1], [77, 30, 2], [74, 32, 1], [79, 33, 2], [82, 35, 1], [81, 36, 1], [79, 37, 1], [76, 38, 1], [73, 39, 2], [76, 41, 1], [74, 42, 5]];
    for (const [m, t, d] of tune) mix(b, reed(m, d * q * 0.93), t * q, 0.42);
    const o = filt(filt(drive(b, 1.6), 'hp', 420), 'lp', 2300); mix(o, shape(filt(noise(L), 'bp', 2600, 0.8), () => 0.045)); for (let i = 0; i < 46; i++) mix(o, shape(filt(noise(0.01), 'hp', 1500), (t) => env(t, 0.0005, 0.002)), Math.abs(rn()) * (L - 0.1), 0.5);
    return norm(seamless(o, 0.05), 0.75); },
  wind: () => { const L = 9, b = filt(noise(L), 'bp', (t) => 330 + 170 * Math.sin(t * 0.7) + 80 * Math.sin(t * 1.9), 1.1); mix(b, filt(noise(L), 'lp', 170), 0, 1.4); mix(b, shape(filt(noise(L), 'bp', (t) => 860 + 260 * Math.sin(t * 0.9), 9), (t) => 0.5 + 0.5 * Math.sin(t * 0.63)), 0, 0.5); return norm(seamless(b, 1.5), 0.7); }, rain: () => { const L = 4, b = shape(filt(noise(L), 'hp', 1500), () => 0.5); for (let i = 0; i < 420; i++) mix(b, shape(filt(noise(0.012), 'bp', 1800 + Math.abs(rn()) * 3600, 3), (t) => env(t, 0.0006, 0.003)), Math.abs(rn()) * (L - 0.1), 0.9 * Math.abs(rn())); return norm(seamless(b), 0.55); }, thunder: () => { const b = shape(filt(noise(5), 'lp', (t) => 420 * Math.exp(-t * 0.8) + 50), (t) => Math.min(1, t * 5) * Math.exp(-t * 0.8) * (0.6 + 0.4 * Math.sin(t * 13) * Math.sin(t * 5))); return norm(drive(b, 2), 0.8); }, crow: () => { const b = buf(1.1); for (const t of [0, 0.38, 0.72]) mix(b, shape(filt(saw((q) => 620 - 500 * q + 40 * rn(), 0.26), 'bp', 1500, 2.4), (q) => Math.sin(Math.min(1, q / 0.24) * Math.PI)), t, 1); return norm(b, 0.4); }, bird1: () => { const b = buf(0.9); for (const [t, f, d] of [[0, 3900, 0.07], [0.12, 4500, 0.06], [0.22, 3700, 0.09], [0.36, 4900, 0.16], [0.56, 4200, 0.07], [0.66, 5000, 0.12]]) mix(b, shape(sine((q) => f + 500 * Math.sin(q * 170), d + 0.02), (q) => Math.sin(Math.min(1, q / d) * Math.PI)), t, 1); return norm(b, 0.3); }, bird2: () => { const b = buf(1); mix(b, shape(sine((q) => 4300 + 700 * Math.sin(q * 130), 0.62), (q) => Math.sin(Math.min(1, q / 0.6) * Math.PI)), 0, 1); mix(b, shape(sine((q) => 3500 + 1500 * q * 5, 0.12), (q) => Math.sin(Math.min(1, q / 0.12) * Math.PI)), 0.72, 1); return norm(b, 0.3); }, flutter: () => norm(shape(filt(noise(0.6), 'bp', 1700, 0.8), (t) => Math.abs(Math.sin(t * TAU * 11)) ** 3 * (1 - t / 0.6)), 0.4),
  heart: () => { const b = buf(0.95); for (const [t, g] of [[0, 1], [0.24, 0.7]]) mix(b, shape(sine((q) => 64 - q * 90, 0.16), (q) => env(q, 0.008, 0.045)), t, g); return norm(b, 0.8); }, hurt: () => norm(mix(shape(sine((t) => 210 - 420 * t, 0.25), (t) => env(t, 0.002, 0.05)), shape(filt(noise(0.2), 'lp', 1100), (t) => env(t, 0.002, 0.03)), 0, 1.1), 0.8),
  v_calm: () => voice('calm', 6), v_calm2: () => voice('calm', 4), v_angry: () => voice('angry', 5), v_angry2: () => voice('angry', 3), v_scared: () => voice('scared', 6),
  // interface
  ui: () => norm(shape(filt(noise(0.04), 'bp', 2100, 2), (t) => env(t, 0.0006, 0.007)), 0.3), ui2: () => norm(mix(metal(760, 0.14, 0.024, [1, 1.7]), shape(filt(noise(0.04), 'bp', 1500), (t) => env(t, 0.001, 0.01)), 0, 0.7), 0.4), no: () => norm(shape(filt(saw(98, 0.2), 'lp', 700), (t) => env(t, 0.003, 0.05)), 0.4), stamp: () => norm(mix(shape(sine((t) => 140 - 260 * t, 0.25), (t) => env(t, 0.001, 0.04)), metal(330, 0.4, 0.07), 0.004, 0.5), 0.7), coin: () => norm(mix(metal(1900, 0.4, 0.07, [1, 1.51, 2.6]), metal(2250, 0.4, 0.07, [1, 1.51, 2.6]), 0.07, 0.9), 0.4),
  // music, all in D minor so that layers can overlap
  mus_menu: () => song('menu'), mus_dark: () => song('dark'), mus_fight: () => song('fight'), mus_lift: () => song('lift'),
} satisfies Record<string, () => Float32Array>;
export type SoundName = keyof typeof R;
export const ALL_SOUNDS = Object.keys(R) as SoundName[];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
/** Loops of 16 to 32 seconds; the tail wraps around to the start. */
function song(kind: 'menu' | 'dark' | 'fight' | 'lift'): Float32Array {
  const bpm = kind === 'fight' ? 104 : kind === 'lift' ? 92 : 60, beat = 60 / bpm, beats = kind === 'fight' || kind === 'lift' ? 32 : 32, L = beats * beat, b = buf(L);
  const wrap = (s: Float32Array, at: number, g: number) => { const o = Math.floor(at * SR); for (let i = 0; i < s.length; i++) b[(o + i) % b.length] += s[i] * g; };
  const pad = (m: number, at: number, d: number, g: number, cut = 700) => { const f = mtof(m), s = mix(saw(f * 0.997, d), saw(f * 1.004, d)); mix(s, saw(f * 0.5, d), 0, 0.5); wrap(shape(filt(s, 'lp', (t) => cut * (0.5 + 0.5 * Math.sin((t / d) * Math.PI)), 0.8), (t) => Math.sin(Math.min(1, t / d) * Math.PI) ** 0.8), at, g); };
  const pluck = (m: number, at: number, g: number, d = 0.7) => { const f = mtof(m), s = make(d * 3, (t) => Math.sin(TAU * f * t + 1.6 * Math.exp(-t * 5) * Math.sin(TAU * f * 2.003 * t)) * env(t, 0.004, d)); wrap(s, at, g); wrap(s, at + beat * 0.75, g * 0.35); wrap(s, at + beat * 1.5, g * 0.16); };
  const lead = (m: number, at: number, d: number, g: number) => { const f = mtof(m); wrap(shape(filt(saw((t) => f * (1 + 0.004 * Math.sin(t * 31) * Math.min(1, t * 2)), d), 'lp', 1300, 1.4), (t) => Math.min(1, t * 7) * Math.min(1, (d - t) * 3)), at, g); };
  const hit = (at: number, f: number, g: number) => { wrap(shape(sine((t) => f * (1 + 2 * Math.exp(-t * 30)), 0.5), (t) => env(t, 0.002, 0.11)), at, g); wrap(shape(filt(noise(0.2), 'lp', 1400), (t) => env(t, 0.001, 0.02)), at, g * 0.5); };
  const clank = (at: number, f: number, g: number) => wrap(filt(metal(f, 0.5, 0.06), 'hp', 400), at, g);
  if (kind === 'menu') {
    ([[38, 50, 57, 65], [34, 53, 58, 62], [31, 50, 55, 62], [33, 52, 57, 61]] as const).forEach((c, i) => c.forEach((m, k) => pad(m, i * 8 * beat, 9.5 * beat, k ? 0.055 : 0.13, k ? 900 : 420)));
    const mel: [number, number, number][] = [[74, 0, 3], [69, 3, 1], [72, 4, 2.6], [70, 7, 1], [69, 8, 4], [65, 13, 2], [67, 16, 3], [62, 19, 1], [70, 20, 3], [69, 24, 2], [64, 26, 1.6], [61, 28, 3.5]];
    for (const [m, t, d] of mel) lead(m, t * beat, d * beat, 0.075);
    for (let i = 0; i < 32; i++) if (i % 4 !== 3) pluck([62, 65, 69, 74, 65, 69, 77, 69][i % 8] - (i >= 8 && i < 16 ? 0 : i >= 16 && i < 24 ? -0 : 0), i * beat, 0.035, 0.4);
  } else if (kind === 'dark') {
    pad(26, 0, L * 0.7, 0.3, 260); pad(26, L * 0.5, L * 0.7, 0.3, 240); pad(38, 2 * beat, 12 * beat, 0.05, 420); pad(39, 15 * beat, 9 * beat, 0.05, 420); pad(45, 22 * beat, 10 * beat, 0.035, 520);
    for (const [m, t, g] of [[86, 3, 0.03], [81, 10.5, 0.026], [87, 17, 0.03], [74, 25, 0.03]] as const) pluck(m, t * beat, g, 1.1);
    for (const [t, f] of [[6, 92], [14, 71], [21.5, 104], [29, 83]] as const) wrap(filt(metal(f, 3.5, 1.1, [1, 2.76, 5.4, 8.9]), 'lp', 900), t * beat, 0.05);
  } else if (kind === 'fight') {
    for (let i = 0; i < 32; i++) { if (i % 4 === 0 || i % 8 === 3 || i % 16 === 14) hit(i * beat, 48, 0.55); if (i % 4 === 2) clank(i * beat, 190, 0.3); for (let k = 0; k < 4; k++) { const g = [0.1, 0.04, 0.07, 0.05][k]; wrap(shape(filt(noise(0.05), 'hp', 5000), (t) => env(t, 0.001, 0.012)), (i + k / 4) * beat, g); } }
    for (let i = 0; i < 64; i++) { const m = [26, 26, 38, 26, 26, 29, 26, 38][i % 8] + (i >= 32 && i < 48 ? 1 : 0); wrap(shape(filt(saw(mtof(m), 0.24), 'lp', (t) => 900 * Math.exp(-t * 14) + 160, 1.6), (t) => env(t, 0.003, 0.09)), i * beat * 0.5, 0.32); }
    pad(50, 0, 17 * beat, 0.04, 800); pad(51, 16 * beat, 9 * beat, 0.045, 800); pad(57, 24 * beat, 9 * beat, 0.04, 900); clank(15.5 * beat, 310, 0.2); clank(31.5 * beat, 270, 0.25);
  } else {
    for (let i = 0; i < 32; i++) { hit(i * beat, 52, i % 2 ? 0.16 : 0.42); if (i % 8 === 7) clank(i * beat + beat / 2, 240, 0.16); }
    const seq = [50, 53, 57, 62, 57, 53, 50, 45]; for (let i = 0; i < 64; i++) pluck(seq[i % 8] + [0, 0, -4, -2][Math.floor(i / 16)], i * beat * 0.5, 0.075, 0.18);
    [38, 38, 34, 36].forEach((m, i) => { pad(m, i * 8 * beat, 9 * beat, 0.12, 500); pad(m + 19, i * 8 * beat, 9 * beat, 0.035, 1100); pad(m + 24, i * 8 * beat, 9 * beat, 0.035, 1100); });
  }
  let pk = 1e-6; for (const v of b) pk = Math.max(pk, Math.abs(v)); const k = 0.6 / pk; for (let i = 0; i < b.length; i++) b[i] *= k;
  return b;
}
export function synth(n: SoundName): Float32Array[] {
  seed = 7; for (let i = 0; i < n.length; i++) seed = (seed * 31 + n.charCodeAt(i)) % 2147483646 + 1;
  const b = (R[n] as () => Float32Array)();
  if (!n.startsWith('mus_')) return [b];
  // cheap width for music: second channel slightly later
  const r = new Float32Array(b.length), o = Math.floor(0.011 * SR); for (let i = 0; i < b.length; i++) r[i] = b[(i + o) % b.length] * 0.92 + b[i] * 0.08;
  return [b, r];
}
