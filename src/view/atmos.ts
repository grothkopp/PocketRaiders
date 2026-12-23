import type { CondId } from '../sim/raid';
import type { MapId } from '../sim/mapgen';
import type { Pal } from './props';

export interface Atmos {
  sun: [number, number, number]; sunCol: number; sunI: number; sky: number; ground: number; hemiI: number;
  fog: number; near: number; far: number; hFog: number; hK: number; dust: number; dustA: number; wet: number; wind: number; rain: number; motes: number; moteCol: number;
  sat: number; con: number; lift: [number, number, number]; gain: [number, number, number]; exp: number; dark: number;
  dirt: number; dirt2: number; grass: number; rock: number; asphalt: number; grassN: number;
}
export const PALS: Record<MapId, Pal> = {
  restloch: { wall: [0x8a7a62, 0x7d5a44, 0x86806c], roof: 0x6e3d2c, leaf: 0x5a5a2c, leaf2: 0x8a7a34, bark: 0x453a2e, concrete: 0x7d786c, metal: 0x57544c, paint: [0x6a3a2a, 0x5a6260, 0x77705a, 0x3d4a4c, 0x8a7a4a], rubble: 0x6e6250, wood: 0x6e5438 },
  ebbe: { wall: [0x7f8580, 0x6f5b50, 0x8a8a7e], roof: 0x4d4a4a, leaf: 0x46583c, leaf2: 0x5f6a40, bark: 0x3a3834, concrete: 0x7b807c, metal: 0x566062, paint: [0x7a3b2a, 0x3b5660, 0x7e8078, 0x4c5a48, 0x9a8a50], rubble: 0x62645c, wood: 0x625444 },
  siedlung: { wall: [0x7a7a72, 0x6d6558, 0x80786a], roof: 0x54392f, leaf: 0x3f4c34, leaf2: 0x59603a, bark: 0x35312c, concrete: 0x787a78, metal: 0x4f575a, paint: [0x5a3a34, 0x44545e, 0x6e6e66, 0x39463e, 0x7e7650], rubble: 0x5a5a56, wood: 0x574838 },
};
const BASE: Record<MapId, Atmos> = {
  // low evening sun through coal dust
  restloch: { sun: [-0.72, 0.5, 0.34], sunCol: 0xffb272, sunI: 3.6, sky: 0x8a7c86, ground: 0x4a3626, hemiI: 1.15, fog: 0x7a5c43, near: 13, far: 44, hFog: -5.5, hK: 0.06, dust: 0x7c6040, dustA: 0.42, wet: 0, wind: 1, rain: 0, motes: 1, moteCol: 0xd8a878,
    sat: 0.86, con: 1.1, lift: [0.004, 0.0, 0.006], gain: [1.05, 0.98, 0.9], exp: 1.0, dark: 0.15, dirt: 0x6e5a42, dirt2: 0x4c3e30, grass: 0x64592f, rock: 0x5c4d3e, asphalt: 0x3d3a36, grassN: 1 },
  // cold sea fog without a sea
  ebbe: { sun: [0.4, 0.74, 0.5], sunCol: 0xd5e2e0, sunI: 1.7, sky: 0x9fb2b4, ground: 0x4a4e48, hemiI: 1.7, fog: 0x7d8f90, near: 9, far: 36, hFog: -3.2, hK: 0.16, dust: 0x6d7064, dustA: 0.25, wet: 0.65, wind: 1.4, rain: 0, motes: 0.4, moteCol: 0xc8d4d2,
    sat: 0.72, con: 1.06, lift: [0.0, 0.006, 0.008], gain: [0.95, 1.0, 1.0], exp: 0.98, dark: 0.2, dirt: 0x5f5f52, dirt2: 0x3f443f, grass: 0x55603c, rock: 0x565c58, asphalt: 0x4a4e4e, grassN: 0.8 },
  // rain at the end of dusk, a few lamps still on
  siedlung: { sun: [0.55, 0.7, -0.42], sunCol: 0x9fb8e0, sunI: 1.15, sky: 0x4c5c78, ground: 0x24262a, hemiI: 1.05, fog: 0x1e2732, near: 10, far: 38, hFog: -1.5, hK: 0.08, dust: 0x3c4040, dustA: 0.2, wet: 1, wind: 1.6, rain: 1, motes: 0, moteCol: 0x8899aa,
    sat: 0.8, con: 1.12, lift: [0.0, 0.003, 0.012], gain: [0.94, 0.99, 1.08], exp: 1.25, dark: 0.7, dirt: 0x47463c, dirt2: 0x2f302c, grass: 0x3f4a2e, rock: 0x4a4b49, asphalt: 0x2f3234, grassN: 0.9 },
};
export function atmos(map: MapId, cond: CondId): Atmos {
  const a = { ...BASE[map] };
  if (cond === 'nacht') Object.assign(a, { sun: [-0.4, 0.8, -0.45], sunCol: 0x93aee0, sunI: map === 'siedlung' ? 0.7 : 0.95, sky: 0x33425e, ground: 0x15171c, hemiI: 0.85, fog: map === 'restloch' ? 0x1a1a22 : map === 'ebbe' ? 0x18242a : 0x11161f, near: 7, far: 30, dark: 0.85, exp: 1.4, sat: 0.75, gain: [0.92, 0.98, 1.1], lift: [0, 0.002, 0.01], motes: a.motes * 0.4 });
  if (cond === 'sturm') Object.assign(a, { sunI: a.sunI * 0.45, hemiI: a.hemiI * 0.9, near: 5, far: 24, wind: 3.4, motes: 2.2, rain: map === 'restloch' ? 0 : 2, wet: map === 'restloch' ? 0 : 1, fog: map === 'restloch' ? 0x6b4a30 : a.fog, dark: Math.max(0.4, a.dark), con: 1.02 });
  return a;
}
