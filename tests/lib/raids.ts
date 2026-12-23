import { expect, it } from 'vitest';
import type { Temper } from '../../src/sim/brain';
import type { MapId } from '../../src/sim/mapgen';
import { play } from '../../tools/play';
/** Four whole raids with different players. One file per map, so that they run side by side. */
export function raids(map: MapId) { (['freund', 'jaeger', 'profi', 'scheu'] as Temper[]).forEach((t, i) => it(`${t} reaches an end on ${map}`, () => { expect(play(map, 11 + i, t, i === 3 ? 'nacht' : 'klar').R.end).not.toBeNull(); })); }
